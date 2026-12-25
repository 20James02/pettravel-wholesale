import { after, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireDropshipPartner } from "@/lib/auth";
import { broadcastInventoryWebhook } from "@/lib/dropship";
import { invalidateCatalogCache } from "@/lib/catalog";
import { notifyOrderCancelledTelegram } from "@/lib/telegram";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireDropshipPartner();
  if (auth.response) return auth.response;
  const { user, partner } = auth;

  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const reason =
    String(body?.reason || "Đối tác tự hủy trên Cổng Dropship")
      .trim()
      .slice(0, 300) || "Đối tác tự hủy trên Cổng Dropship";

  const order = await prisma.order.findFirst({
    where: {
      id,
      dropshipPartnerId: partner.id,
      source: "DROPSHIP_API",
    },
    include: { items: true },
  });

  if (!order) {
    return NextResponse.json({ error: "Không tìm thấy đơn hàng" }, { status: 404 });
  }
  if (order.status !== "PENDING") {
    return NextResponse.json(
      {
        error: `Chỉ có thể tự hủy đơn khi đang Chờ xử lý (PENDING). Đơn hiện tại đang ở trạng thái ${order.status}, vui lòng liên hệ Admin qua Zalo.`,
      },
      { status: 409 }
    );
  }

  let timeline: Array<Record<string, unknown>> = [];
  try {
    const parsed = JSON.parse(order.timelineJson || "[]");
    if (Array.isArray(parsed)) timeline = parsed;
  } catch {
    timeline = [];
  }
  timeline.push({
    at: new Date().toISOString(),
    status: "CANCELLED",
    title: `Đối tác ${partner.name} tự hủy đơn`,
    note: `${reason} · Hoàn kho & hoàn công nợ ${order.totalAmount.toLocaleString("vi-VN")}đ`,
    actor: `${user.fullName} (${partner.code})`,
  });

  const txResult = await prisma.$transaction(async (tx) => {
    const upd = await tx.order.updateMany({
      where: { id: order.id, status: "PENDING" },
      data: {
        status: "CANCELLED",
        timelineJson: JSON.stringify(timeline),
      },
    });
    if (upd.count === 0) return null;

    const restored: Array<{
      sku: string;
      stockQty: number;
      stockStatus: string;
      wholesalePrice: number;
    }> = [];

    for (const item of order.items) {
      if (!item.variantId) continue;
      if (item.stockSource === "PARTNER_RETURN_STOCK") {
        const stockRow = await tx.dropshipPartnerStock.upsert({
          where: {
            partnerId_variantId: {
              partnerId: partner.id,
              variantId: item.variantId,
            },
          },
          update: { qty: { increment: item.quantity } },
          create: {
            partnerId: partner.id,
            variantId: item.variantId,
            qty: item.quantity,
          },
        });
        await tx.dropshipPartnerStockLog.create({
          data: {
            partnerId: partner.id,
            variantId: item.variantId,
            sku: item.sku,
            productName: item.productName,
            variantName: item.variantName,
            type: "ORDER_CANCEL_RESTORE",
            qtyChange: item.quantity,
            qtyAfter: stockRow.qty,
            orderId: order.id,
            orderCode: order.orderCode,
            note: `Hoàn lại kho riêng do hủy đơn ${order.orderCode}`,
            actorUserId: user.id,
          },
        });
        continue;
      }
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
      if (row) restored.push(row);
    }

    const p = await tx.dropshipPartner.update({
      where: { id: partner.id },
      data: {
        debtBalance: { decrement: order.totalAmount },
        totalOrderedAmount: { decrement: order.totalAmount },
      },
      select: { debtBalance: true },
    });

    await tx.dropshipDebtLedger.create({
      data: {
        partnerId: partner.id,
        orderId: order.id,
        type: "ORDER_CANCEL_REFUND",
        amount: -order.totalAmount,
        balanceAfter: p.debtBalance,
        referenceCode: order.orderCode,
        note: `Đối tác tự hủy đơn ${order.orderCode} (${reason})`,
        actorUserId: user.id,
      },
    });

    return { restored, newDebtBalance: p.debtBalance };
  });

  if (!txResult) {
    return NextResponse.json(
      { error: "Đơn hàng vừa được xác nhận hoặc đã hủy trước đó" },
      { status: 409 }
    );
  }

  invalidateCatalogCache();

  after(async () => {
    await notifyOrderCancelledTelegram({
      orderCode: order.orderCode,
      cancelledBy: `[DROPSHIP] ${partner.name}`,
      totalAmount: order.totalAmount,
      reason,
      ownerAdminId: partner.ownerAdminId,
      ownerAdminTag: partner.ownerAdminTag || undefined,
    }).catch(() => {});
    await broadcastInventoryWebhook(txResult.restored);
  });

  return NextResponse.json({
    ok: true,
    debtBalanceAfter: txResult.newDebtBalance,
  });
}
