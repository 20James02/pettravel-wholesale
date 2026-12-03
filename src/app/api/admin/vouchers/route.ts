import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";

const createVoucherSchema = z.object({
  code: z.string().trim().min(3).max(40),
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(300).optional().default(""),
  discountType: z.enum(["FIXED", "PERCENT"]).default("FIXED"),
  discountValue: z.number().int().positive(),
  minOrderValue: z.number().int().min(0).optional().default(0),
  maxDiscount: z.number().int().positive().nullable().optional().default(null),
  expiresAt: z.string().min(4),
});

const patchVoucherSchema = z.object({
  id: z.string().min(1),
  isActive: z.boolean().optional(),
});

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
    return NextResponse.json({ error: "Thông tin voucher chưa hợp lệ" }, { status: 400 });
  }

  if (parsed.data.discountType === "PERCENT" && parsed.data.discountValue > 100) {
    return NextResponse.json(
      { error: "Mức giảm phần trăm không được vượt quá 100%" },
      { status: 400 }
    );
  }

  const expiresDate = new Date(parsed.data.expiresAt);
  if (Number.isNaN(expiresDate.getTime())) {
    return NextResponse.json(
      { error: "Ngày hết hạn voucher không hợp lệ" },
      { status: 400 }
    );
  }

  const code = parsed.data.code.toUpperCase();
  const existing = await prisma.voucher.findUnique({ where: { code } });
  if (existing) {
    return NextResponse.json({ error: "Mã voucher này đã tồn tại" }, { status: 409 });
  }

  const created = await prisma.voucher.create({
    data: {
      code,
      title: parsed.data.title,
      description: parsed.data.description,
      discountType: parsed.data.discountType,
      discountValue: parsed.data.discountValue,
      minOrderValue: parsed.data.minOrderValue,
      maxDiscount: parsed.data.maxDiscount,
      expiresAt: expiresDate,
      isActive: true,
    },
  });

  return NextResponse.json({ voucher: created }, { status: 201 });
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
