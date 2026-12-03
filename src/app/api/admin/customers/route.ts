import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import {
  generateTempPassword,
  getClientMeta,
  hashPassword,
  isValidTaxCode,
  isValidVnPhone,
  normalizePhone,
} from "@/lib/security";
import { recordAuditLog } from "@/lib/audit";

const createCustomerSchema = z.object({
  phone: z.string().trim().min(8, "Số điện thoại không hợp lệ").max(25),
  email: z.string().trim().email().optional().or(z.literal("")),
  password: z.string().min(6).max(64).optional().or(z.literal("")),
  fullName: z.string().trim().min(2).max(100),
  shopName: z.string().trim().min(2).max(120),
  zaloPhone: z.string().trim().max(25).optional().default(""),
  address: z.string().trim().min(5).max(300),
  businessType: z
    .enum(["HOUSEHOLD", "COMPANY", "INDIVIDUAL"])
    .optional()
    .default("HOUSEHOLD"),
  businessName: z.string().trim().max(200).optional().default(""),
  taxCode: z.string().trim().max(20).optional().default(""),
  taxAddress: z.string().trim().max(300).optional().default(""),
  invoiceEmail: z.string().trim().max(120).optional().default(""),
  mustChangePassword: z.boolean().optional().default(true),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const customers = await prisma.user.findMany({
    where: { role: "CUSTOMER" },
    select: {
      id: true,
      email: true,
      phone: true,
      zaloPhone: true,
      fullName: true,
      shopName: true,
      address: true,
      businessType: true,
      businessName: true,
      taxCode: true,
      taxAddress: true,
      invoiceEmail: true,
      status: true,
      isActive: true,
      mustChangePassword: true,
      lastLoginAt: true,
      createdAt: true,
      _count: { select: { orders: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ customers });
}

export async function POST(request: Request) {
  const { ipAddress, userAgent } = getClientMeta(request);

  try {
    const admin = await getSessionUser();
    if (!admin || admin.role !== "ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = createCustomerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Thông tin đại lý chưa hợp lệ",
        },
        { status: 400 }
      );
    }

    const normalizedPhone = normalizePhone(parsed.data.phone);
    if (!isValidVnPhone(normalizedPhone)) {
      return NextResponse.json(
        { error: "Số điện thoại đại lý không đúng định dạng Việt Nam" },
        { status: 400 }
      );
    }

    if (parsed.data.taxCode && !isValidTaxCode(parsed.data.taxCode)) {
      return NextResponse.json(
        { error: "Mã số thuế không hợp lệ (10 số hoặc 10 số-3 số)" },
        { status: 400 }
      );
    }

    const emailValue = parsed.data.email
      ? parsed.data.email.trim().toLowerCase()
      : null;

    const existingPhone = await prisma.user.findUnique({
      where: { phone: normalizedPhone },
      select: { id: true },
    });
    if (existingPhone) {
      return NextResponse.json(
        { error: "Số điện thoại này đã có tài khoản trong hệ thống" },
        { status: 409 }
      );
    }

    if (emailValue) {
      const existingEmail = await prisma.user.findUnique({
        where: { email: emailValue },
        select: { id: true },
      });
      if (existingEmail) {
        return NextResponse.json(
          { error: "Email này đã tồn tại trong hệ thống" },
          { status: 409 }
        );
      }
    }

    const rawTempPassword =
      parsed.data.password && parsed.data.password.length >= 6
        ? parsed.data.password
        : generateTempPassword();

    const passwordHash = await hashPassword(rawTempPassword);

    const created = await prisma.user.create({
      data: {
        phone: normalizedPhone,
        zaloPhone: parsed.data.zaloPhone
          ? normalizePhone(parsed.data.zaloPhone)
          : normalizedPhone,
        email: emailValue,
        passwordHash,
        fullName: parsed.data.fullName,
        shopName: parsed.data.shopName,
        address: parsed.data.address,
        businessType: parsed.data.businessType,
        businessName: parsed.data.businessName,
        taxCode: parsed.data.taxCode,
        taxAddress: parsed.data.taxAddress,
        invoiceEmail: parsed.data.invoiceEmail || emailValue || "",
        role: "CUSTOMER",
        status: "ACTIVE",
        isActive: true,
        mustChangePassword: parsed.data.mustChangePassword,
      },
      select: {
        id: true,
        email: true,
        phone: true,
        zaloPhone: true,
        fullName: true,
        shopName: true,
        address: true,
        businessType: true,
        businessName: true,
        taxCode: true,
        taxAddress: true,
        invoiceEmail: true,
        status: true,
        isActive: true,
        mustChangePassword: true,
        createdAt: true,
      },
    });

    await recordAuditLog({
      actorUserId: admin.id,
      targetUserId: created.id,
      action: "ADMIN_CREATED_ACCOUNT",
      ipAddress,
      userAgent,
      metadata: {
        phone: normalizedPhone,
        shopName: created.shopName,
        mustChangePassword: created.mustChangePassword,
      },
    });

    return NextResponse.json(
      {
        customer: created,
        tempPassword: rawTempPassword,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/admin/customers error:", err);
    return NextResponse.json(
      { error: "Không thể tạo tài khoản đại lý" },
      { status: 500 }
    );
  }
}
