import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { canAccessDropshipPartner } from "@/lib/dropship";
import { recordAuditLog } from "@/lib/audit";
import {
  getClientMeta,
  hashPassword,
  normalizePhone,
} from "@/lib/security";

export const dynamic = "force-dynamic";

const accountActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("CREATE"),
    partnerId: z.string().min(1),
    phone: z.string().trim().min(8, "Nhập SĐT đăng nhập tối thiểu 8 số").max(30),
    email: z.string().trim().max(120).optional().default(""),
    fullName: z.string().trim().min(2).max(120).optional(),
    password: z.string().min(8, "Mật khẩu tối thiểu 8 ký tự").max(64),
  }),
  z.object({
    action: z.literal("RESET_PASSWORD"),
    partnerId: z.string().min(1),
    password: z.string().min(8, "Mật khẩu mới tối thiểu 8 ký tự").max(64),
  }),
  z.object({
    action: z.literal("TOGGLE_STATUS"),
    partnerId: z.string().min(1),
    status: z.enum(["ACTIVE", "SUSPENDED"]),
  }),
]);

export async function POST(request: Request) {
  try {
    const auth = await requireAdminPermission("customers:manage");
    if (auth.response) return auth.response;

    const body = await request.json().catch(() => null);
    const parsed = accountActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu tài khoản không hợp lệ" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const partner = await prisma.dropshipPartner.findUnique({
      where: { id: d.partnerId },
      include: { loginUser: true },
    });
    if (!partner) {
      return NextResponse.json({ error: "Không tìm thấy đối tác Dropship" }, { status: 404 });
    }
    if (!canAccessDropshipPartner(auth.user, partner)) {
      return NextResponse.json(
        { error: "Bạn không có quyền quản lý tài khoản đối tác thuộc nhánh Admin khác" },
        { status: 403 }
      );
    }

    const { ipAddress, userAgent } = getClientMeta(request);

    if (d.action === "CREATE") {
      if (partner.loginUserId) {
        return NextResponse.json(
          { error: "Đối tác này đã được cấp tài khoản đăng nhập. Hãy dùng tính năng Đặt lại mật khẩu." },
          { status: 409 }
        );
      }

      const cleanPhone = normalizePhone(d.phone) || d.phone.replace(/\s+/g, "");
      const cleanEmail = d.email ? d.email.toLowerCase() : null;

      const existingPhone = await prisma.user.findUnique({
        where: { phone: cleanPhone },
        select: { id: true, role: true },
      });
      if (existingPhone) {
        return NextResponse.json(
          { error: `Số điện thoại ${cleanPhone} đã được sử dụng cho một tài khoản khác` },
          { status: 409 }
        );
      }
      if (cleanEmail) {
        const existingEmail = await prisma.user.findUnique({
          where: { email: cleanEmail },
          select: { id: true },
        });
        if (existingEmail) {
          return NextResponse.json(
            { error: `Email ${cleanEmail} đã được sử dụng` },
            { status: 409 }
          );
        }
      }

      const passwordHash = await hashPassword(d.password);
      const createdUser = await prisma.$transaction(async (tx) => {
        const u = await tx.user.create({
          data: {
            phone: cleanPhone,
            email: cleanEmail,
            passwordHash,
            fullName: d.fullName || partner.contactName || partner.name,
            shopName: partner.name,
            zaloPhone: partner.zaloPhone || cleanPhone,
            address: partner.address || "",
            role: "DROPSHIP",
            ownerAdminId: partner.ownerAdminId,
            status: "ACTIVE",
            isActive: true,
            mustChangePassword: true,
          },
          select: {
            id: true,
            phone: true,
            email: true,
            fullName: true,
            status: true,
            mustChangePassword: true,
          },
        });

        await tx.dropshipPartner.update({
          where: { id: partner.id },
          data: { loginUserId: u.id },
        });

        return u;
      });

      await recordAuditLog({
        actorUserId: auth.user.id,
        targetUserId: createdUser.id,
        action: "ADMIN_CREATED_ACCOUNT",
        ipAddress,
        userAgent,
        metadata: {
          role: "DROPSHIP",
          partnerId: partner.id,
          partnerCode: partner.code,
          phone: cleanPhone,
        },
      });

      return NextResponse.json({ ok: true, user: createdUser }, { status: 201 });
    }

    if (!partner.loginUserId || !partner.loginUser) {
      return NextResponse.json(
        { error: "Đối tác này chưa có tài khoản đăng nhập" },
        { status: 404 }
      );
    }

    if (d.action === "RESET_PASSWORD") {
      const passwordHash = await hashPassword(d.password);
      await prisma.$transaction([
        prisma.user.update({
          where: { id: partner.loginUserId },
          data: {
            passwordHash,
            mustChangePassword: true,
            failedLoginAttempts: 0,
            lockedUntil: null,
          },
        }),
        prisma.userSession.updateMany({
          where: { userId: partner.loginUserId, revokedAt: null },
          data: { revokedAt: new Date() },
        }),
      ]);

      await recordAuditLog({
        actorUserId: auth.user.id,
        targetUserId: partner.loginUserId,
        action: "ADMIN_RESET_PASSWORD",
        ipAddress,
        userAgent,
        metadata: { role: "DROPSHIP", partnerCode: partner.code },
      });

      return NextResponse.json({ ok: true });
    }

    // TOGGLE_STATUS
    const isActive = d.status === "ACTIVE";
    await prisma.$transaction([
      prisma.user.update({
        where: { id: partner.loginUserId },
        data: { status: d.status, isActive },
      }),
      ...(!isActive
        ? [
            prisma.userSession.updateMany({
              where: { userId: partner.loginUserId, revokedAt: null },
              data: { revokedAt: new Date() },
            }),
          ]
        : []),
    ]);

    await recordAuditLog({
      actorUserId: auth.user.id,
      targetUserId: partner.loginUserId,
      action: isActive ? "ADMIN_ACTIVATED_ACCOUNT" : "ADMIN_SUSPENDED_ACCOUNT",
      ipAddress,
      userAgent,
      metadata: { role: "DROPSHIP", partnerCode: partner.code },
    });

    return NextResponse.json({ ok: true, status: d.status });
  } catch (err) {
    console.error("POST /api/admin/dropship/account error:", err);
    return NextResponse.json(
      { error: "Không thể xử lý tài khoản Dropship" },
      { status: 500 }
    );
  }
}
