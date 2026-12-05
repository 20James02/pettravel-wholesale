import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission, revokeAllUserSessions } from "@/lib/auth";
import {
  generateTempPassword,
  getClientMeta,
  hashPassword,
  isValidVnPhone,
  normalizePhone,
} from "@/lib/security";
import { recordAuditLog } from "@/lib/audit";

const createStaffSchema = z.object({
  phone: z.string().trim().min(8).max(25),
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().optional().or(z.literal("")),
  role: z.enum(["ADMIN", "SALES_STAFF", "ACCOUNTANT", "WAREHOUSE_STAFF"]),
});

const patchStaffSchema = z.object({
  id: z.string().min(1),
  role: z
    .enum(["ADMIN", "SALES_STAFF", "ACCOUNTANT", "WAREHOUSE_STAFF"])
    .optional(),
  action: z.enum(["SUSPEND", "ACTIVATE", "UPDATE_ROLE"]).default("UPDATE_ROLE"),
});

export async function GET() {
  const auth = await requireAdminPermission("security:manage");
  if (auth.response) return auth.response;

  const staff = await prisma.user.findMany({
    where: {
      role: { in: ["ADMIN", "SALES_STAFF", "ACCOUNTANT", "WAREHOUSE_STAFF"] },
    },
    select: {
      id: true,
      fullName: true,
      phone: true,
      email: true,
      role: true,
      status: true,
      mustChangePassword: true,
      lastLoginAt: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ staff });
}

export async function POST(request: Request) {
  const auth = await requireAdminPermission("security:manage");
  if (auth.response) return auth.response;
  const admin = auth.user;

  const body = await request.json();
  const parsed = createStaffSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Thông tin nhân viên chưa hợp lệ" },
      { status: 400 }
    );
  }

  const phone = normalizePhone(parsed.data.phone);
  if (!isValidVnPhone(phone)) {
    return NextResponse.json(
      { error: "Số điện thoại nhân viên không hợp lệ" },
      { status: 400 }
    );
  }

  const exists = await prisma.user.findUnique({ where: { phone } });
  if (exists) {
    return NextResponse.json(
      { error: "Số điện thoại này đã có tài khoản" },
      { status: 409 }
    );
  }

  const tempPassword = generateTempPassword();
  const passwordHash = await hashPassword(tempPassword);

  const created = await prisma.user.create({
    data: {
      phone,
      zaloPhone: phone,
      email: parsed.data.email ? parsed.data.email.toLowerCase() : null,
      passwordHash,
      fullName: parsed.data.fullName,
      shopName: "LyePet WholeSale Nội bộ",
      address: "Kho Tổng LyePet WholeSale",
      role: parsed.data.role,
      status: "ACTIVE",
      isActive: true,
      mustChangePassword: true,
    },
    select: {
      id: true,
      fullName: true,
      phone: true,
      email: true,
      role: true,
      status: true,
      mustChangePassword: true,
      createdAt: true,
    },
  });

  const { ipAddress, userAgent } = getClientMeta(request);
  await recordAuditLog({
    actorUserId: admin.id,
    targetUserId: created.id,
    action: "ADMIN_CREATED_ACCOUNT",
    ipAddress,
    userAgent,
    metadata: { staffRole: created.role, phone },
  });

  return NextResponse.json({ staff: created, tempPassword }, { status: 201 });
}

export async function PATCH(request: Request) {
  const auth = await requireAdminPermission("security:manage");
  if (auth.response) return auth.response;
  const admin = auth.user;

  const { ipAddress, userAgent } = getClientMeta(request);
  const body = await request.json();
  const parsed = patchStaffSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ" }, { status: 400 });
  }

  const target = await prisma.user.findUnique({
    where: { id: parsed.data.id },
    select: { id: true, role: true, fullName: true, phone: true },
  });
  if (!target || target.role === "CUSTOMER") {
    return NextResponse.json(
      { error: "Không tìm thấy tài khoản nhân sự hợp lệ" },
      { status: 404 }
    );
  }

  if (parsed.data.id === admin.id && parsed.data.action === "SUSPEND") {
    return NextResponse.json(
      { error: "Không thể tự khóa tài khoản của chính mình" },
      { status: 400 }
    );
  }

  if (
    parsed.data.id === admin.id &&
    parsed.data.role &&
    parsed.data.role !== admin.role
  ) {
    return NextResponse.json(
      { error: "Không thể tự thay đổi quyền của chính mình" },
      { status: 400 }
    );
  }

  if (parsed.data.action === "SUSPEND") {
    await prisma.user.update({
      where: { id: parsed.data.id },
      data: { status: "SUSPENDED", isActive: false },
    });
    await revokeAllUserSessions(parsed.data.id);
    await recordAuditLog({
      actorUserId: admin.id,
      targetUserId: target.id,
      action: "ADMIN_SUSPENDED_ACCOUNT",
      ipAddress,
      userAgent,
      metadata: { targetRole: target.role, phone: target.phone },
    });
    return NextResponse.json({ ok: true, status: "SUSPENDED" });
  }

  if (parsed.data.action === "ACTIVATE") {
    await prisma.user.update({
      where: { id: parsed.data.id },
      data: { status: "ACTIVE", isActive: true },
    });
    await recordAuditLog({
      actorUserId: admin.id,
      targetUserId: target.id,
      action: "ADMIN_ACTIVATED_ACCOUNT",
      ipAddress,
      userAgent,
      metadata: { targetRole: target.role, phone: target.phone },
    });
    return NextResponse.json({ ok: true, status: "ACTIVE" });
  }

  if (parsed.data.role) {
    const updated = await prisma.user.update({
      where: { id: parsed.data.id },
      data: { role: parsed.data.role },
      select: { id: true, role: true },
    });
    await recordAuditLog({
      actorUserId: admin.id,
      targetUserId: target.id,
      action: "ADMIN_UPDATED_ACCOUNT",
      ipAddress,
      userAgent,
      metadata: { fromRole: target.role, toRole: parsed.data.role },
    });
    return NextResponse.json({ ok: true, staff: updated });
  }

  return NextResponse.json({ ok: true });
}
