import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createSession } from "@/lib/auth";
import {
  ACCOUNT_LOCK_MINUTES,
  DUMMY_PASSWORD_HASH,
  MAX_FAILED_LOGIN_ATTEMPTS,
  getClientMeta,
  normalizeContactPhone,
  normalizePhone,
  verifyPassword,
} from "@/lib/security";
import { checkRateLimitPersistent } from "@/lib/rate-limit";
import { recordAuditLog } from "@/lib/audit";

const loginSchema = z
  .object({
    identifier: z.string().trim().min(3).max(120).optional(),
    phone: z.string().trim().min(3).max(120).optional(),
    email: z.string().trim().min(3).max(120).optional(),
    password: z.string().min(1).max(128),
  })
  .refine((d) => Boolean(d.identifier || d.phone || d.email), {
    message: "Vui lòng nhập số điện thoại hoặc email",
  });

const GENERIC_ERROR = "Số điện thoại/Email hoặc mật khẩu không đúng";

export async function POST(request: Request) {
  const clientMeta = getClientMeta(request);
  const { ipAddress, userAgent, deviceLabel } = clientMeta;

  try {
    // 1. Per-IP rate limit: 10 attempts per 15 minutes
    const rl = await checkRateLimitPersistent(`login:${ipAddress}`, 10, 15 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        {
          error: `Bạn thao tác quá nhiều lần. Vui lòng thử lại sau ${Math.ceil(
            rl.retryAfterSeconds / 60
          )} phút.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(rl.retryAfterSeconds) },
        }
      );
    }

    const body = await request.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Vui lòng nhập đầy đủ thông tin đăng nhập" },
        { status: 400 }
      );
    }

    const rawIdentifier = (
      parsed.data.identifier ||
      parsed.data.phone ||
      parsed.data.email ||
      ""
    ).trim();

    const isEmail = rawIdentifier.includes("@");
    const phoneCandidates = isEmail
      ? []
      : Array.from(
          new Set(
            [
              normalizePhone(rawIdentifier),
              normalizeContactPhone(rawIdentifier, "WHATSAPP"),
              rawIdentifier.replace(/\s+/g, ""),
            ].filter(Boolean)
          )
        );
    const user = isEmail
      ? await prisma.user.findUnique({
          where: { email: rawIdentifier.toLowerCase() },
        })
      : await prisma.user.findFirst({
          where: { phone: { in: phoneCandidates } },
        });

    if (!user) {
      // Constant-time dummy comparison to avoid user enumeration timing leaks
      await verifyPassword(parsed.data.password, DUMMY_PASSWORD_HASH);
      await recordAuditLog({
        action: "LOGIN_FAILED",
        ipAddress,
        userAgent,
        metadata: { identifier: rawIdentifier, reason: "NOT_FOUND" },
      });
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 401 });
    }

    if (!user.isActive || user.status !== "ACTIVE") {
      await verifyPassword(parsed.data.password, DUMMY_PASSWORD_HASH);
      await recordAuditLog({
        targetUserId: user.id,
        action: "LOGIN_FAILED",
        ipAddress,
        userAgent,
        metadata: { reason: "ACCOUNT_SUSPENDED" },
      });
      return NextResponse.json(
        {
          error:
            "Tài khoản đang tạm khóa. Vui lòng liên hệ Admin qua Zalo để được hỗ trợ.",
        },
        { status: 403 }
      );
    }

    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) {
      const minsLeft = Math.max(
        1,
        Math.ceil((user.lockedUntil.getTime() - now.getTime()) / 60000)
      );
      return NextResponse.json(
        {
          error: `Tài khoản tạm khóa do nhập sai mật khẩu nhiều lần. Vui lòng thử lại sau ${minsLeft} phút.`,
        },
        { status: 423 }
      );
    }

    const valid = await verifyPassword(parsed.data.password, user.passwordHash);
    if (!valid) {
      const incremented = await prisma.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: { increment: 1 } },
        select: { failedLoginAttempts: true },
      });
      const nextAttempts = incremented.failedLoginAttempts;
      const shouldLock = nextAttempts >= MAX_FAILED_LOGIN_ATTEMPTS;
      const lockedUntil = shouldLock
        ? new Date(Date.now() + ACCOUNT_LOCK_MINUTES * 60 * 1000)
        : null;

      if (shouldLock) {
        await prisma.user.update({
          where: { id: user.id },
          data: { failedLoginAttempts: 0, lockedUntil },
        });
      }

      await recordAuditLog({
        targetUserId: user.id,
        action: shouldLock ? "LOGIN_LOCKED" : "LOGIN_FAILED",
        ipAddress,
        userAgent,
        metadata: { attempts: nextAttempts, lockedUntil },
      });

      if (shouldLock) {
        return NextResponse.json(
          {
            error: `Bạn đã nhập sai quá ${MAX_FAILED_LOGIN_ATTEMPTS} lần. Tài khoản bị tạm khóa ${ACCOUNT_LOCK_MINUTES} phút.`,
          },
          { status: 423 }
        );
      }

      return NextResponse.json({ error: GENERIC_ERROR }, { status: 401 });
    }

    // Success: reset failed attempts & record lastLoginAt
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: now,
      },
    });

    await createSession({
      userId: user.id,
      ipAddress,
      userAgent,
      deviceLabel,
    });

    await recordAuditLog({
      actorUserId: user.id,
      targetUserId: user.id,
      action: "LOGIN_SUCCESS",
      ipAddress,
      userAgent,
      metadata: { deviceLabel, mustChangePassword: user.mustChangePassword },
    });

    // Record authoritative LOGIN behavioral event (non-blocking)
    prisma.analyticsEvent
      .create({
        data: {
          visitorId: `user:${user.id}`,
          userId: user.id,
          visitorType:
            user.role === "DROPSHIP"
              ? "DROPSHIP"
              : user.role === "CUSTOMER"
                ? "CUSTOMER"
                : "STAFF",
          eventType: "LOGIN",
          path: "/login",
          targetName: user.shopName || user.fullName || user.phone,
          deviceType: clientMeta.deviceType,
          ipAddress,
          countryCode: clientMeta.countryCode,
          city: clientMeta.city,
          lat: clientMeta.lat,
          lng: clientMeta.lng,
          browser: clientMeta.browser,
          os: clientMeta.os,
          metadataJson: JSON.stringify({ role: user.role }),
        },
      })
      .catch(() => {});

    return NextResponse.json({
      mustChangePassword: Boolean(user.mustChangePassword),
      user: {
        id: user.id,
        email: user.email || "",
        fullName: user.fullName,
        shopName: user.shopName,
        phone: user.phone,
        address: user.address,
        role: user.role,
        mustChangePassword: Boolean(user.mustChangePassword),
      },
    });
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json(
      { error: "Lỗi máy chủ khi đăng nhập" },
      { status: 500 }
    );
  }
}
