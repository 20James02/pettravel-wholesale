import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import { getClientMeta } from "@/lib/security";
import {
  canAccessDropshipPartner,
  generateWebhookSecret,
  isSafeExternalHttpsUrl,
} from "@/lib/dropship";

export const dynamic = "force-dynamic";

const updatePartnerSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  contactName: z.string().trim().max(100).optional(),
  zaloPhone: z.string().trim().min(8).max(30).optional(),
  phone: z.string().trim().max(30).optional(),
  email: z.string().trim().max(120).optional(),
  address: z.string().trim().max(300).optional(),
  channels: z.string().trim().max(200).optional(),
  billingNote: z.string().trim().max(400).optional(),
  internalNote: z.string().trim().max(500).optional(),
  status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
  safetyStockBuffer: z.number().int().min(0).max(500).optional(),
  packingFeePerItem: z.number().int().min(0).max(500_000).optional(),
  creditLimit: z.number().int().min(0).max(2_000_000_000).optional(),
  rateLimitPerMin: z.number().int().min(10).max(2000).optional(),
  webhookUrl: z.string().trim().max(1000).optional(),
  webhookEnabled: z.boolean().optional(),
  rotateWebhookSecret: z.boolean().optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminPermission("customers:manage");
  if (auth.response) return auth.response;

  const { id } = await context.params;
  const partner = await prisma.dropshipPartner.findUnique({
    where: { id },
    include: {
      apiKeys: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          name: true,
          keyPrefix: true,
          scopes: true,
          ipWhitelist: true,
          lastUsedAt: true,
          lastUsedIp: true,
          expiresAt: true,
          revokedAt: true,
          createdAt: true,
        },
      },
      debtLedger: {
        orderBy: { createdAt: "desc" },
        take: 100,
      },
      orders: {
        orderBy: { createdAt: "desc" },
        take: 50,
        select: {
          id: true,
          orderCode: true,
          externalOrderCode: true,
          status: true,
          shippingName: true,
          shippingPhone: true,
          carrierName: true,
          trackingCode: true,
          shippingLabelUrl: true,
          shippingLabelFileName: true,
          shippingLabelStorageKey: true,
          totalAmount: true,
          createdAt: true,
        },
      },
    },
  });

  if (!partner) {
    return NextResponse.json({ error: "Không tìm thấy đối tác" }, { status: 404 });
  }
  if (!canAccessDropshipPartner(auth.user, partner)) {
    return NextResponse.json(
      { error: "Bạn không có quyền truy cập đối tác thuộc nhánh Admin khác" },
      { status: 403 }
    );
  }

  return NextResponse.json({ partner });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdminPermission("customers:manage");
    if (auth.response) return auth.response;

    const { id } = await context.params;
    const existing = await prisma.dropshipPartner.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Không tìm thấy đối tác" }, { status: 404 });
    }
    if (!canAccessDropshipPartner(auth.user, existing)) {
      return NextResponse.json(
        { error: "Bạn không có quyền chỉnh sửa đối tác thuộc nhánh Admin khác" },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = updatePartnerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu cập nhật không hợp lệ" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    if (d.webhookUrl && !isSafeExternalHttpsUrl(d.webhookUrl)) {
      return NextResponse.json(
        { error: "Webhook URL phải là địa chỉ HTTPS công khai hợp lệ" },
        { status: 400 }
      );
    }

    const updated = await prisma.dropshipPartner.update({
      where: { id },
      data: {
        ...(d.name !== undefined ? { name: d.name } : {}),
        ...(d.contactName !== undefined ? { contactName: d.contactName } : {}),
        ...(d.zaloPhone !== undefined ? { zaloPhone: d.zaloPhone } : {}),
        ...(d.phone !== undefined ? { phone: d.phone } : {}),
        ...(d.email !== undefined ? { email: d.email } : {}),
        ...(d.address !== undefined ? { address: d.address } : {}),
        ...(d.channels !== undefined ? { channels: d.channels } : {}),
        ...(d.billingNote !== undefined ? { billingNote: d.billingNote } : {}),
        ...(d.internalNote !== undefined ? { internalNote: d.internalNote } : {}),
        ...(d.status !== undefined ? { status: d.status } : {}),
        ...(d.safetyStockBuffer !== undefined
          ? { safetyStockBuffer: d.safetyStockBuffer }
          : {}),
        ...(d.packingFeePerItem !== undefined
          ? { packingFeePerItem: d.packingFeePerItem }
          : {}),
        ...(d.creditLimit !== undefined ? { creditLimit: d.creditLimit } : {}),
        ...(d.rateLimitPerMin !== undefined
          ? { rateLimitPerMin: d.rateLimitPerMin }
          : {}),
        ...(d.webhookUrl !== undefined ? { webhookUrl: d.webhookUrl } : {}),
        ...(d.webhookEnabled !== undefined
          ? { webhookEnabled: d.webhookEnabled }
          : {}),
        ...(d.rotateWebhookSecret
          ? { webhookSecret: generateWebhookSecret() }
          : {}),
      },
    });

    // Sync login account status & revoke active sessions when partner is suspended/activated
    if (d.status !== undefined && existing.loginUserId) {
      const nextActive = d.status === "ACTIVE";
      await prisma.$transaction([
        prisma.user.update({
          where: { id: existing.loginUserId },
          data: { status: d.status, isActive: nextActive },
        }),
        ...(!nextActive
          ? [
              prisma.userSession.updateMany({
                where: { userId: existing.loginUserId, revokedAt: null },
                data: { revokedAt: new Date() },
              }),
            ]
          : []),
      ]);
    }

    const { ipAddress, userAgent } = getClientMeta(request);
    await recordAuditLog({
      actorUserId: auth.user.id,
      action: "ADMIN_UPDATED_DROPSHIP_PARTNER",
      ipAddress,
      userAgent,
      metadata: { partnerId: id, status: updated.status },
    });

    return NextResponse.json({ ok: true, partner: updated });
  } catch (err) {
    console.error("PATCH /api/admin/dropship/partners/[id] error:", err);
    return NextResponse.json(
      { error: "Không thể cập nhật đối tác Dropship" },
      { status: 500 }
    );
  }
}
