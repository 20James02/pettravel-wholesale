import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { hasPermission, normalizeRole } from "@/lib/rbac";
import { AdminSecurityClient } from "@/components/admin/AdminSecurityClient";

export const dynamic = "force-dynamic";

export default async function AdminSecurityPage() {
  const user = await getSessionUser();
  if (!user || !hasPermission(user.role, "security:manage")) {
    redirect("/admin");
  }

  const [auditLogs, sessions, staff] = await Promise.all([
    prisma.auditLog.findMany({
      include: {
        actorUser: { select: { fullName: true, phone: true } },
        targetUser: { select: { fullName: true, phone: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    prisma.userSession.findMany({
      where: { revokedAt: null, expiresAt: { gt: new Date() } },
      include: {
        user: { select: { fullName: true, phone: true, role: true } },
      },
      orderBy: { lastActiveAt: "desc" },
      take: 80,
    }),
    prisma.user.findMany({
      where: {
        role: { in: ["ADMIN", "SALES_STAFF", "ACCOUNTANT", "WAREHOUSE_STAFF"] },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return (
    <AdminSecurityClient
      currentUserId={user.id}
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
      initialStaff={staff.map((st) => ({
        id: st.id,
        fullName: st.fullName,
        phone: st.phone,
        email: st.email || "",
        role: normalizeRole(st.role),
        status: st.status,
        mustChangePassword: st.mustChangePassword,
        lastLoginAt: st.lastLoginAt?.toISOString() || null,
      }))}
    />
  );
}
