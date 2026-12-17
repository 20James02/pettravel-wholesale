import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import {
  hasUserPermission,
  normalizeRole,
  parseCustomPermissions,
} from "@/lib/rbac";
import { ensureAdminProfile } from "@/lib/admin-scope";
import { AdminSecurityClient } from "@/components/admin/AdminSecurityClient";

export const dynamic = "force-dynamic";

export default async function AdminSecurityPage() {
  const user = await getSessionUser();
  if (!user || !hasUserPermission(user, "security:manage")) {
    redirect("/admin");
  }

  const [auditLogs, sessions, myStaff, rawAdmins] = await Promise.all([
    prisma.auditLog.findMany({
      where: user.isSuperAdmin
        ? undefined
        : {
            AND: [
              {
                OR: [
                  { actorUserId: user.id },
                  { targetUserId: user.id },
                  { actorUser: { ownerAdminId: user.id } },
                  { targetUser: { ownerAdminId: user.id } },
                ],
              },
              {
                OR: [
                  { actorUserId: null },
                  { actorUser: { isSuperAdmin: false } },
                ],
              },
              {
                OR: [
                  { targetUserId: null },
                  { targetUser: { isSuperAdmin: false } },
                ],
              },
            ],
          },
      include: {
        actorUser: { select: { fullName: true, phone: true } },
        targetUser: { select: { fullName: true, phone: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    prisma.userSession.findMany({
      where: {
        revokedAt: null,
        expiresAt: { gt: new Date() },
        ...(user.isSuperAdmin
          ? {}
          : {
              user: {
                isSuperAdmin: false,
                OR: [{ id: user.id }, { ownerAdminId: user.id }],
              },
            }),
      },
      include: {
        user: { select: { fullName: true, phone: true, role: true } },
      },
      orderBy: { lastActiveAt: "desc" },
      take: 80,
    }),
    // Super Admin sees ALL staff across all branches; Branch Admin only sees staff they created
    prisma.user.findMany({
      where: user.isSuperAdmin
        ? {
            isSuperAdmin: false,
            role: { in: ["SALES_STAFF", "ACCOUNTANT", "WAREHOUSE_STAFF"] },
          }
        : {
            ownerAdminId: user.id,
            isSuperAdmin: false,
            role: { in: ["SALES_STAFF", "ACCOUNTANT", "WAREHOUSE_STAFF"] },
          },
      include: {
        ownerAdmin: {
          select: {
            fullName: true,
            adminProfile: { select: { tagName: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    // Super Admin sees all branch Admins (excluding self so Super Admin remains stealth)
    user.isSuperAdmin
      ? prisma.user.findMany({
          where: { role: "ADMIN", isSuperAdmin: false },
          include: { adminProfile: true },
          orderBy: { createdAt: "asc" },
        })
      : Promise.resolve([]),
  ]);

  let adminBranches: Array<{
    id: string;
    fullName: string;
    phone: string;
    email: string;
    isSuperAdmin: boolean;
    status: string;
    lastLoginAt: string | null;
    refSlug: string;
    tagName: string;
    tagColor: string;
    isLinkActive: boolean;
    customerCount: number;
    staffCount: number;
  }> = [];

  if (user.isSuperAdmin && rawAdmins.length > 0) {
    const [custCounts, staffCounts] = await Promise.all([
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
    const custMap = new Map(custCounts.map((c) => [c.ownerAdminId, c._count.id]));
    const staffMap = new Map(staffCounts.map((s) => [s.ownerAdminId, s._count.id]));

    adminBranches = await Promise.all(
      rawAdmins.map(async (a) => {
        const prof =
          a.adminProfile ||
          (await ensureAdminProfile({
            id: a.id,
            fullName: a.fullName,
            phone: a.phone,
          }));
        return {
          id: a.id,
          fullName: a.fullName,
          phone: a.phone,
          email: a.email || "",
          isSuperAdmin: Boolean(a.isSuperAdmin),
          status: a.status,
          lastLoginAt: a.lastLoginAt?.toISOString() || null,
          refSlug: prof.refSlug,
          tagName: prof.tagName,
          tagColor: prof.tagColor,
          isLinkActive: prof.isLinkActive,
          customerCount: custMap.get(a.id) || 0,
          staffCount: staffMap.get(a.id) || 0,
        };
      })
    );
  }

  return (
    <AdminSecurityClient
      currentUserId={user.id}
      isSuperAdmin={user.isSuperAdmin}
      initialAdminBranches={adminBranches}
      initialAuditLogs={auditLogs.map((l) => ({
        id: l.id,
        action: l.action,
        ipAddress: l.ipAddress,
        metadataJson: l.metadataJson,
        createdAt: l.createdAt.toISOString(),
        actorName: l.actorUser
          ? `${l.actorUser.fullName} (${l.actorUser.phone})`
          : "",
        targetName: l.targetUser
          ? `${l.targetUser.fullName} (${l.targetUser.phone})`
          : "",
      }))}
      initialSessions={sessions.map((s) => ({
        id: s.id,
        deviceLabel: s.deviceLabel,
        ipAddress: s.ipAddress,
        lastActiveAt: s.lastActiveAt.toISOString(),
        userName: s.user.fullName,
        userPhone: s.user.phone,
        userRole: s.user.role,
        isCurrent: s.id === user.sessionId,
      }))}
      initialStaff={myStaff.map((st) => ({
        id: st.id,
        fullName: st.fullName,
        phone: st.phone,
        email: st.email || "",
        role: normalizeRole(st.role),
        ownerBranchTag:
          st.ownerAdmin?.adminProfile?.tagName || st.ownerAdmin?.fullName || "",
        customPermissions: parseCustomPermissions(st.customPermissionsJson),
        status: st.status,
        mustChangePassword: st.mustChangePassword,
        lastLoginAt: st.lastLoginAt?.toISOString() || null,
      }))}
    />
  );
}
