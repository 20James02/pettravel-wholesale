import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { getClientMeta } from "@/lib/security";
import { recordAuditLog } from "@/lib/audit";

export async function GET() {
  const auth = await requireAdminPermission("security:manage");
  if (auth.response) return auth.response;

  const sessions = await prisma.userSession.findMany({
    where: { revokedAt: null, expiresAt: { gt: new Date() } },
    select: {
      id: true,
      userId: true,
      ipAddress: true,
      userAgent: true,
      deviceLabel: true,
      createdAt: true,
      lastActiveAt: true,
      expiresAt: true,
      user: { select: { fullName: true, shopName: true, phone: true, role: true } },
    },
    orderBy: { lastActiveAt: "desc" },
    take: 100,
  });

  return NextResponse.json({ sessions });
}

export async function DELETE(request: Request) {
  const auth = await requireAdminPermission("security:manage");
  if (auth.response) return auth.response;
  const admin = auth.user;

  const { sessionId } = await request.json().catch(() => ({ sessionId: "" }));
  if (!sessionId) {
    return NextResponse.json({ error: "Thiếu sessionId" }, { status: 400 });
  }

  const target = await prisma.userSession.findUnique({
    where: { id: sessionId },
    select: { id: true, userId: true },
  });
  if (!target) {
    return NextResponse.json({ error: "Không tìm thấy phiên" }, { status: 404 });
  }

  await prisma.userSession.update({
    where: { id: target.id },
    data: { revokedAt: new Date() },
  });

  const { ipAddress, userAgent } = getClientMeta(request);
  await recordAuditLog({
    actorUserId: admin.id,
    targetUserId: target.userId,
    action: "SESSION_REVOKED",
    ipAddress,
    userAgent,
    metadata: { revokedByAdmin: true, sessionId: target.id },
  });

  return NextResponse.json({ ok: true });
}
