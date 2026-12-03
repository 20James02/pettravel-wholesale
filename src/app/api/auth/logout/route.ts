import { NextResponse } from "next/server";
import { destroySession } from "@/lib/auth";
import { getClientMeta } from "@/lib/security";
import { recordAuditLog } from "@/lib/audit";

export async function POST(request: Request) {
  const { ipAddress, userAgent } = getClientMeta(request);
  const { userId, sessionId } = await destroySession();
  if (userId) {
    await recordAuditLog({
      actorUserId: userId,
      targetUserId: userId,
      action: "LOGOUT",
      ipAddress,
      userAgent,
      metadata: { sessionId },
    });
  }
  return NextResponse.json({ ok: true });
}
