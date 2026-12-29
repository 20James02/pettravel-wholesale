import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission, revokeAllUserSessions } from "@/lib/auth";
import { canManageCustomer } from "@/lib/admin-scope";
import {
  generateTempPassword,
  getClientMeta,
  hashPassword,
  isValidContactPhone,
  isValidTaxCode,
  normalizeContactPhone,
} from "@/lib/security";
import { recordAuditLog } from "@/lib/audit";

const patchCustomerSchema = z.object({
  action: z
    .enum(["SUSPEND", "ACTIVATE", "RESET_PASSWORD", "UPDATE_INFO"])
    .optional()
    .default("UPDATE_INFO"),
  tempPassword: z.string().min(6).max(64).optional(),
  phone: z.string().trim().min(8).max(30).optional(),
  fullName: z.string().trim().min(2).max(100).optional(),
  shopName: z.string().trim().min(2).max(120).optional(),
  zaloPhone: z.string().trim().max(30).optional(),
  address: z.string().trim().min(5).max(300).optional(),
  businessType: z.enum(["HOUSEHOLD", "COMPANY", "INDIVIDUAL"]).optional(),
  businessName: z.string().trim().max(200).optional(),
  taxCode: z.string().trim().max(20).optional(),
  taxAddress: z.string().trim().max(300).optional(),
  invoiceEmail: z.string().trim().max(120).optional(),
  internalNote: z.string().trim().max(1000).optional(),
  assignedStaffId: z.string().trim().max(80).nullable().optional(),
  loyaltyTier: z
    .enum(["AUTO", "STANDARD", "SILVER", "GOLD", "DIAMOND", "VIP"])
    .optional(),
  allowBelowMinOrder: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { ipAddress, userAgent } = getClientMeta(request);

  try {
    const auth = await requireAdminPermission("customers:manage");
    if (auth.response) return auth.response;
    const admin = auth.user;

    const { id } = await context.params;
    const target = await prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true, phone: true, shopName: true, ownerAdminId: true },
    });
    if (!target || target.role !== "CUSTOMER") {
      return NextResponse.json(
        { error: "Không tìm thấy tài khoản đại lý" },
        { status: 404 }
      );
    }
    if (!canManageCustomer(admin, target)) {
      return NextResponse.json(
        { error: "Đại lý này thuộc quyền quản lý của Admin khác" },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = patchCustomerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dữ liệu cập nhật không hợp lệ" },
        { status: 400 }
      );
    }

    if (parsed.data.action === "SUSPEND") {
      const updated = await prisma.user.update({
        where: { id },
        data: { status: "SUSPENDED", isActive: false },
        select: { id: true, status: true, isActive: true },
      });
      const revokedSessions = await revokeAllUserSessions(id);
      await recordAuditLog({
        actorUserId: admin.id,
        targetUserId: id,
        action: "ADMIN_SUSPENDED_ACCOUNT",
        ipAddress,
        userAgent,
        metadata: { revokedSessions },
      });
      return NextResponse.json({ customer: updated, revokedSessions });
    }

    if (parsed.data.action === "ACTIVATE") {
      const updated = await prisma.user.update({
        where: { id },
        data: {
          status: "ACTIVE",
          isActive: true,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
        select: { id: true, status: true, isActive: true },
      });
      await recordAuditLog({
        actorUserId: admin.id,
        targetUserId: id,
        action: "ADMIN_ACTIVATED_ACCOUNT",
        ipAddress,
        userAgent,
      });
      return NextResponse.json({ customer: updated });
    }

    if (parsed.data.action === "RESET_PASSWORD") {
      const newTempPassword = parsed.data.tempPassword || generateTempPassword();
      const passwordHash = await hashPassword(newTempPassword);
      await prisma.user.update({
        where: { id },
        data: {
          passwordHash,
          mustChangePassword: true,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      });
      const revokedSessions = await revokeAllUserSessions(id);
      await recordAuditLog({
        actorUserId: admin.id,
        targetUserId: id,
        action: "ADMIN_RESET_PASSWORD",
        ipAddress,
        userAgent,
        metadata: { revokedSessions },
      });
      return NextResponse.json({
        ok: true,
        tempPassword: newTempPassword,
        revokedSessions,
      });
    }

    // UPDATE_INFO
    let normalizedPhone: string | undefined;
    if (parsed.data.phone !== undefined) {
      normalizedPhone = normalizeContactPhone(parsed.data.phone);
      if (!isValidContactPhone(normalizedPhone)) {
        return NextResponse.json(
          { error: "Số điện thoại đăng nhập không hợp lệ" },
          { status: 400 }
        );
      }
      if (normalizedPhone !== target.phone) {
        const dup = await prisma.user.findUnique({
          where: { phone: normalizedPhone },
          select: { id: true, shopName: true, fullName: true },
        });
        if (dup && dup.id !== id) {
          return NextResponse.json(
            {
              error: `Số điện thoại ${normalizedPhone} đã thuộc về tài khoản khác (${dup.shopName || dup.fullName})`,
            },
            { status: 409 }
          );
        }
      }
    }

    if (parsed.data.taxCode && !isValidTaxCode(parsed.data.taxCode)) {
      return NextResponse.json(
        { error: "Mã số thuế không hợp lệ" },
        { status: 400 }
      );
    }

    if (parsed.data.assignedStaffId) {
      const staff = await prisma.user.findFirst({
        where: {
          id: parsed.data.assignedStaffId,
          role: { in: ["ADMIN", "SALES_STAFF"] },
          isActive: true,
        },
        select: { id: true },
      });
      if (!staff) {
        return NextResponse.json(
          { error: "Nhân viên phụ trách không hợp lệ" },
          { status: 400 }
        );
      }
    }

    const updated = await prisma.user.update({
      where: { id },
      data: {
        ...(normalizedPhone !== undefined ? { phone: normalizedPhone } : {}),
        ...(parsed.data.fullName !== undefined
          ? { fullName: parsed.data.fullName }
          : {}),
        ...(parsed.data.shopName !== undefined
          ? { shopName: parsed.data.shopName }
          : {}),
        ...(parsed.data.zaloPhone !== undefined
          ? { zaloPhone: parsed.data.zaloPhone }
          : {}),
        ...(parsed.data.address !== undefined
          ? { address: parsed.data.address }
          : {}),
        ...(parsed.data.businessType !== undefined
          ? { businessType: parsed.data.businessType }
          : {}),
        ...(parsed.data.businessName !== undefined
          ? { businessName: parsed.data.businessName }
          : {}),
        ...(parsed.data.taxCode !== undefined
          ? { taxCode: parsed.data.taxCode }
          : {}),
        ...(parsed.data.taxAddress !== undefined
          ? { taxAddress: parsed.data.taxAddress }
          : {}),
        ...(parsed.data.invoiceEmail !== undefined
          ? { invoiceEmail: parsed.data.invoiceEmail }
          : {}),
        ...(parsed.data.internalNote !== undefined
          ? { internalNote: parsed.data.internalNote }
          : {}),
        ...(parsed.data.assignedStaffId !== undefined
          ? { assignedStaffId: parsed.data.assignedStaffId || null }
          : {}),
        ...(parsed.data.loyaltyTier !== undefined
          ? { loyaltyTier: parsed.data.loyaltyTier }
          : {}),
        ...(parsed.data.allowBelowMinOrder !== undefined
          ? { allowBelowMinOrder: parsed.data.allowBelowMinOrder }
          : {}),
      },
      select: {
        id: true,
        phone: true,
        fullName: true,
        shopName: true,
        zaloPhone: true,
        address: true,
        businessType: true,
        businessName: true,
        taxCode: true,
        taxAddress: true,
        invoiceEmail: true,
        internalNote: true,
        assignedStaffId: true,
        loyaltyTier: true,
        allowBelowMinOrder: true,
        status: true,
        mustChangePassword: true,
      },
    });

    await recordAuditLog({
      actorUserId: admin.id,
      targetUserId: id,
      action: "ADMIN_UPDATED_ACCOUNT",
      ipAddress,
      userAgent,
      ...(normalizedPhone && normalizedPhone !== target.phone
        ? { metadata: { phoneChangedFrom: target.phone, phoneChangedTo: normalizedPhone } }
        : {}),
    });

    return NextResponse.json({ customer: updated });
  } catch (err) {
    console.error("PATCH /api/admin/customers/[id] error:", err);
    return NextResponse.json(
      { error: "Không thể cập nhật tài khoản đại lý" },
      { status: 500 }
    );
  }
}
