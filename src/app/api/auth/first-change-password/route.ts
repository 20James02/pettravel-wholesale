import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createSession, getSessionUser, revokeAllUserSessions } from "@/lib/auth";
import {
  getClientMeta,
  hashPassword,
  strongPasswordSchema,
  verifyPassword,
} from "@/lib/security";
import { checkRateLimitPersistent } from "@/lib/rate-limit";
import { recordAuditLog } from "@/lib/audit";

const firstChangeSchema = z
  .object({
    newPassword: strongPasswordSchema,
    confirmPassword: z.string().min(1),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: "Mật khẩu xác nhận không khớp",
    path: ["confirmPassword"],
  });

export async function POST(request: Request) {
  const { ipAddress, userAgent, deviceLabel } = getClientMeta(request);

  try {
    const sessionUser = await getSessionUser();
    if (!sessionUser) {
      return NextResponse.json(
        { error: "Phiên đăng nhập không hợp lệ, vui lòng đăng nhập lại" },
        { status: 401 }
      );
    }

    const rl = await checkRateLimitPersistent(
      `first-pw:${sessionUser.id}:${ipAddress}`,
      5,
      15 * 60 * 1000
    );
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút" },
        { status: 429 }
      );
    }

    const body = await request.json();
    const parsed = firstChangeSchema.safeParse(body);
    if (!parsed.success) {
      const firstErr =
        parsed.error.issues[0]?.message || "Mật khẩu mới chưa đạt yêu cầu bảo mật";
      return NextResponse.json({ error: firstErr }, { status: 400 });
    }

    const dbUser = await prisma.user.findUnique({
      where: { id: sessionUser.id },
      select: { id: true, passwordHash: true, mustChangePassword: true },
    });
    if (!dbUser) {
      return NextResponse.json({ error: "Không tìm thấy tài khoản" }, { status: 404 });
    }

    // CRITICAL: Only accounts flagged for mandatory first-login password change may use this endpoint
    if (!dbUser.mustChangePassword) {
      return NextResponse.json(
        { error: "Tài khoản đã đổi mật khẩu lần đầu. Vui lòng dùng mục Đổi mật khẩu trong Tài khoản." },
        { status: 403 }
      );
    }

    const isSameAsTemp = await verifyPassword(
      parsed.data.newPassword,
      dbUser.passwordHash
    );
    if (isSameAsTemp) {
      return NextResponse.json(
        { error: "Mật khẩu mới phải khác mật khẩu tạm do Admin cấp" },
        { status: 400 }
      );
    }

    const newHash = await hashPassword(parsed.data.newPassword);
    await prisma.user.update({
      where: { id: dbUser.id },
      data: {
        passwordHash: newHash,
        mustChangePassword: false,
        passwordChangedAt: new Date(),
      },
    });

    // Rotate session token: revoke ALL existing sessions (including current) and issue a fresh token
    const revokedCount = await revokeAllUserSessions(dbUser.id);
    await createSession({
      userId: dbUser.id,
      ipAddress,
      userAgent,
      deviceLabel,
    });

    await recordAuditLog({
      actorUserId: dbUser.id,
      targetUserId: dbUser.id,
      action: "FIRST_PASSWORD_CHANGED",
      ipAddress,
      userAgent,
      metadata: { revokedSessions: revokedCount, sessionRotated: true },
    });

    return NextResponse.json({
      ok: true,
      message: "Đổi mật khẩu thành công! Đang chuyển về trang chính...",
    });
  } catch (err) {
    console.error("POST /api/auth/first-change-password error:", err);
    return NextResponse.json(
      { error: "Không thể đổi mật khẩu lúc này" },
      { status: 500 }
    );
  }
}
