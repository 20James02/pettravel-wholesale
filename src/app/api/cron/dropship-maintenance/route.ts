import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { deliverWebhookToPartner } from "@/lib/dropship";
import { deleteReturnVideo } from "@/lib/return-video-storage";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function isAuthorized(req: NextRequest): Promise<boolean> {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = req.headers.get("authorization") || "";
  if (cronSecret && safeEqual(authHeader, `Bearer ${cronSecret}`)) {
    return true;
  }
  const user = await getSessionUser();
  return Boolean(
    user &&
      user.status === "ACTIVE" &&
      !user.mustChangePassword &&
      hasPermission(user.role, "customers:manage")
  );
}

/**
 * Dropship Maintenance Cron:
 * 1. Retries up to 20 FAILED webhook deliveries (attempts < 5, within last 6 hours).
 * 2. Prunes expired DropshipIdempotencyKey rows.
 * 3. Prunes DropshipApiLog and DropshipWebhookDelivery older than 30 days.
 */
export async function GET(req: NextRequest) {
  if (!(await isAuthorized(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
  const sixHoursAgo = new Date(now.getTime() - 6 * 60 * 60 * 1000);
  const twoMinsAgo = new Date(now.getTime() - 2 * 60 * 1000);
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  // 1. Retry recent failed webhooks
  const failedDeliveries = await prisma.dropshipWebhookDelivery.findMany({
    where: {
      status: "FAILED",
      attempts: { lt: 5 },
      createdAt: { gte: sixHoursAgo },
      updatedAt: { lte: twoMinsAgo },
      partner: {
        status: "ACTIVE",
        webhookEnabled: true,
        webhookUrl: { not: "" },
      },
    },
    include: {
      partner: {
        select: { id: true, webhookUrl: true, webhookSecret: true },
      },
    },
    orderBy: { createdAt: "asc" },
    take: 20,
  });

  let retriedCount = 0;
  let retrySucceeded = 0;

  for (const d of failedDeliveries) {
    retriedCount += 1;
    let payloadData: Record<string, unknown> = {};
    try {
      const parsed = JSON.parse(d.payloadJson);
      payloadData = parsed.data || {};
    } catch {
      payloadData = {};
    }
    const res = await deliverWebhookToPartner({
      partnerId: d.partnerId,
      endpointUrl: d.partner.webhookUrl || d.endpointUrl,
      webhookSecret: d.partner.webhookSecret,
      eventType: d.eventType as
        | "inventory.updated"
        | "inventory.out_of_stock"
        | "order.status_changed"
        | "webhook.test",
      data: payloadData,
      existingDeliveryId: d.id,
    });
    if (res.ok) retrySucceeded += 1;
  }

  // 2. Prune expired idempotency keys, old telemetry logs (> 30 days), and expired return unboxing videos (> 15 days)
  const expiredVideoOrders = await prisma.order.findMany({
    where: {
      returnVideoStorageKey: { not: "" },
      returnVideoExpiresAt: { lt: now },
    },
    select: { id: true, returnVideoStorageKey: true },
    take: 50,
  });

  let prunedReturnVideos = 0;
  for (const ord of expiredVideoOrders) {
    await deleteReturnVideo(ord.returnVideoStorageKey).catch(() => {});
    await prisma.order
      .update({
        where: { id: ord.id },
        data: {
          returnVideoStorageKey: "",
          returnVideoFileName: "",
          returnVideoMimeType: "",
        },
      })
      .catch(() => {});
    prunedReturnVideos += 1;
  }

  const [prunedIdempotency, prunedLogs, prunedWebhooks] = await Promise.all([
    prisma.dropshipIdempotencyKey.deleteMany({
      where: { expiresAt: { lt: now } },
    }),
    prisma.dropshipApiLog.deleteMany({
      where: { createdAt: { lt: thirtyDaysAgo } },
    }),
    prisma.dropshipWebhookDelivery.deleteMany({
      where: { createdAt: { lt: thirtyDaysAgo } },
    }),
  ]);

  return NextResponse.json({
    ok: true,
    checkedAt: now.toISOString(),
    webhooks: {
      retriedCount,
      retrySucceeded,
    },
    pruned: {
      idempotencyKeys: prunedIdempotency.count,
      apiLogs: prunedLogs.count,
      webhookDeliveries: prunedWebhooks.count,
      returnVideos: prunedReturnVideos,
    },
  });
}

export async function POST(req: NextRequest) {
  return GET(req);
}
