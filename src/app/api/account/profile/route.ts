import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireActiveUser } from "@/lib/auth";
import {
  isSafeAvatarUrl,
  isValidContactPhone,
  isValidTaxCode,
  normalizeContactPhone,
} from "@/lib/security";

const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  shopName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(8).max(30).optional(),
  zaloPhone: z.string().trim().max(30).optional().default(""),
  shippingName: z.string().trim().max(120).optional().default(""),
  shippingPhone: z.string().trim().max(30).optional().default(""),
  address: z.string().trim().min(5).max(300),
  avatarUrl: z.string().max(350_000).optional(),
  defaultShippingMethod: z
    .enum(["DELIVERY", "BUS_CARGO"])
    .optional()
    .default("DELIVERY"),
  busCargoNote: z.string().trim().max(300).optional().default(""),
  // Business / E-Invoice fields
  businessType: z
    .enum(["HOUSEHOLD", "COMPANY", "INDIVIDUAL"])
    .optional()
    .default("HOUSEHOLD"),
  businessName: z.string().trim().max(200).optional().default(""),
  taxCode: z.string().trim().max(20).optional().default(""),
  taxAddress: z.string().trim().max(300).optional().default(""),
  invoiceEmail: z.string().trim().max(120).optional().default(""),
});

export async function GET() {
  const auth = await requireActiveUser();
  if (auth.response) return auth.response;
  const user = auth.user;

  const [orderStats, unreadNotifications] = await Promise.all([
    prisma.order.aggregate({
      where: { userId: user.id, status: "COMPLETED" },
      _count: { id: true },
      _sum: { totalAmount: true },
    }),
    prisma.notification.count({
      where: { userId: user.id, isRead: false },
    }),
  ]);

  return NextResponse.json({
    user,
    stats: {
      orderCount: orderStats._count.id,
      totalSpent: orderStats._sum.totalAmount ?? 0,
      unreadNotifications,
    },
  });
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireActiveUser();
    if (auth.response) return auth.response;
    const user = auth.user;

    const body = await request.json().catch(() => null);
    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Thông tin hồ sơ chưa hợp lệ, vui lòng kiểm tra lại" },
        { status: 400 }
      );
    }

    if (
      parsed.data.avatarUrl !== undefined &&
      !isSafeAvatarUrl(parsed.data.avatarUrl)
    ) {
      return NextResponse.json(
        { error: "Ảnh đại diện không hợp lệ (chỉ chấp nhận JPEG/PNG/WebP hoặc link HTTPS)" },
        { status: 400 }
      );
    }

    if (parsed.data.taxCode && !isValidTaxCode(parsed.data.taxCode)) {
      return NextResponse.json(
        { error: "Mã số thuế không hợp lệ (gồm 10 số hoặc 10 số-3 số)" },
        { status: 400 }
      );
    }

    if (
      parsed.data.invoiceEmail &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(parsed.data.invoiceEmail)
    ) {
      return NextResponse.json(
        { error: "Email nhận hóa đơn không hợp lệ" },
        { status: 400 }
      );
    }

    let nextPhone = user.phone;
    if (parsed.data.phone && parsed.data.phone.trim() !== user.phone) {
      if (!isValidContactPhone(parsed.data.phone, "WHATSAPP")) {
        return NextResponse.json(
          { error: "Số điện thoại không hợp lệ (VN: 09xxxxxxxx hoặc Quốc tế: +66...)" },
          { status: 400 }
        );
      }
      const norm = normalizeContactPhone(parsed.data.phone);
      if (norm !== user.phone) {
        const dup = await prisma.user.findFirst({
          where: {
            id: { not: user.id },
            phone: { in: [norm, norm.replace(/^\+/, ""), parsed.data.phone.trim()] },
          },
          select: { id: true },
        });
        if (dup) {
          return NextResponse.json(
            { error: "Số điện thoại này đã được gắn với một tài khoản khác" },
            { status: 409 }
          );
        }
        nextPhone = norm;
      }
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        fullName: parsed.data.fullName,
        shopName: parsed.data.shopName,
        phone: nextPhone,
        zaloPhone: parsed.data.zaloPhone
          ? normalizeContactPhone(parsed.data.zaloPhone)
          : nextPhone,
        shippingName: parsed.data.shippingName || parsed.data.fullName,
        shippingPhone: parsed.data.shippingPhone
          ? normalizeContactPhone(parsed.data.shippingPhone)
          : nextPhone,
        address: parsed.data.address,
        ...(parsed.data.avatarUrl !== undefined
          ? { avatarUrl: parsed.data.avatarUrl }
          : {}),
        defaultShippingMethod: parsed.data.defaultShippingMethod,
        busCargoNote: parsed.data.busCargoNote,
        businessType: parsed.data.businessType,
        businessName: parsed.data.businessName,
        taxCode: parsed.data.taxCode,
        taxAddress: parsed.data.taxAddress,
        invoiceEmail: parsed.data.invoiceEmail,
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        shopName: true,
        phone: true,
        zaloPhone: true,
        shippingName: true,
        shippingPhone: true,
        address: true,
        avatarUrl: true,
        defaultShippingMethod: true,
        busCargoNote: true,
        businessType: true,
        businessName: true,
        taxCode: true,
        taxAddress: true,
        invoiceEmail: true,
        role: true,
        status: true,
        mustChangePassword: true,
      },
    });

    return NextResponse.json({
      user: {
        ...updated,
        email: updated.email || "",
      },
    });
  } catch (err) {
    console.error("PATCH /api/account/profile error:", err);
    return NextResponse.json(
      { error: "Không thể lưu hồ sơ" },
      { status: 500 }
    );
  }
}
