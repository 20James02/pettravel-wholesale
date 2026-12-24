import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateSessionToken, hashToken } from "@/lib/security";
import {
  hasUserPermission,
  normalizeRole,
  parseCustomPermissions,
  type AdminPermission,
  type UserRole,
} from "@/lib/rbac";

export const SESSION_COOKIE = "ptw_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const SLIDING_RENEW_THRESHOLD_MS = 1000 * 60 * 60 * 24 * 3; // Renew when < 3 days left
let lastSessionPruneAt = 0;
let superAdminBootstrapped = false;

export interface SessionUser {
  id: string;
  sessionId: string;
  email: string;
  fullName: string;
  shopName: string;
  phone: string;
  zaloPhone: string;
  shippingName: string;
  shippingPhone: string;
  address: string;
  avatarUrl: string;
  defaultShippingMethod: string;
  busCargoNote: string;
  businessType: string;
  businessName: string;
  taxCode: string;
  taxAddress: string;
  invoiceEmail: string;
  role: UserRole;
  isSuperAdmin: boolean;
  ownerAdminId: string | null;
  customPermissions: AdminPermission[] | null;
  status: "ACTIVE" | "SUSPENDED";
  mustChangePassword: boolean;
  allowBelowMinOrder: boolean;
}

/**
 * Can this user view wholesale prices and place orders?
 * Requires ACTIVE status AND must have already changed their temporary password.
 */
export function canAccessWholesale(user: SessionUser | null): boolean {
  if (!user) return false;
  if (user.status !== "ACTIVE") return false;
  if (user.mustChangePassword) return false;
  if (user.role === "DROPSHIP") return false;
  return true;
}

export async function createSession(params: {
  userId: string;
  ipAddress?: string;
  userAgent?: string;
  deviceLabel?: string;
}): Promise<{ sessionId: string }> {
  const { rawToken, tokenHash } = generateSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  const session = await prisma.userSession.create({
    data: {
      userId: params.userId,
      tokenHash,
      ipAddress: params.ipAddress || "",
      userAgent: (params.userAgent || "").slice(0, 300),
      deviceLabel: params.deviceLabel || "Trình duyệt",
      expiresAt,
    },
    select: { id: true },
  });

  // Opportunistically prune expired or >7-day revoked sessions (non-blocking)
  const now = new Date();
  const staleRevokedCutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  prisma.userSession
    .deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: now } },
          { revokedAt: { lt: staleRevokedCutoff } },
        ],
      },
    })
    .catch(() => {});

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });

  return { sessionId: session.id };
}

export async function destroySession(): Promise<{
  userId: string | null;
  sessionId: string | null;
}> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE)?.value;
  let userId: string | null = null;
  let sessionId: string | null = null;

  if (rawToken) {
    const tokenHash = hashToken(rawToken);
    const existing = await prisma.userSession.findUnique({
      where: { tokenHash },
      select: { id: true, userId: true },
    });
    if (existing) {
      userId = existing.userId;
      sessionId = existing.id;
      await prisma.userSession.update({
        where: { id: existing.id },
        data: { revokedAt: new Date() },
      });
    }
  }

  cookieStore.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });

  return { userId, sessionId };
}

export async function revokeAllUserSessions(
  userId: string,
  exceptSessionId?: string
): Promise<number> {
  const res = await prisma.userSession.updateMany({
    where: {
      userId,
      revokedAt: null,
      ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
    },
    data: { revokedAt: new Date() },
  });
  return res.count;
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE)?.value;
  if (!rawToken) return null;

  const tokenHash = hashToken(rawToken);
  const now = new Date();

  const session = await prisma.userSession.findUnique({
    where: { tokenHash },
    include: {
      user: {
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
          isSuperAdmin: true,
          ownerAdminId: true,
          ownerAdmin: {
            select: { isActive: true, status: true },
          },
          customPermissionsJson: true,
          status: true,
          isActive: true,
          mustChangePassword: true,
          allowBelowMinOrder: true,
        },
      },
    },
  });

  if (!session || session.revokedAt || session.expiresAt < now) {
    if (session && session.expiresAt < now && now.getTime() - lastSessionPruneAt > 15 * 60_000) {
      lastSessionPruneAt = now.getTime();
      const staleRevokedCutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      prisma.userSession
        .deleteMany({
          where: {
            OR: [
              { expiresAt: { lt: now } },
              { revokedAt: { lt: staleRevokedCutoff } },
            ],
          },
        })
        .catch(() => {});
    }
    return null;
  }

  const user = session.user;
  if (!user || !user.isActive || user.status !== "ACTIVE") {
    return null;
  }
  // If a staff member's owning Admin branch is suspended/inactive, block staff access immediately
  const normRoleCheck = normalizeRole(user.role);
  if (
    normRoleCheck !== "CUSTOMER" &&
    normRoleCheck !== "ADMIN" &&
    user.ownerAdmin &&
    (!user.ownerAdmin.isActive || user.ownerAdmin.status !== "ACTIVE")
  ) {
    return null;
  }

  // Sliding session touch / renewal (best-effort, non-blocking)
  const timeLeft = session.expiresAt.getTime() - now.getTime();
  const lastActiveDelta = now.getTime() - session.lastActiveAt.getTime();
  if (timeLeft < SLIDING_RENEW_THRESHOLD_MS) {
    prisma.userSession
      .update({
        where: { id: session.id },
        data: {
          lastActiveAt: now,
          expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
        },
      })
      .catch(() => {});
  } else if (lastActiveDelta > 1000 * 60 * 5) {
    prisma.userSession
      .update({
        where: { id: session.id },
        data: { lastActiveAt: now },
      })
      .catch(() => {});
  }

  const normRole = normalizeRole(user.role);
  let isSuperAdmin = Boolean(user.isSuperAdmin);

  // One-time bootstrap: if this is an ADMIN and no Super Admin exists yet in DB,
  // promote the earliest active ADMIN so existing installations work immediately.
  if (normRole === "ADMIN" && !isSuperAdmin && !superAdminBootstrapped) {
    superAdminBootstrapped = true;
    const existingSuper = await prisma.user
      .findFirst({
        where: { role: "ADMIN", isSuperAdmin: true, isActive: true },
        select: { id: true },
      })
      .catch(() => null);
    if (!existingSuper) {
      const earliestAdmin = await prisma.user
        .findFirst({
          where: { role: "ADMIN", isActive: true },
          orderBy: { createdAt: "asc" },
          select: { id: true },
        })
        .catch(() => null);
      if (earliestAdmin) {
        await prisma.user
          .update({
            where: { id: earliestAdmin.id },
            data: { isSuperAdmin: true },
          })
          .catch(() => {});
        if (earliestAdmin.id === user.id) {
          isSuperAdmin = true;
        }
      }
    }
  } else if (isSuperAdmin) {
    superAdminBootstrapped = true;
  }

  return {
    id: user.id,
    sessionId: session.id,
    email: user.email || "",
    fullName: user.fullName,
    shopName: user.shopName,
    phone: user.phone,
    zaloPhone: user.zaloPhone,
    shippingName: user.shippingName || "",
    shippingPhone: user.shippingPhone || "",
    address: user.address,
    avatarUrl: user.avatarUrl,
    defaultShippingMethod: user.defaultShippingMethod,
    busCargoNote: user.busCargoNote,
    businessType: user.businessType,
    businessName: user.businessName,
    taxCode: user.taxCode,
    taxAddress: user.taxAddress,
    invoiceEmail: user.invoiceEmail,
    role: normRole,
    isSuperAdmin,
    ownerAdminId: user.ownerAdminId || null,
    customPermissions: parseCustomPermissions(user.customPermissionsJson),
    status: "ACTIVE",
    mustChangePassword: Boolean(user.mustChangePassword),
    allowBelowMinOrder: Boolean(user.allowBelowMinOrder),
  };
}

/**
 * Centralized guard for authenticated customer/staff APIs.
 * Rejects unauthenticated users (401) AND users who have not yet completed
 * their mandatory first-login password change (403).
 */
export async function requireActiveUser(): Promise<
  { user: SessionUser; response?: never } | { user?: never; response: NextResponse }
> {
  const user = await getSessionUser();
  if (!user) {
    return {
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  if (user.mustChangePassword) {
    return {
      response: NextResponse.json(
        { error: "Vui lòng đổi mật khẩu lần đầu trước khi sử dụng tính năng này" },
        { status: 403 }
      ),
    };
  }
  return { user };
}

/**
 * Centralized guard for Admin Portal APIs.
 * Enforces authentication, completed password change, and granular RBAC permission.
 */
export async function requireAdminPermission(
  permission: AdminPermission
): Promise<
  { user: SessionUser; response?: never } | { user?: never; response: NextResponse }
> {
  const user = await getSessionUser();
  if (!user) {
    return {
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  if (user.mustChangePassword) {
    return {
      response: NextResponse.json(
        { error: "Vui lòng đổi mật khẩu lần đầu trước khi truy cập trang quản trị" },
        { status: 403 }
      ),
    };
  }
  if (!hasUserPermission(user, permission)) {
    return {
      response: NextResponse.json(
        { error: "Bạn không có quyền thực hiện thao tác này" },
        { status: 403 }
      ),
    };
  }
  return { user };
}

/**
 * Server Component guard for Admin SSR pages — redirects to /admin if the
 * current staff role lacks the required granular RBAC permission.
 */
export async function requireAdminPagePermission(
  permission: AdminPermission
): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user || user.mustChangePassword) {
    redirect("/login?next=/admin");
  }
  if (!hasUserPermission(user, permission)) {
    redirect("/admin");
  }
  return user;
}

/**
 * Guard for Dropship Partner Portal APIs (/api/dropship/*).
 * Ensures logged-in ACTIVE DROPSHIP account linked to an ACTIVE DropshipPartner.
 */
export async function requireDropshipPartner() {
  const user = await getSessionUser();
  if (!user) {
    return {
      user: null,
      partner: null,
      response: NextResponse.json({ error: "Vui lòng đăng nhập tài khoản Dropship" }, { status: 401 }),
    };
  }
  if (user.mustChangePassword) {
    return {
      user: null,
      partner: null,
      response: NextResponse.json(
        { error: "Vui lòng đổi mật khẩu lần đầu trước khi sử dụng" },
        { status: 403 }
      ),
    };
  }
  if (user.role !== "DROPSHIP") {
    return {
      user: null,
      partner: null,
      response: NextResponse.json(
        { error: "Tài khoản này không phải tài khoản đối tác Dropship" },
        { status: 403 }
      ),
    };
  }
  const partner = await prisma.dropshipPartner.findUnique({
    where: { loginUserId: user.id },
  });
  if (!partner) {
    return {
      user: null,
      partner: null,
      response: NextResponse.json(
        { error: "Tài khoản chưa được liên kết với hồ sơ đối tác Dropship" },
        { status: 403 }
      ),
    };
  }
  if (partner.status !== "ACTIVE") {
    return {
      user: null,
      partner: null,
      response: NextResponse.json(
        { error: "Tài khoản đối tác Dropship đang tạm khóa. Vui lòng liên hệ Admin qua Zalo." },
        { status: 403 }
      ),
    };
  }
  return { user, partner, response: null };
}
