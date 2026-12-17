import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import {
  ADMIN_REF_SLUG_REGEX,
  ensureAdminProfile,
  invalidateAdminProfileCache,
  normalizeRefSlug,
} from "@/lib/admin-scope";
import { maskSecretToken } from "@/lib/settings-types";
import { recordAuditLog } from "@/lib/audit";
import { getClientMeta } from "@/lib/security";
import { detectTelegramChats, sendTelegramAlert } from "@/lib/telegram";

export const dynamic = "force-dynamic";

const optionalHttpsUrl = z
  .string()
  .trim()
  .max(400)
  .refine(
    (v) => v === "" || /^https:\/\/[^\s]+$/i.test(v),
    "Liên kết nhóm phải bắt đầu bằng https://"
  )
  .optional();

const updateMyProfileSchema = z.object({
  refSlug: z
    .string()
    .trim()
    .min(2, "Mã link phải có ít nhất 2 ký tự")
    .max(40, "Mã link tối đa 40 ký tự"),
  tagName: z
    .string()
    .trim()
    .min(2, "Tên tag hiển thị trên đơn tối thiểu 2 ký tự")
    .max(40, "Tên tag tối đa 40 ký tự"),
  tagColor: z
    .enum(["teal", "blue", "violet", "amber", "rose", "emerald", "orange", "slate"])
    .default("teal"),
  isLinkActive: z.boolean().default(true),
  zaloPhone: z.string().trim().max(25).optional().default(""),
  zaloName: z.string().trim().max(120).optional().default(""),
  zaloSampleMessage: z.string().trim().max(800).optional().default(""),
  zaloGroupUrl: optionalHttpsUrl,
  whatsappPhone: z.string().trim().max(25).optional().default(""),
  whatsappName: z.string().trim().max(120).optional().default(""),
  whatsappSampleMessage: z.string().trim().max(800).optional().default(""),
  whatsappGroupUrl: optionalHttpsUrl,
  supportHotline: z.string().trim().max(25).optional().default(""),
  bankName: z.string().trim().max(100).optional().default(""),
  bankAccountNumber: z.string().trim().max(40).optional().default(""),
  bankAccountName: z.string().trim().max(120).optional().default(""),
  telegramBotToken: z.string().trim().max(160).optional(),
  clearTelegramToken: z.boolean().optional(),
  telegramChatId: z
    .string()
    .trim()
    .max(40)
    .refine(
      (v) => v === "" || /^-?\d+$/.test(v),
      "Chat ID Telegram phải là số nguyên"
    )
    .optional(),
  telegramAlertOnOrder: z.boolean().optional(),
  telegramAlertOnCancel: z.boolean().optional(),
  telegramAlertOnLead: z.boolean().optional(),
});

function formatProfileResponse(profile: {
  userId: string;
  refSlug: string;
  tagName: string;
  tagColor: string;
  isLinkActive: boolean;
  zaloPhone: string;
  zaloName: string;
  zaloSampleMessage: string;
  zaloGroupUrl: string;
  whatsappPhone: string;
  whatsappName: string;
  whatsappSampleMessage: string;
  whatsappGroupUrl: string;
  supportHotline: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountName: string;
  telegramBotToken: string;
  telegramChatId: string;
  telegramAlertOnOrder: boolean;
  telegramAlertOnCancel: boolean;
  telegramAlertOnLead: boolean;
}) {
  return {
    ...profile,
    telegramBotToken: "",
    telegramBotTokenMasked: maskSecretToken(profile.telegramBotToken),
    hasTelegramBotToken: Boolean(profile.telegramBotToken.trim()),
    telegramBotId: profile.telegramBotToken.includes(":")
      ? profile.telegramBotToken.split(":")[0]
      : "",
  };
}

export async function GET() {
  const auth = await requireAdminPermission("settings:manage");
  if (auth.response) return auth.response;
  const admin = auth.user;
  if (admin.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Chỉ tài khoản Admin nhánh mới có hồ sơ riêng" },
      { status: 403 }
    );
  }

  const profile = await ensureAdminProfile({
    id: admin.id,
    fullName: admin.fullName,
    phone: admin.phone,
  });

  return NextResponse.json(
    {
      profile: formatProfileResponse(profile),
      isSuperAdmin: admin.isSuperAdmin,
    },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}

export async function PUT(request: Request) {
  try {
    const auth = await requireAdminPermission("settings:manage");
    if (auth.response) return auth.response;
    const admin = auth.user;
    if (admin.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Chỉ tài khoản Admin nhánh mới có thể tùy chỉnh hồ sơ riêng" },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = updateMyProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Dữ liệu hồ sơ Admin chưa hợp lệ",
        },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const cleanSlug = normalizeRefSlug(d.refSlug);
    if (!ADMIN_REF_SLUG_REGEX.test(cleanSlug)) {
      return NextResponse.json(
        {
          error:
            "Mã link chỉ gồm chữ thường không dấu, số, dấu gạch ngang (-) hoặc gạch dưới (_), dài 2–40 ký tự",
        },
        { status: 400 }
      );
    }

    // Check uniqueness of refSlug
    const slugConflict = await prisma.adminProfile.findFirst({
      where: {
        refSlug: cleanSlug,
        userId: { not: admin.id },
      },
      select: { userId: true },
    });
    if (slugConflict) {
      return NextResponse.json(
        { error: `Mã link "${cleanSlug}" đã được Admin khác sử dụng. Vui lòng chọn mã khác.` },
        { status: 409 }
      );
    }

    const existing = await ensureAdminProfile({
      id: admin.id,
      fullName: admin.fullName,
      phone: admin.phone,
    });

    let nextBotToken = existing.telegramBotToken;
    if (d.clearTelegramToken) {
      nextBotToken = "";
    } else if (d.telegramBotToken && d.telegramBotToken.trim().length > 0) {
      nextBotToken = d.telegramBotToken.trim();
    }

    const updated = await prisma.adminProfile.update({
      where: { userId: admin.id },
      data: {
        refSlug: cleanSlug,
        tagName: d.tagName,
        tagColor: d.tagColor,
        isLinkActive: d.isLinkActive,
        zaloPhone: d.zaloPhone,
        zaloName: d.zaloName,
        zaloSampleMessage: d.zaloSampleMessage,
        zaloGroupUrl: d.zaloGroupUrl ?? existing.zaloGroupUrl,
        whatsappPhone: d.whatsappPhone,
        whatsappName: d.whatsappName,
        whatsappSampleMessage: d.whatsappSampleMessage,
        whatsappGroupUrl: d.whatsappGroupUrl ?? existing.whatsappGroupUrl,
        supportHotline: d.supportHotline,
        bankName: d.bankName,
        bankAccountNumber: d.bankAccountNumber,
        bankAccountName: d.bankAccountName,
        telegramBotToken: nextBotToken,
        telegramChatId: d.telegramChatId ?? existing.telegramChatId,
        telegramAlertOnOrder:
          d.telegramAlertOnOrder ?? existing.telegramAlertOnOrder,
        telegramAlertOnCancel:
          d.telegramAlertOnCancel ?? existing.telegramAlertOnCancel,
        telegramAlertOnLead:
          d.telegramAlertOnLead ?? existing.telegramAlertOnLead,
      },
    });

    const { ipAddress, userAgent } = getClientMeta(request);
    await recordAuditLog({
      actorUserId: admin.id,
      targetUserId: admin.id,
      action: "ADMIN_UPDATED_OWN_PROFILE",
      ipAddress,
      userAgent,
      metadata: {
        refSlug: updated.refSlug,
        tagName: updated.tagName,
        tagColor: updated.tagColor,
        isLinkActive: updated.isLinkActive,
      },
    });

    invalidateAdminProfileCache();
    revalidatePath("/", "layout");
    return NextResponse.json({
      profile: formatProfileResponse(updated),
      message: "Đã lưu hồ sơ & link điều hướng riêng của bạn",
    });
  } catch (err) {
    console.error("PUT /api/admin/my-profile error:", err);
    return NextResponse.json(
      { error: "Không thể lưu hồ sơ Admin" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/admin/my-profile -> Test or auto-detect private Telegram Bot/Chat for the current Admin.
 */
export async function POST(request: Request) {
  const auth = await requireAdminPermission("settings:manage");
  if (auth.response) return auth.response;
  const admin = auth.user;
  if (admin.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    action?: "DETECT_CHATS" | "SEND_TEST";
    botToken?: string;
    chatId?: string;
  };

  const existing = await ensureAdminProfile({
    id: admin.id,
    fullName: admin.fullName,
    phone: admin.phone,
  });

  const resolvedToken = (body.botToken || "").trim() || existing.telegramBotToken.trim();
  const resolvedChatId = (body.chatId || "").trim() || existing.telegramChatId.trim();

  if (body.action === "DETECT_CHATS") {
    const res = await detectTelegramChats(resolvedToken);
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: 400 });
    }
    return NextResponse.json(res);
  }

  const sendRes = await sendTelegramAlert(
    `✅ <b>Kết nối Telegram riêng thành công!</b>\n• Admin: <b>${admin.fullName}</b> [${existing.tagName}]\n• Link điều hướng: <code>/r/${existing.refSlug}</code>\n• Mọi khách đăng ký & đơn hàng thuộc nhánh của bạn sẽ được thông báo trực tiếp tại đây.`,
    { botToken: resolvedToken, chatId: resolvedChatId }
  );
  if (!sendRes.ok) {
    return NextResponse.json({ error: sendRes.error }, { status: 400 });
  }
  return NextResponse.json({
    ok: true,
    message: "Đã gửi tin nhắn kiểm tra tới Telegram riêng của bạn!",
  });
}
