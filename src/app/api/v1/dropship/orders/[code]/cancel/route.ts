import { after } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  authenticateDropshipRequest,
  broadcastInventoryWebhook,
  buildDropshipError,
  buildDropshipResponse,
  logDropshipApiCall,
} from "@/lib/dropship";
import { invalidateCatalogCache } from "@/lib/catalog";

export const dynamic = "force-dynamic";

const cancelSchema = z.object({
  reason: z.string().trim().max(300).optional().default("Đối tác hủy qua API"),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const endpoint = "/api/v1/dropship/orders/[code]/cancel";
  const auth = await authenticateDropshipRequest(request, "orders:write", endpoint);
  if (auth.response) return auth.response;
  const { ctx } = auth;

  try {
    const cleanCode = decodeURIComponent(code).trim();
    const rawBody = await request.json().catch(() => ({}));
    const parsed = cancelSchema.safeParse(rawBody);
    const reason = parsed.success ? parsed.data.reason : "Đối tác hủy qua API";

    const order = await prisma.order.findFirst({
      where: {
        dropshipPartnerId: ctx.partner.id,
        source: "DROPSHIP_API",
        OR: [{ orderCode: cleanCode }, { externalOrderCode: cleanCode }],
      },
      include: { items: true },
    });

    if (!order) {
      return buildDropshipError(
        "ORDER_NOT_FOUND",
        `Không tìm thấy đơn hàng '${cleanCode}'`,
        404,
        undefined,
        ctx.rateHeaders
      );
    }

    if (order.status === "CANCELLED") {
      return buildDropshipResponse(
        {
          orderCode: order.orderCode,
          externalOrderCode: order.externalOrderCode,
          status: "CANCELLED",
          alreadyCancelled: true,
        },
        200,
        ctx.rateHeaders
      );
    }

    if (order.status !== "PENDING") {
      return buildDropshipError(
        "ORDER_NOT_CANCELLABLE",
        `Chỉ có thể hủy đơn ở trạng thái PENDING (đơn hiện tại đang ở trạng thái ${order.status}). Vui lòng liên hệ Admin qua Zalo.`,
        409,
        { currentStatus: order.status },
        ctx.rateHeaders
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
      status: "CANCELLED",
      title: `Đối tác ${ctx.partner.name} hủy đơn qua API`,
      note: `${reason} · Tự động hoàn kho & hoàn công nợ ${order.totalAmount.toLocaleString("vi-VN")}đ`,
      actor: `Dropship API (${ctx.partner.code})`,
    });

    const txResult = await prisma.$transaction(async (tx) => {
      // Atomic conditional status transition to prevent double-cancel race
      const updated = await tx.order.updateMany({
        where: { id: order.id, status: "PENDING" },
        data: {
          status: "CANCELLED",
          timelineJson: JSON.stringify(timeline),
        },
      });
      if (updated.count === 0) {
        return null;
      }

      const restoredVariants: Array<{
        sku: string;
        stockQty: number;
        stockStatus: string;
        wholesalePrice: number;
      }> = [];

      for (const item of order.items) {
        if (!item.variantId) continue;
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
        const row = await tx.productVariant.findUnique({
          where: { id: item.variantId },
          select: { sku: true, stockQty: true, stockStatus: true, wholesalePrice: true },
        });
        if (row) restoredVariants.push(row);
      }

      // Reverse debt ledger atomically
      const updatedPartner = await tx.dropshipPartner.update({
        where: { id: ctx.partner.id },
        data: {
          debtBalance: { decrement: order.totalAmount },
          totalOrderedAmount: { decrement: order.totalAmount },
        },
        select: { debtBalance: true },
      });

      await tx.dropshipDebtLedger.create({
        data: {
          partnerId: ctx.partner.id,
          orderId: order.id,
          type: "ORDER_CANCEL_REFUND",
          amount: -order.totalAmount,
          balanceAfter: updatedPartner.debtBalance,
          referenceCode: order.orderCode,
          note: `Hoàn công nợ do hủy đơn ${order.orderCode} (${reason})`,
        },
      });

      return {
        newDebtBalance: updatedPartner.debtBalance,
        restoredVariants,
      };
    });

    if (!txResult) {
      return buildDropshipError(
        "ORDER_NOT_CANCELLABLE",
        "Đơn hàng vừa được xác nhận hoặc đã bị hủy trước đó",
        409,
        undefined,
        ctx.rateHeaders
      );
    }

    invalidateCatalogCache();

    after(async () => {
      await logDropshipApiCall({
        partnerId: ctx.partner.id,
        apiKeyId: ctx.apiKey.id,
        method: "POST",
        endpoint,
        statusCode: 200,
        durationMs: Date.now() - ctx.startedAt,
        ipAddress: ctx.ipAddress,
        meta: { orderCode: order.orderCode, refundedAmount: order.totalAmount },
      });
      await broadcastInventoryWebhook(txResult.restoredVariants);
    });

    return buildDropshipResponse(
      {
        orderCode: order.orderCode,
        externalOrderCode: order.externalOrderCode,
        status: "CANCELLED",
        refundedDebt: order.totalAmount,
        debtBalanceAfter: txResult.newDebtBalance,
      },
      200,
      ctx.rateHeaders
    );
  } catch (err) {
    console.error("POST /api/v1/dropship/orders/[code]/cancel error:", err);
    return buildDropshipError(
      "INTERNAL_ERROR",
      "Không thể hủy đơn hàng",
      500,
      undefined,
      ctx.rateHeaders
    );
  }
}
