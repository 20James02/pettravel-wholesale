import { after, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import {
  broadcastInventoryWebhook,
  canAccessDropshipPartner,
  deliverWebhookToPartner,
} from "@/lib/dropship";
import { invalidateCatalogCache } from "@/lib/catalog";

export const dynamic = "force-dynamic";

const patchDropshipOrderSchema = z.object({
  status: z.enum([
    "PENDING",
    "CONFIRMED",
    "PACKING",
    "SHIPPED",
    "COMPLETED",
    "RETURNED",
    "CANCELLED",
  ]),
  trackingCode: z.string().trim().max(100).optional(),
  carrierName: z.string().trim().max(80).optional(),
  note: z.string().trim().max(400).optional(),
});

/**
 * Fast retail Dropship order status workflow for Admin / Warehouse staff.
 * Handles stock restoration (both main warehouse & seller private return stock) + debt refund on cancel.
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminPermission("orders:edit");
  if (auth.response) return auth.response;

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = patchDropshipOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Trạng thái đơn Dropship không hợp lệ" },
      { status: 400 }
    );
  }

  const order = await prisma.order.findFirst({
    where: { id, source: "DROPSHIP_API" },
    include: {
      items: true,
      dropshipPartner: true,
    },
  });

  if (!order || !order.dropshipPartner) {
    return NextResponse.json({ error: "Không tìm thấy đơn Dropship" }, { status: 404 });
  }
  if (!canAccessDropshipPartner(auth.user, order.dropshipPartner)) {
    return NextResponse.json(
      { error: "Bạn không có quyền xử lý đơn thuộc nhánh Admin khác" },
      { status: 403 }
    );
  }

  const d = parsed.data;
  if (order.status === "CANCELLED" && d.status !== "CANCELLED") {
    return NextResponse.json(
      { error: "Không thể mở lại đơn đã hủy" },
      { status: 409 }
    );
  }

  let timeline: Array<Record<string, unknown>> = [];
  try {
    const t = JSON.parse(order.timelineJson || "[]");
    if (Array.isArray(t)) timeline = t;
  } catch {
    timeline = [];
  }
  timeline.push({
    at: new Date().toISOString(),
    status: d.status,
    title: `Admin ${auth.user.fullName} chuyển trạng thái → ${d.status}`,
    note: d.note || "",
    actor: auth.user.fullName,
  });

  const isCancelling = d.status === "CANCELLED" && order.status !== "CANCELLED";
  const isMarkingReturn = d.status === "RETURNED" && order.returnStatus === "NONE";

  if (
    isCancelling &&
    (["RETURNED", "COMPLETED"].includes(order.status) ||
      order.returnStatus !== "NONE")
  ) {
    return NextResponse.json(
      {
        error:
          "Không thể hủy đơn đã hoàn tất hoặc đã xử lý hoàn trả (tránh hoàn công nợ/kho 2 lần)",
      },
      { status: 409 }
    );
  }

  const result = await prisma.$transaction(async (tx) => {
    const restoredMain: Array<{
      sku: string;
      stockQty: number;
      stockStatus: string;
      wholesalePrice: number;
    }> = [];

    if (isCancelling) {
      // Atomic guard: claim CANCELLED transition once so concurrent requests cannot double-refund/double-restock
      const claimed = await tx.order.updateMany({
        where: {
          id: order.id,
          status: { notIn: ["CANCELLED", "RETURNED", "COMPLETED"] },
          returnStatus: "NONE",
        },
        data: {
          status: "CANCELLED",
          ...(d.trackingCode !== undefined ? { trackingCode: d.trackingCode } : {}),
          ...(d.carrierName !== undefined ? { carrierName: d.carrierName } : {}),
          timelineJson: JSON.stringify(timeline),
        },
      });
      if (claimed.count === 0) {
        return null;
      }

      for (const item of order.items) {
        if (!item.variantId) continue;
        if (item.stockSource === "PARTNER_RETURN_STOCK") {
          const stockRow = await tx.dropshipPartnerStock.upsert({
            where: {
              partnerId_variantId: {
                partnerId: order.dropshipPartnerId!,
                variantId: item.variantId,
              },
            },
            update: { qty: { increment: item.quantity } },
            create: {
              partnerId: order.dropshipPartnerId!,
              variantId: item.variantId,
              qty: item.quantity,
            },
          });
          await tx.dropshipPartnerStockLog.create({
            data: {
              partnerId: order.dropshipPartnerId!,
              variantId: item.variantId,
              sku: item.sku,
              productName: item.productName,
              variantName: item.variantName,
              type: "ORDER_CANCEL_RESTORE",
              qtyChange: item.quantity,
              qtyAfter: stockRow.qty,
              orderId: order.id,
              orderCode: order.orderCode,
              note: `Hoàn lại kho riêng do Admin hủy đơn ${order.orderCode}`,
              actorUserId: auth.user.id,
            },
          });
        } else {
          await tx.$executeRaw`
            UPDATE "ProductVariant"
            SET
              "stockQty" = "stockQty" + ${item.quantity},
              "stockStatus" = CASE
                WHEN "stockQty" + ${item.quantity} <= 0 THEN 'OUT_OF_STOCK'
                WHEN "stockQty" + ${item.quantity} < 10 THEN 'LOW_STOCK'
                ELSE 'IN_STOCK'
              END
            WHERE "id" = ${item.variantId}
          `;
          const v = await tx.productVariant.findUnique({
            where: { id: item.variantId },
            select: { sku: true, stockQty: true, stockStatus: true, wholesalePrice: true },
          });
          if (v) restoredMain.push(v);
        }
      }

      // Refund 100% of subtotal + packingFee when cancelling before completion
      const p = await tx.dropshipPartner.update({
        where: { id: order.dropshipPartnerId! },
        data: {
          debtBalance: { decrement: order.totalAmount },
          totalOrderedAmount: { decrement: order.totalAmount },
        },
        select: { debtBalance: true },
      });
      await tx.dropshipDebtLedger.create({
        data: {
          partnerId: order.dropshipPartnerId!,
          orderId: order.id,
          type: "ORDER_CANCEL_REFUND",
          amount: -order.totalAmount,
          balanceAfter: p.debtBalance,
          referenceCode: order.orderCode,
          note: `Admin ${auth.user.fullName} hủy đơn ${order.orderCode} (Hoàn tiền hàng + phí đóng gói)`,
          actorUserId: auth.user.id,
        },
      });
    }

    const updated = isCancelling
      ? await tx.order.findUniqueOrThrow({ where: { id: order.id } })
      : await tx.order.update({
          where: { id: order.id },
          data: {
            status: d.status,
            ...(d.trackingCode !== undefined ? { trackingCode: d.trackingCode } : {}),
            ...(d.carrierName !== undefined ? { carrierName: d.carrierName } : {}),
            ...(isMarkingReturn ? { returnStatus: "RETURN_PENDING" } : {}),
            timelineJson: JSON.stringify(timeline),
          },
        });

    return { updated, restoredMain };
  });

  if (!result) {
    return NextResponse.json(
      { error: "Đơn hàng vừa được hủy hoặc chuyển trạng thái trước đó" },
      { status: 409 }
    );
  }

  if (isCancelling) invalidateCatalogCache();

  after(async () => {
    if (result.restoredMain.length > 0) {
      await broadcastInventoryWebhook(result.restoredMain);
    }
    const partner = order.dropshipPartner!;
    if (
      partner.status === "ACTIVE" &&
      partner.webhookEnabled &&
      partner.webhookUrl &&
      order.status !== d.status
    ) {
      await deliverWebhookToPartner({
        partnerId: partner.id,
        endpointUrl: partner.webhookUrl,
        webhookSecret: partner.webhookSecret,
        eventType: "order.status_changed",
        data: {
          orderCode: order.orderCode,
          externalOrderCode: order.externalOrderCode,
          previousStatus: order.status,
          status: d.status,
          trackingCode: result.updated.trackingCode,
          carrierName: result.updated.carrierName,
        },
      });
    }
  });

  return NextResponse.json({ ok: true, order: result.updated });
}
