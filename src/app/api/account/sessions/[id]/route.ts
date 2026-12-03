import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { getClientMeta } from "@/lib/security";
import { recordAuditLog } from "@/lib/audit";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const session = await prisma.userSession.findFirst({
    where: { id, userId: user.id, revokedAt: null },
    select: { id: true },
  });

  if (!session) {
    return NextResponse.json({ error: "Không tìm thấy phiên đăng nhập" }, { status: 404 });
  }

  await prisma.userSession.update({
    where: { id: session.id },
    data: { revokedAt: new Date() },
  });

  const { ipAddress, userAgent } = getClientMeta(request);
  await recordAuditLog({
    actorUserId: user.id,
    targetUserId: user.id,
    action: "SESSION_REVOKED",
    ipAddress,
    userAgent,
    metadata: { revokedSessionId: session.id },
  });

  return NextResponse.json({ ok: true });
}
