import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import {
  canAccessDropshipPartner,
  getEffectiveAdminOwnerId,
} from "@/lib/dropship";
import { isAdminPortalRole } from "@/lib/rbac";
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
    confirmSyncExisting: z.boolean().optional().default(false),
    targetRole: z.enum(["DROPSHIP", "CUSTOMER"]).optional().default("DROPSHIP"),
    resetPasswordOnSync: z.boolean().optional().default(false),
  }),
  z.object({
    action: z.literal("SWITCH_ROLE"),
    partnerId: z.string().min(1),
    targetRole: z.enum(["DROPSHIP", "CUSTOMER"]),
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
    const effectiveOwnerId = getEffectiveAdminOwnerId(auth.user);

    if (d.action === "CREATE") {
      if (partner.loginUserId) {
        return NextResponse.json(
          { error: "Đối tác này đã được cấp tài khoản đăng nhập. Hãy dùng tính năng Quản lý tài khoản." },
          { status: 409 }
        );
      }

      const cleanPhone = normalizePhone(d.phone) || d.phone.replace(/\s+/g, "");
      const cleanEmail = d.email ? d.email.toLowerCase() : null;

      const existingPhoneUser = await prisma.user.findUnique({
        where: { phone: cleanPhone },
        include: {
          dropshipPartner: { select: { id: true, code: true, name: true } },
          _count: { select: { orders: true } },
        },
      });

      if (existingPhoneUser) {
        // Never allow converting Admin / Staff / SuperAdmin accounts
        if (existingPhoneUser.isSuperAdmin || isAdminPortalRole(existingPhoneUser.role)) {
          return NextResponse.json(
            {
              error: `Số điện thoại ${cleanPhone} thuộc tài khoản Quản trị / Nhân viên, không thể chuyển sang Dropship`,
            },
            { status: 409 }
          );
        }

        // Prevent hijacking a login already linked to another DropshipPartner
        if (
          existingPhoneUser.dropshipPartner &&
          existingPhoneUser.dropshipPartner.id !== partner.id
        ) {
          return NextResponse.json(
            {
              error: `Số điện thoại ${cleanPhone} đã gắn với đối tác Dropship khác (${existingPhoneUser.dropshipPartner.name} - ${existingPhoneUser.dropshipPartner.code})`,
            },
            { status: 409 }
          );
        }

        // Enforce multi-admin branch isolation for existing dealer accounts
        if (
          !auth.user.isSuperAdmin &&
          existingPhoneUser.ownerAdminId &&
          effectiveOwnerId &&
          existingPhoneUser.ownerAdminId !== effectiveOwnerId
        ) {
          return NextResponse.json(
            {
              error: `Tài khoản đại lý ${cleanPhone} đang thuộc quyền quản lý của nhánh Admin khác`,
            },
            { status: 403 }
          );
        }

        // Step 1: Ask Admin to confirm syncing profile & choosing target role (CUSTOMER vs DROPSHIP)
        if (!d.confirmSyncExisting) {
          return NextResponse.json({
            ok: false,
            needsConfirmation: true,
            existingUser: {
              id: existingPhoneUser.id,
              fullName: existingPhoneUser.fullName,
              shopName: existingPhoneUser.shopName,
              phone: existingPhoneUser.phone,
              zaloPhone: existingPhoneUser.zaloPhone,
              email: existingPhoneUser.email,
              address: existingPhoneUser.address,
              role: existingPhoneUser.role,
              status: existingPhoneUser.status,
              orderCount: existingPhoneUser._count.orders,
            },
          });
        }

        // Step 2: Confirmed — sync profile 2-way & link account with Admin's chosen role
        const finalRole = d.targetRole;
        const shouldRevokeSessions =
          existingPhoneUser.role !== finalRole || d.resetPasswordOnSync;
        const newHash = d.resetPasswordOnSync
          ? await hashPassword(d.password)
          : null;

        const syncedUser = await prisma.$transaction(async (tx) => {
          const updatedUser = await tx.user.update({
            where: { id: existingPhoneUser.id },
            data: {
              role: finalRole,
              zaloPhone: existingPhoneUser.zaloPhone || partner.zaloPhone || cleanPhone,
              address: existingPhoneUser.address || partner.address || "",
              ...(newHash
                ? {
                    passwordHash: newHash,
                    mustChangePassword: true,
                    failedLoginAttempts: 0,
                    lockedUntil: null,
                  }
                : {}),
            },
            select: {
              id: true,
              phone: true,
              email: true,
              fullName: true,
              role: true,
              status: true,
              mustChangePassword: true,
            },
          });

          // Sync missing profile fields from existing dealer into DropshipPartner
          await tx.dropshipPartner.update({
            where: { id: partner.id },
            data: {
              loginUserId: existingPhoneUser.id,
              contactName: partner.contactName || existingPhoneUser.fullName,
              zaloPhone:
                partner.zaloPhone || existingPhoneUser.zaloPhone || existingPhoneUser.phone,
              phone: partner.phone || existingPhoneUser.phone,
              email: partner.email || existingPhoneUser.email || "",
              address: partner.address || existingPhoneUser.address || "",
            },
          });

          if (shouldRevokeSessions) {
            await tx.userSession.updateMany({
              where: { userId: existingPhoneUser.id, revokedAt: null },
              data: { revokedAt: new Date() },
            });
          }

          return updatedUser;
        });

        await recordAuditLog({
          actorUserId: auth.user.id,
          targetUserId: existingPhoneUser.id,
          action: "ADMIN_UPDATED_ACCOUNT",
          ipAddress,
          userAgent,
          metadata: {
            operation: "SYNC_EXISTING_DEALER_TO_DROPSHIP",
            partnerId: partner.id,
            partnerCode: partner.code,
            fromRole: existingPhoneUser.role,
            toRole: finalRole,
            resetPassword: d.resetPasswordOnSync,
          },
        });

        return NextResponse.json({
          ok: true,
          synced: true,
          user: syncedUser,
        });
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
            role: true,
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

    if (d.action === "SWITCH_ROLE") {
      if (
        partner.loginUser.isSuperAdmin ||
        isAdminPortalRole(partner.loginUser.role)
      ) {
        return NextResponse.json(
          { error: "Không thể đổi vai trò tài khoản Quản trị / Nhân viên" },
          { status: 403 }
        );
      }

      const fromRole = partner.loginUser.role;
      await prisma.$transaction([
        prisma.user.update({
          where: { id: partner.loginUserId },
          data: { role: d.targetRole },
        }),
        prisma.userSession.updateMany({
          where: { userId: partner.loginUserId, revokedAt: null },
          data: { revokedAt: new Date() },
        }),
      ]);

      await recordAuditLog({
        actorUserId: auth.user.id,
        targetUserId: partner.loginUserId,
        action: "ADMIN_UPDATED_ACCOUNT",
        ipAddress,
        userAgent,
        metadata: {
          operation: "SWITCH_ROLE",
          partnerCode: partner.code,
          fromRole,
          toRole: d.targetRole,
        },
      });

      return NextResponse.json({ ok: true, role: d.targetRole });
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
        metadata: { role: partner.loginUser.role, partnerCode: partner.code },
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
      metadata: { role: partner.loginUser.role, partnerCode: partner.code },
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
