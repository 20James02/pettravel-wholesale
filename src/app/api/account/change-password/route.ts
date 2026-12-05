import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  createSession,
  requireActiveUser,
  revokeAllUserSessions,
} from "@/lib/auth";
import {
  getClientMeta,
  hashPassword,
  strongPasswordSchema,
  verifyPassword,
} from "@/lib/security";
import { checkRateLimitPersistent } from "@/lib/rate-limit";
import { recordAuditLog } from "@/lib/audit";

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Vui lòng nhập mật khẩu hiện tại"),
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
    const auth = await requireActiveUser();
    if (auth.response) return auth.response;
    const sessionUser = auth.user;

    const rl = await checkRateLimitPersistent(
      `change-pw:${sessionUser.id}`,
      5,
      15 * 60 * 1000
    );
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Bạn thao tác quá nhiều lần, vui lòng thử lại sau 15 phút" },
        { status: 429 }
      );
    }

    const body = await request.json();
    const parsed = changePasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Mật khẩu mới chưa đạt yêu cầu bảo mật",
        },
        { status: 400 }
      );
    }

    const dbUser = await prisma.user.findUnique({
      where: { id: sessionUser.id },
      select: { id: true, passwordHash: true },
    });
    if (!dbUser) {
      return NextResponse.json({ error: "Không tìm thấy tài khoản" }, { status: 404 });
    }

    const validCurrent = await verifyPassword(
      parsed.data.currentPassword,
      dbUser.passwordHash
    );
    if (!validCurrent) {
      return NextResponse.json(
        { error: "Mật khẩu hiện tại không đúng" },
        { status: 400 }
      );
    }

    const isSame = await verifyPassword(
      parsed.data.newPassword,
      dbUser.passwordHash
    );
    if (isSame) {
      return NextResponse.json(
        { error: "Mật khẩu mới không được trùng mật khẩu hiện tại" },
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

    // Rotate session token: revoke ALL sessions (including current) and issue a fresh token
    const revokedSessions = await revokeAllUserSessions(dbUser.id);
    await createSession({
      userId: dbUser.id,
      ipAddress,
      userAgent,
      deviceLabel,
    });

    const revokedOtherSessions = Math.max(0, revokedSessions - 1);

    await recordAuditLog({
      actorUserId: dbUser.id,
      targetUserId: dbUser.id,
      action: "PASSWORD_CHANGED",
      ipAddress,
      userAgent,
      metadata: { revokedOtherSessions, sessionRotated: true },
    });

    return NextResponse.json({
      ok: true,
      revokedOtherSessions,
      message: "Đổi mật khẩu thành công. Các thiết bị khác đã được đăng xuất.",
    });
  } catch (err) {
    console.error("POST /api/account/change-password error:", err);
    return NextResponse.json(
      { error: "Không thể đổi mật khẩu" },
      { status: 500 }
    );
  }
}
