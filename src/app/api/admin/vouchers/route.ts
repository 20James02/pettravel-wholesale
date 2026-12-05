import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { resolveCustomerTier } from "@/lib/loyalty";
import { formatVnd } from "@/lib/text";

const createVoucherSchema = z.object({
  code: z.string().trim().min(3).max(40),
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(300).optional().default(""),
  discountType: z.enum(["FIXED", "PERCENT", "FREESHIP"]).default("FIXED"),
  discountValue: z.number().int().min(0).default(0),
  minOrderValue: z.number().int().min(0).optional().default(0),
  maxDiscount: z.number().int().positive().nullable().optional().default(null),
  usageLimit: z.number().int().positive().nullable().optional().default(null),
  perUserLimit: z.number().int().min(0).optional().default(1),
  targetScope: z.enum(["ALL", "TIER", "SPECIFIC_USERS"]).optional().default("ALL"),
  targetTiers: z.array(z.string()).optional().default([]),
  targetUserIds: z.array(z.string()).optional().default([]),
  sendNotification: z.boolean().optional().default(true),
  expiresAt: z.string().min(4),
});

const patchVoucherSchema = z.object({
  id: z.string().min(1),
  isActive: z.boolean().optional(),
});

async function resolveTargetCustomerIds(
  targetScope: "ALL" | "TIER" | "SPECIFIC_USERS",
  targetTiers: string[],
  targetUserIds: string[]
): Promise<string[]> {
  if (targetScope === "SPECIFIC_USERS") {
    const clean = Array.from(new Set(targetUserIds.map((s) => s.trim()).filter(Boolean)));
    if (clean.length === 0) return [];
    const users = await prisma.user.findMany({
      where: {
        id: { in: clean },
        role: "CUSTOMER",
        isActive: true,
        status: "ACTIVE",
      },
      select: { id: true },
    });
    return users.map((u) => u.id);
  }

  const activeCustomers = await prisma.user.findMany({
    where: { role: "CUSTOMER", isActive: true, status: "ACTIVE" },
    select: { id: true, loyaltyTier: true },
  });

  if (targetScope === "ALL") {
    return activeCustomers.map((u) => u.id);
  }

  const allowedTiers = new Set(targetTiers.map((t) => t.trim().toUpperCase()).filter(Boolean));
  if (allowedTiers.size === 0) return [];

  const spendAgg = await prisma.order.groupBy({
    by: ["userId"],
    where: { status: "COMPLETED" },
    _sum: { totalAmount: true },
  });
  const spendMap = new Map(spendAgg.map((a) => [a.userId, a._sum.totalAmount || 0]));

  return activeCustomers
    .filter((c) => {
      const { meta } = resolveCustomerTier(c.loyaltyTier, spendMap.get(c.id) || 0);
      return allowedTiers.has(meta.key);
    })
    .map((c) => c.id);
}

export async function GET() {
  const auth = await requireAdminPermission("marketing:manage");
  if (auth.response) return auth.response;

  const vouchers = await prisma.voucher.findMany({
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  return NextResponse.json({ vouchers });
}

export async function POST(request: Request) {
  const auth = await requireAdminPermission("marketing:manage");
  if (auth.response) return auth.response;

  const body = await request.json();
  const parsed = createVoucherSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Thông tin voucher chưa hợp lệ" },
      { status: 400 }
    );
  }

  const d = parsed.data;
  if (d.discountType !== "FREESHIP" && d.discountValue <= 0) {
    return NextResponse.json(
      { error: "Vui lòng nhập mức giảm lớn hơn 0" },
      { status: 400 }
    );
  }
  if (d.discountType === "PERCENT" && d.discountValue > 100) {
    return NextResponse.json(
      { error: "Mức giảm phần trăm không được vượt quá 100%" },
      { status: 400 }
    );
  }
  if (d.targetScope === "TIER" && d.targetTiers.length === 0) {
    return NextResponse.json(
      { error: "Vui lòng chọn ít nhất 1 hạng khách hàng áp dụng" },
      { status: 400 }
    );
  }
  if (d.targetScope === "SPECIFIC_USERS" && d.targetUserIds.length === 0) {
    return NextResponse.json(
      { error: "Vui lòng chọn ít nhất 1 khách hàng để gửi voucher riêng" },
      { status: 400 }
    );
  }

  const expiresDate = new Date(d.expiresAt);
  if (Number.isNaN(expiresDate.getTime())) {
    return NextResponse.json(
      { error: "Ngày hết hạn voucher không hợp lệ" },
      { status: 400 }
    );
  }

  const code = d.code.toUpperCase();
  const existing = await prisma.voucher.findUnique({ where: { code } });
  if (existing) {
    return NextResponse.json(
      { error: "Mã voucher này đã tồn tại" },
      { status: 409 }
    );
  }

  const cleanTiers =
    d.targetScope === "TIER"
      ? Array.from(new Set(d.targetTiers.map((s) => s.trim().toUpperCase()).filter(Boolean)))
      : [];
  const cleanUserIds =
    d.targetScope === "SPECIFIC_USERS"
      ? Array.from(new Set(d.targetUserIds.map((s) => s.trim()).filter(Boolean)))
      : [];

  const created = await prisma.voucher.create({
    data: {
      code,
      title: d.title,
      description: d.description,
      discountType: d.discountType,
      discountValue: d.discountType === "FREESHIP" ? 0 : d.discountValue,
      minOrderValue: d.minOrderValue,
      maxDiscount: d.discountType === "PERCENT" ? d.maxDiscount : null,
      usageLimit: d.usageLimit,
      perUserLimit: d.perUserLimit,
      usedCount: 0,
      targetScope: d.targetScope,
      targetTiers: cleanTiers.join(","),
      targetUserIds: cleanUserIds.join(","),
      expiresAt: expiresDate,
      isActive: true,
    },
  });

  let notifiedCount = 0;
  if (d.sendNotification) {
    const recipientIds = await resolveTargetCustomerIds(
      d.targetScope,
      cleanTiers,
      cleanUserIds
    );
    if (recipientIds.length > 0) {
      const discountLabel =
        d.discountType === "FREESHIP"
          ? "miễn phí vận chuyển"
          : d.discountType === "PERCENT"
            ? `giảm ${d.discountValue}%${d.maxDiscount ? ` (tối đa ${formatVnd(d.maxDiscount)})` : ""}`
            : `giảm ${formatVnd(d.discountValue)}`;
      const minOrderLabel =
        d.minOrderValue > 0 ? ` cho đơn từ ${formatVnd(d.minOrderValue)}` : "";
      const scopePrefix =
        d.targetScope === "SPECIFIC_USERS"
          ? "Ưu đãi riêng dành cho bạn: "
          : d.targetScope === "TIER"
            ? "Ưu đãi hạng thân thiết: "
            : "";

      await prisma.notification.createMany({
        data: recipientIds.map((userId) => ({
          userId,
          title: `${scopePrefix}Mã ${code} — ${d.title}`,
          message: `Nhập mã ${code} để được ${discountLabel}${minOrderLabel}. HSD: ${expiresDate.toLocaleDateString("vi-VN")}.`,
          type: "VOUCHER",
          linkUrl: `/checkout?voucher=${encodeURIComponent(code)}`,
        })),
      });
      notifiedCount = recipientIds.length;
    }
  }

  return NextResponse.json(
    { voucher: created, notifiedCount },
    { status: 201 }
  );
}

export async function PATCH(request: Request) {
  const auth = await requireAdminPermission("marketing:manage");
  if (auth.response) return auth.response;

  const body = await request.json();
  const parsed = patchVoucherSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ" }, { status: 400 });
  }

  const updated = await prisma.voucher.update({
    where: { id: parsed.data.id },
    data: {
      ...(parsed.data.isActive !== undefined
        ? { isActive: parsed.data.isActive }
        : {}),
    },
  });

  return NextResponse.json({ voucher: updated });
}

export async function DELETE(request: Request) {
  const auth = await requireAdminPermission("marketing:manage");
  if (auth.response) return auth.response;

  const { id } = await request.json().catch(() => ({ id: "" }));
  if (!id) {
    return NextResponse.json({ error: "Thiếu ID voucher" }, { status: 400 });
  }
  await prisma.voucher.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
