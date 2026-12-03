import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireActiveUser, revokeAllUserSessions } from "@/lib/auth";
import { getClientMeta } from "@/lib/security";
import { recordAuditLog } from "@/lib/audit";

export async function GET() {
  const auth = await requireActiveUser();
  if (auth.response) return auth.response;
  const user = auth.user;

  const now = new Date();
  const sessions = await prisma.userSession.findMany({
    where: {
      userId: user.id,
      revokedAt: null,
      expiresAt: { gt: now },
    },
    select: {
      id: true,
      deviceLabel: true,
      ipAddress: true,
      lastActiveAt: true,
      createdAt: true,
      expiresAt: true,
    },
    orderBy: { lastActiveAt: "desc" },
  });

  return NextResponse.json({
    sessions: sessions.map((s) => ({
      ...s,
      isCurrent: s.id === user.sessionId,
    })),
  });
}

export async function DELETE(request: Request) {
  const auth = await requireActiveUser();
  if (auth.response) return auth.response;
  const user = auth.user;

  const { ipAddress, userAgent } = getClientMeta(request);
  const count = await revokeAllUserSessions(user.id, user.sessionId);

  await recordAuditLog({
    actorUserId: user.id,
    targetUserId: user.id,
    action: "SESSION_REVOKED",
    ipAddress,
    userAgent,
    metadata: { scope: "ALL_OTHER", revokedCount: count },
  });

  return NextResponse.json({ ok: true, revokedCount: count });
}
