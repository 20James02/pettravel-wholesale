import { cookies } from "next/headers";
import { after, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { checkRateLimitPersistent } from "@/lib/rate-limit";
import {
  ADMIN_REF_COOKIE,
  getDefaultOrganicAdmin,
  resolveEffectiveSettingsForVisitor,
} from "@/lib/admin-scope";
import {
  getClientMeta,
  isValidContactPhone,
  normalizeContactPhone,
} from "@/lib/security";
import { normalizeGeoCountry } from "@/lib/contact-channel";
import { notifyNewLeadTelegram } from "@/lib/telegram";

const leadSchema = z.object({
  shopName: z.string().trim().min(2, "Vui lòng nhập tên Pet Shop / Cửa hàng").max(120),
  contactName: z.string().trim().max(100).optional().default(""),
  phone: z.string().trim().min(8, "Vui lòng nhập số điện thoại liên hệ").max(25),
  address: z.string().trim().max(240).optional().default(""),
  shopType: z
    .enum(["PET_SHOP", "GROOMING_SPA", "ONLINE_SHOP", "VET_CLINIC", "NEW_SHOP"])
    .default("PET_SHOP"),
  interestedCats: z.array(z.string().trim().max(60)).max(12).optional().default([]),
  note: z.string().trim().max(500).optional().default(""),
  contactChannel: z.enum(["ZALO", "WHATSAPP"]).optional(),
  countryCode: z.string().trim().max(4).optional(),
  utmSource: z.string().trim().max(60).optional().default(""),
  utmCampaign: z.string().trim().max(80).optional().default(""),
  // Honeypot anti-bot field (must stay empty)
  website: z.string().max(100).optional().default(""),
});

export async function POST(request: Request) {
  try {
    const { ipAddress } = getClientMeta(request);
    const rl = await checkRateLimitPersistent(
      `lead:${ipAddress}`,
      5,
      15 * 60 * 1000
    );
    if (!rl.allowed) {
      return NextResponse.json(
        {
          error:
            "Bạn đã gửi nhiều yêu cầu liên tiếp. Vui lòng thử lại sau ít phút hoặc nhắn trực tiếp Zalo Admin.",
        },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = leadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || "Thông tin đăng ký chưa hợp lệ",
        },
        { status: 400 }
      );
    }

    const d = parsed.data;
    // Honeypot triggered -> pretend success without polluting DB
    if (d.website.trim().length > 0) {
      return NextResponse.json({ ok: true, id: "ok" }, { status: 201 });
    }

    const headerCountry =
      request.headers.get("x-vercel-ip-country") ||
      request.headers.get("cf-ipcountry");
    const countryCode = normalizeGeoCountry(headerCountry || d.countryCode || "VN");
    const contactChannel: "ZALO" | "WHATSAPP" =
      d.contactChannel === "WHATSAPP" || (countryCode !== "VN" && !d.contactChannel)
        ? "WHATSAPP"
        : "ZALO";

    if (!isValidContactPhone(d.phone, contactChannel)) {
      return NextResponse.json(
        {
          error:
            contactChannel === "WHATSAPP"
              ? "Invalid WhatsApp phone number (include country code, e.g. +65 9123 4567)"
              : "Số điện thoại Việt Nam không hợp lệ (VD: 09xxxxxxxx)",
        },
        { status: 400 }
      );
    }

    const normalizedPhone = normalizeContactPhone(d.phone, contactChannel);
    const catsStr = d.interestedCats.join(", ");

    // Resolve owning Admin strictly from server-side cookie (never trust client payload).
    // Organic registrations from the root URL (no branch cookie) default to James Admin.
    const cookieStore = await cookies();
    const refSlugCookie = cookieStore.get(ADMIN_REF_COOKIE)?.value || null;
    const visitorCtx = await resolveEffectiveSettingsForVisitor({
      sessionUser: null,
      refSlugCookie,
    });
    const fallbackAdmin = visitorCtx.resolvedAdminId
      ? null
      : await getDefaultOrganicAdmin();
    const resolvedOwnerAdminId =
      visitorCtx.resolvedAdminId || fallbackAdmin?.userId || null;
    const resolvedRefSlug =
      visitorCtx.resolvedRefSlug || fallbackAdmin?.refSlug || "";
    const resolvedTagName =
      visitorCtx.resolvedTagName || fallbackAdmin?.tagName || "";

    const created = await prisma.wholesaleLead.create({
      data: {
        shopName: d.shopName,
        contactName: d.contactName,
        phone: normalizedPhone,
        address: d.address,
        shopType: d.shopType,
        interestedCats: catsStr,
        note: d.note,
        countryCode,
        contactChannel,
        utmSource: d.utmSource.toLowerCase().slice(0, 60),
        utmCampaign: d.utmCampaign.slice(0, 80),
        ownerAdminId: resolvedOwnerAdminId,
        ownerAdminRefSlug: resolvedRefSlug,
        status: "NEW",
      },
      select: { id: true, shopName: true, phone: true },
    });

    // Notify ONLY the attributed Admin + their SALES_STAFF (or Super Admin for organic leads)
    after(async () => {
      const staff = await prisma.user
        .findMany({
          where: resolvedOwnerAdminId
            ? {
                isActive: true,
                OR: [
                  { id: resolvedOwnerAdminId },
                  {
                    ownerAdminId: resolvedOwnerAdminId,
                    role: "SALES_STAFF",
                  },
                ],
              }
            : {
                isActive: true,
                role: "ADMIN",
                isSuperAdmin: true,
              },
          select: { id: true },
        })
        .catch(() => []);

      await Promise.all([
        staff.length > 0
          ? prisma.notification
              .createMany({
                data: staff.map((s) => ({
                  userId: s.id,
                  title: `Khách sỉ mới (${countryCode} · ${contactChannel}): ${d.shopName}`,
                  message: `${contactChannel} ${normalizedPhone}${catsStr ? ` · Quan tâm: ${catsStr}` : ""}${resolvedTagName ? ` · Nhánh: ${resolvedTagName}` : ""}`,
                  type: "SYSTEM",
                  linkUrl: "/admin/customers",
                })),
              })
              .catch(() => {})
          : Promise.resolve(),
        notifyNewLeadTelegram({
          shopName: d.shopName,
          contactName: d.contactName,
          phone: normalizedPhone,
          shopType: d.shopType,
          interestedCats: catsStr,
          note: d.note,
          utmSource: d.utmSource || (resolvedRefSlug ? `ref:${resolvedRefSlug}` : ""),
          ownerAdminId: resolvedOwnerAdminId,
          ownerAdminTag: resolvedTagName,
        }),
      ]);
    });

    return NextResponse.json(
      {
        ok: true,
        lead: created,
        message:
          contactChannel === "WHATSAPP"
            ? "Registration submitted! LyePet WholeSale will contact you on WhatsApp shortly to activate your wholesale account."
            : "Đã gửi đăng ký thành công! Sale LyePet WholeSale sẽ liên hệ Zalo cấp tài khoản & bảng giá sỉ trong ít phút.",
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/leads error:", err);
    return NextResponse.json(
      {
        error:
          "Không thể gửi yêu cầu đăng ký. Vui lòng thử lại hoặc nhắn trực tiếp bộ phận CSKH.",
      },
      { status: 500 }
    );
  }
}
