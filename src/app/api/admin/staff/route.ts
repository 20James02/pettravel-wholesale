import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission, revokeAllUserSessions } from "@/lib/auth";
import {
  ASSIGNABLE_STAFF_PERMISSIONS,
  parseCustomPermissions,
  type AdminPermission,
} from "@/lib/rbac";
import {
  ADMIN_REF_SLUG_REGEX,
  canManageStaff,
  ensureAdminProfile,
  invalidateAdminProfileCache,
  normalizeRefSlug,
} from "@/lib/admin-scope";
import {
  generateTempPassword,
  getClientMeta,
  hashPassword,
  isValidVnPhone,
  normalizePhone,
} from "@/lib/security";
import { recordAuditLog } from "@/lib/audit";

const assignablePermEnum = z.enum([
  "dashboard:view",
  "orders:view",
  "orders:edit",
  "orders:confirm_payment",
  "invoices:manage",
  "products:manage",
  "customers:manage",
  "marketing:manage",
]);

const createStaffSchema = z.object({
  phone: z.string().trim().min(8).max(25),
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().optional().or(z.literal("")),
  role: z.enum(["ADMIN", "SALES_STAFF", "ACCOUNTANT", "WAREHOUSE_STAFF"]),
  customPermissions: z.array(assignablePermEnum).optional(),
  // Optional Admin branch profile fields when Super Admin creates a new ADMIN
  refSlug: z.string().trim().max(40).optional().default(""),
  tagName: z.string().trim().max(40).optional().default(""),
  tagColor: z
    .enum(["teal", "blue", "violet", "amber", "rose", "emerald", "orange", "slate"])
    .optional()
    .default("teal"),
});

const patchStaffSchema = z.object({
  id: z.string().min(1),
  role: z
    .enum(["ADMIN", "SALES_STAFF", "ACCOUNTANT", "WAREHOUSE_STAFF"])
    .optional(),
  customPermissions: z.array(assignablePermEnum).nullable().optional(),
  action: z
    .enum([
      "SUSPEND",
      "ACTIVATE",
      "UPDATE_ROLE",
      "UPDATE_PERMISSIONS",
      "RESET_PASSWORD",
    ])
    .default("UPDATE_ROLE"),
});

export async function GET() {
  const auth = await requireAdminPermission("security:manage");
  if (auth.response) return auth.response;
  const admin = auth.user;

  if (admin.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Chỉ Admin nhánh mới có quyền quản lý nhân sự" },
      { status: 403 }
    );
  }

  // Super Admin sees ALL staff across all branches; Branch Admin only sees staff they created
  const myStaff = await prisma.user.findMany({
    where: admin.isSuperAdmin
      ? {
          isSuperAdmin: false,
          role: { in: ["SALES_STAFF", "ACCOUNTANT", "WAREHOUSE_STAFF"] },
        }
      : {
          ownerAdminId: admin.id,
          isSuperAdmin: false,
          role: { in: ["SALES_STAFF", "ACCOUNTANT", "WAREHOUSE_STAFF"] },
        },
    select: {
      id: true,
      fullName: true,
      phone: true,
      email: true,
      role: true,
      ownerAdminId: true,
      ownerAdmin: {
        select: {
          fullName: true,
          adminProfile: { select: { tagName: true } },
        },
      },
      customPermissionsJson: true,
      status: true,
      mustChangePassword: true,
      lastLoginAt: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
  });

  // Super Admin also sees all ADMIN branches for system governance
  let adminBranches: Array<{
    id: string;
    fullName: string;
    phone: string;
    email: string | null;
    role: string;
    isSuperAdmin: boolean;
    status: string;
    mustChangePassword: boolean;
    lastLoginAt: Date | null;
    createdAt: Date;
    adminProfile: {
      refSlug: string;
      tagName: string;
      tagColor: string;
      isLinkActive: boolean;
    } | null;
    customerCount: number;
    staffCount: number;
  }> = [];

  if (admin.isSuperAdmin) {
    // Only list non-SuperAdmin branch Admins (Super Admin stays stealth/hidden)
    const admins = await prisma.user.findMany({
      where: { role: "ADMIN", isSuperAdmin: false },
      select: {
        id: true,
        fullName: true,
        phone: true,
        email: true,
        role: true,
        isSuperAdmin: true,
        status: true,
        mustChangePassword: true,
        lastLoginAt: true,
        createdAt: true,
        adminProfile: {
          select: {
            refSlug: true,
            tagName: true,
            tagColor: true,
            isLinkActive: true,
          },
        },
      },
      orderBy: { createdAt: "asc" },
    });

    const [customerCounts, staffCounts] = await Promise.all([
      prisma.user.groupBy({
        by: ["ownerAdminId"],
        where: { role: "CUSTOMER", ownerAdminId: { not: null } },
        _count: { id: true },
      }),
      prisma.user.groupBy({
        by: ["ownerAdminId"],
        where: {
          role: { in: ["SALES_STAFF", "ACCOUNTANT", "WAREHOUSE_STAFF"] },
          ownerAdminId: { not: null },
        },
        _count: { id: true },
      }),
    ]);

    const custMap = new Map(
      customerCounts.map((c) => [c.ownerAdminId, c._count.id])
    );
    const staffMap = new Map(
      staffCounts.map((s) => [s.ownerAdminId, s._count.id])
    );

    adminBranches = await Promise.all(
      admins.map(async (a) => {
        const prof =
          a.adminProfile ||
          (await ensureAdminProfile({
            id: a.id,
            fullName: a.fullName,
            phone: a.phone,
          }));
        return {
          ...a,
          adminProfile: {
            refSlug: prof.refSlug,
            tagName: prof.tagName,
            tagColor: prof.tagColor,
            isLinkActive: prof.isLinkActive,
          },
          customerCount: custMap.get(a.id) || 0,
          staffCount: staffMap.get(a.id) || 0,
        };
      })
    );
  }

  return NextResponse.json({
    staff: myStaff.map((s) => ({
      ...s,
      customPermissions: parseCustomPermissions(s.customPermissionsJson),
    })),
    adminBranches,
    isSuperAdmin: admin.isSuperAdmin,
    currentAdminId: admin.id,
  });
}

export async function POST(request: Request) {
  const auth = await requireAdminPermission("security:manage");
  if (auth.response) return auth.response;
  const admin = auth.user;

  if (admin.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Chỉ Admin nhánh mới có quyền tạo nhân viên" },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = createStaffSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Thông tin nhân viên chưa hợp lệ" },
      { status: 400 }
    );
  }

  const d = parsed.data;

  // Only Super Admin may create another ADMIN branch
  if (d.role === "ADMIN" && !admin.isSuperAdmin) {
    return NextResponse.json(
      { error: "Chỉ Super Admin mới có quyền tạo thêm tài khoản Admin nhánh" },
      { status: 403 }
    );
  }

  const phone = normalizePhone(d.phone);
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

  let cleanRefSlug = "";
  if (d.role === "ADMIN" && d.refSlug) {
    cleanRefSlug = normalizeRefSlug(d.refSlug);
    if (!ADMIN_REF_SLUG_REGEX.test(cleanRefSlug)) {
      return NextResponse.json(
        { error: "Mã link Admin không hợp lệ (chỉ gồm a-z, 0-9, -, _, dài 2-40 ký tự)" },
        { status: 400 }
      );
    }
    const slugTaken = await prisma.adminProfile.findUnique({
      where: { refSlug: cleanRefSlug },
      select: { userId: true },
    });
    if (slugTaken) {
      return NextResponse.json(
        { error: `Mã link "${cleanRefSlug}" đã tồn tại` },
        { status: 409 }
      );
    }
  }

  const sanitizedCustomPerms: AdminPermission[] | null =
    d.role !== "ADMIN" && d.customPermissions && d.customPermissions.length > 0
      ? Array.from(
          new Set(
            d.customPermissions.filter((p) =>
              ASSIGNABLE_STAFF_PERMISSIONS.includes(p)
            )
          )
        )
      : null;

  const tempPassword = generateTempPassword();
  const passwordHash = await hashPassword(tempPassword);

  const created = await prisma.user.create({
    data: {
      phone,
      zaloPhone: phone,
      email: d.email ? d.email.toLowerCase() : null,
      passwordHash,
      fullName: d.fullName,
      shopName: "LyePet WholeSale Nội bộ",
      address: "Kho Tổng LyePet WholeSale",
      role: d.role,
      isSuperAdmin: false,
      ownerAdminId: d.role === "ADMIN" ? null : admin.id,
      customPermissionsJson: sanitizedCustomPerms
        ? JSON.stringify(sanitizedCustomPerms)
        : "",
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
      ownerAdminId: true,
      customPermissionsJson: true,
      status: true,
      mustChangePassword: true,
      createdAt: true,
    },
  });

  // If creating a new ADMIN branch, initialize their AdminProfile immediately
  let createdProfile: {
    refSlug: string;
    tagName: string;
    tagColor: string;
  } | null = null;
  if (d.role === "ADMIN") {
    const profile = cleanRefSlug
      ? await prisma.adminProfile.create({
          data: {
            userId: created.id,
            refSlug: cleanRefSlug,
            tagName: d.tagName.trim() || d.fullName.trim().slice(0, 40),
            tagColor: d.tagColor || "teal",
            zaloName: d.fullName.trim().slice(0, 100),
            zaloPhone: phone,
            supportHotline: phone,
          },
        })
      : await ensureAdminProfile({
          id: created.id,
          fullName: created.fullName,
          phone: created.phone,
        });

    if (!cleanRefSlug && (d.tagName.trim() || d.tagColor)) {
      const updatedProf = await prisma.adminProfile.update({
        where: { userId: created.id },
        data: {
          tagName: d.tagName.trim() || profile.tagName,
          tagColor: d.tagColor || profile.tagColor,
        },
      });
      createdProfile = {
        refSlug: updatedProf.refSlug,
        tagName: updatedProf.tagName,
        tagColor: updatedProf.tagColor,
      };
    } else {
      createdProfile = {
        refSlug: profile.refSlug,
        tagName: profile.tagName,
        tagColor: profile.tagColor,
      };
    }
  }

  const { ipAddress, userAgent } = getClientMeta(request);
  await recordAuditLog({
    actorUserId: admin.id,
    targetUserId: created.id,
    action: "ADMIN_CREATED_ACCOUNT",
    ipAddress,
    userAgent,
    metadata: {
      staffRole: created.role,
      ownerAdminId: created.ownerAdminId,
      customPermissions: sanitizedCustomPerms,
      refSlug: createdProfile?.refSlug,
      phone,
    },
  });

  return NextResponse.json(
    {
      staff: {
        ...created,
        customPermissions: sanitizedCustomPerms,
        adminProfile: createdProfile,
      },
      tempPassword,
    },
    { status: 201 }
  );
}

export async function PATCH(request: Request) {
  const auth = await requireAdminPermission("security:manage");
  if (auth.response) return auth.response;
  const admin = auth.user;

  if (admin.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { ipAddress, userAgent } = getClientMeta(request);
  const body = await request.json().catch(() => null);
  const parsed = patchStaffSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ" }, { status: 400 });
  }

  const target = await prisma.user.findUnique({
    where: { id: parsed.data.id },
    select: {
      id: true,
      role: true,
      isSuperAdmin: true,
      ownerAdminId: true,
      fullName: true,
      phone: true,
    },
  });
  if (!target || target.role === "CUSTOMER") {
    return NextResponse.json(
      { error: "Không tìm thấy tài khoản nhân sự hợp lệ" },
      { status: 404 }
    );
  }

  // Strict ownership check: Admin A can NEVER modify/suspend Admin B's staff or another Admin
  if (!canManageStaff(admin, target)) {
    return NextResponse.json(
      { error: "Bạn không có quyền quản lý tài khoản nhân sự này" },
      { status: 403 }
    );
  }

  if (target.isSuperAdmin && parsed.data.action === "SUSPEND") {
    return NextResponse.json(
      { error: "Không thể khóa tài khoản Super Admin" },
      { status: 400 }
    );
  }

  if (parsed.data.role === "ADMIN" && !admin.isSuperAdmin) {
    return NextResponse.json(
      { error: "Chỉ Super Admin mới được nâng quyền lên Admin nhánh" },
      { status: 403 }
    );
  }

  if (parsed.data.action === "SUSPEND") {
    await prisma.user.update({
      where: { id: parsed.data.id },
      data: { status: "SUSPENDED", isActive: false },
    });
    await revokeAllUserSessions(parsed.data.id);

    // If suspending a branch ADMIN, also revoke all active sessions of their subordinate staff immediately
    let revokedStaffSessions = 0;
    if (target.role === "ADMIN") {
      invalidateAdminProfileCache();
      const subordinateStaff = await prisma.user.findMany({
        where: {
          ownerAdminId: target.id,
          role: { in: ["SALES_STAFF", "ACCOUNTANT", "WAREHOUSE_STAFF"] },
        },
        select: { id: true },
      });
      if (subordinateStaff.length > 0) {
        const res = await prisma.userSession.updateMany({
          where: {
            userId: { in: subordinateStaff.map((s) => s.id) },
            revokedAt: null,
          },
          data: { revokedAt: new Date() },
        });
        revokedStaffSessions = res.count;
      }
    }

    await recordAuditLog({
      actorUserId: admin.id,
      targetUserId: target.id,
      action: "ADMIN_SUSPENDED_ACCOUNT",
      ipAddress,
      userAgent,
      metadata: {
        targetRole: target.role,
        phone: target.phone,
        revokedStaffSessions,
      },
    });
    return NextResponse.json({
      ok: true,
      status: "SUSPENDED",
      revokedStaffSessions,
    });
  }

  if (parsed.data.action === "ACTIVATE") {
    await prisma.user.update({
      where: { id: parsed.data.id },
      data: {
        status: "ACTIVE",
        isActive: true,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });
    if (target.role === "ADMIN") {
      invalidateAdminProfileCache();
    }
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

  if (parsed.data.action === "RESET_PASSWORD") {
    const tempPassword = generateTempPassword();
    const passwordHash = await hashPassword(tempPassword);
    await prisma.user.update({
      where: { id: parsed.data.id },
      data: {
        passwordHash,
        mustChangePassword: true,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });
    const revokedSessions = await revokeAllUserSessions(parsed.data.id);
    await recordAuditLog({
      actorUserId: admin.id,
      targetUserId: target.id,
      action: "ADMIN_RESET_PASSWORD",
      ipAddress,
      userAgent,
      metadata: { targetRole: target.role, phone: target.phone, revokedSessions },
    });
    return NextResponse.json({
      ok: true,
      tempPassword,
      fullName: target.fullName,
      phone: target.phone,
      revokedSessions,
    });
  }

  if (parsed.data.action === "UPDATE_PERMISSIONS") {
    if (target.role === "ADMIN") {
      return NextResponse.json(
        { error: "Tài khoản Admin nhánh luôn có toàn quyền nhánh" },
        { status: 400 }
      );
    }
    const nextPerms =
      parsed.data.customPermissions && parsed.data.customPermissions.length > 0
        ? Array.from(
            new Set(
              parsed.data.customPermissions.filter((p) =>
                ASSIGNABLE_STAFF_PERMISSIONS.includes(p)
              )
            )
          )
        : null;
    await prisma.user.update({
      where: { id: parsed.data.id },
      data: {
        customPermissionsJson: nextPerms ? JSON.stringify(nextPerms) : "",
      },
    });
    await recordAuditLog({
      actorUserId: admin.id,
      targetUserId: target.id,
      action: "ADMIN_UPDATED_ACCOUNT",
      ipAddress,
      userAgent,
      metadata: { customPermissions: nextPerms },
    });
    return NextResponse.json({ ok: true, customPermissions: nextPerms });
  }

  if (parsed.data.role) {
    const updated = await prisma.user.update({
      where: { id: parsed.data.id },
      data: {
        role: parsed.data.role,
        ...(parsed.data.customPermissions !== undefined
          ? {
              customPermissionsJson:
                parsed.data.customPermissions &&
                parsed.data.customPermissions.length > 0
                  ? JSON.stringify(parsed.data.customPermissions)
                  : "",
            }
          : {}),
      },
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
