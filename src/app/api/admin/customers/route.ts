import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import {
  buildOwnedScopeWhere,
  getEffectiveOwnerAdminId,
} from "@/lib/admin-scope";
import {
  generateTempPassword,
  getClientMeta,
  hashPassword,
  isValidContactPhone,
  isValidTaxCode,
  normalizeContactPhone,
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
  const auth = await requireAdminPermission("customers:manage");
  if (auth.response) return auth.response;

  const customers = await prisma.user.findMany({
    where: {
      role: "CUSTOMER",
      ...buildOwnedScopeWhere(auth.user),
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
      allowBelowMinOrder: true,
      lastLoginAt: true,
      createdAt: true,
      _count: { select: { orders: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 500,
  });

  return NextResponse.json({ customers });
}

export async function POST(request: Request) {
  const { ipAddress, userAgent } = getClientMeta(request);

  try {
    const auth = await requireAdminPermission("customers:manage");
    if (auth.response) return auth.response;
    const admin = auth.user;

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

    if (!isValidContactPhone(parsed.data.phone, "WHATSAPP")) {
      return NextResponse.json(
        { error: "Số điện thoại đại lý không hợp lệ (VN: 09xxxxxxxx hoặc Quốc tế: +66...)" },
        { status: 400 }
      );
    }
    const normalizedPhone = normalizeContactPhone(parsed.data.phone);
    const phoneCandidates = Array.from(
      new Set([
        normalizedPhone,
        normalizedPhone.replace(/^\+/, ""),
        parsed.data.phone.trim(),
      ])
    ).filter(Boolean);

    if (parsed.data.taxCode && !isValidTaxCode(parsed.data.taxCode)) {
      return NextResponse.json(
        { error: "Mã số thuế không hợp lệ (10 số hoặc 10 số-3 số)" },
        { status: 400 }
      );
    }

    const emailValue = parsed.data.email
      ? parsed.data.email.trim().toLowerCase()
      : null;

    const existingPhone = await prisma.user.findFirst({
      where: { phone: { in: phoneCandidates } },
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

    const effectiveOwnerAdminId = getEffectiveOwnerAdminId(admin);
    const { created, linkedOrdersCount } = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          phone: normalizedPhone,
          zaloPhone: parsed.data.zaloPhone
            ? normalizeContactPhone(parsed.data.zaloPhone)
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
          ownerAdminId: effectiveOwnerAdminId,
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

      // Automatically link any prior Admin-created orders assigned to this phone number within same Admin branch
      const linked = await tx.order.updateMany({
        where: {
          userId: null,
          assignedPhone: { in: phoneCandidates },
          OR: [{ ownerAdminId: null }, { ownerAdminId: effectiveOwnerAdminId }],
        },
        data: {
          userId: user.id,
        },
      });

      return { created: user, linkedOrdersCount: linked.count };
    });

    await Promise.all([
      recordAuditLog({
        actorUserId: admin.id,
        targetUserId: created.id,
        action: "ADMIN_CREATED_ACCOUNT",
        ipAddress,
        userAgent,
        metadata: {
          phone: normalizedPhone,
          shopName: created.shopName,
          mustChangePassword: created.mustChangePassword,
          linkedOrdersCount,
        },
      }),
      linkedOrdersCount > 0
        ? prisma.notification.create({
            data: {
              userId: created.id,
              title: `Đã tự động liên kết ${linkedOrdersCount} đơn hàng trước đó`,
              message: `Hệ thống đã tự động gắn ${linkedOrdersCount} đơn hàng sỉ trước đây theo SĐT ${normalizedPhone} vào tài khoản của bạn.`,
              type: "ORDER",
              linkUrl: "/orders",
            },
          })
        : Promise.resolve(null),
    ]);

    return NextResponse.json(
      {
        customer: created,
        linkedOrdersCount,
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
