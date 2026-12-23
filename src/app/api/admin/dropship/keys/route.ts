import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import { getClientMeta } from "@/lib/security";
import {
  ALL_DROPSHIP_SCOPES,
  canAccessDropshipPartner,
  generateDropshipApiKey,
} from "@/lib/dropship";

export const dynamic = "force-dynamic";

const createKeySchema = z.object({
  partnerId: z.string().min(1),
  name: z.string().trim().min(2, "Nhập tên gợi nhớ cho API Key").max(80),
  scopes: z.array(z.string()).min(1).max(10),
  ipWhitelist: z.string().trim().max(400).optional().default(""),
  expiresInDays: z.number().int().min(0).max(3650).optional().default(0),
});

export async function POST(request: Request) {
  try {
    const auth = await requireAdminPermission("customers:manage");
    if (auth.response) return auth.response;

    const body = await request.json().catch(() => null);
    const parsed = createKeySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Thông tin tạo API Key chưa hợp lệ" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const partner = await prisma.dropshipPartner.findUnique({
      where: { id: d.partnerId },
    });
    if (!partner) {
      return NextResponse.json({ error: "Không tìm thấy đối tác" }, { status: 404 });
    }
    if (!canAccessDropshipPartner(auth.user, partner)) {
      return NextResponse.json(
        { error: "Bạn không có quyền cấp API Key cho đối tác thuộc nhánh Admin khác" },
        { status: 403 }
      );
    }

    const allowedSet = new Set<string>(ALL_DROPSHIP_SCOPES);
    const validScopes = Array.from(
      new Set(d.scopes.filter((s) => allowedSet.has(s)))
    );
    if (validScopes.length === 0) {
      return NextResponse.json(
        { error: "Vui lòng chọn ít nhất 1 quyền (scope) hợp lệ" },
        { status: 400 }
      );
    }

    const { rawKey, keyPrefix, keyHash } = generateDropshipApiKey();
    const expiresAt =
      d.expiresInDays > 0
        ? new Date(Date.now() + d.expiresInDays * 24 * 60 * 60 * 1000)
        : null;

    const created = await prisma.dropshipApiKey.create({
      data: {
        partnerId: partner.id,
        name: d.name,
        keyPrefix,
        keyHash,
        scopes: validScopes.join(","),
        ipWhitelist: d.ipWhitelist,
        expiresAt,
        createdById: auth.user.id,
      },
      select: {
        id: true,
        partnerId: true,
        name: true,
        keyPrefix: true,
        scopes: true,
        ipWhitelist: true,
        expiresAt: true,
        createdAt: true,
      },
    });

    const { ipAddress, userAgent } = getClientMeta(request);
    await recordAuditLog({
      actorUserId: auth.user.id,
      action: "ADMIN_CREATED_DROPSHIP_API_KEY",
      ipAddress,
      userAgent,
      metadata: {
        partnerId: partner.id,
        partnerCode: partner.code,
        keyId: created.id,
        keyPrefix,
        scopes: validScopes,
      },
    });

    // Return rawKey ONCE — never stored in plaintext
    return NextResponse.json(
      { ok: true, apiKey: created, rawKey },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/admin/dropship/keys error:", err);
    return NextResponse.json(
      { error: "Không thể tạo API Key mới" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireAdminPermission("customers:manage");
    if (auth.response) return auth.response;

    const keyId = new URL(request.url).searchParams.get("id") || "";
    if (!keyId) {
      return NextResponse.json({ error: "Thiếu ID API Key" }, { status: 400 });
    }

    const key = await prisma.dropshipApiKey.findUnique({
      where: { id: keyId },
      include: { partner: { select: { ownerAdminId: true, code: true } } },
    });
    if (!key) {
      return NextResponse.json({ error: "Không tìm thấy API Key" }, { status: 404 });
    }
    if (!canAccessDropshipPartner(auth.user, key.partner)) {
      return NextResponse.json(
        { error: "Bạn không có quyền thu hồi API Key thuộc nhánh Admin khác" },
        { status: 403 }
      );
    }

    await prisma.dropshipApiKey.update({
      where: { id: keyId },
      data: { revokedAt: new Date() },
    });

    const { ipAddress, userAgent } = getClientMeta(request);
    await recordAuditLog({
      actorUserId: auth.user.id,
      action: "ADMIN_REVOKED_DROPSHIP_API_KEY",
      ipAddress,
      userAgent,
      metadata: {
        keyId,
        keyPrefix: key.keyPrefix,
        partnerCode: key.partner.code,
      },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/admin/dropship/keys error:", err);
    return NextResponse.json(
      { error: "Không thể thu hồi API Key" },
      { status: 500 }
    );
  }
}
