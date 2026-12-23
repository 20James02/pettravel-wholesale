import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  authenticateDropshipRequest,
  buildDropshipError,
  buildDropshipResponse,
  logDropshipApiCall,
} from "@/lib/dropship";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const endpoint = `/api/v1/dropship/orders/${code}`;
  const auth = await authenticateDropshipRequest(request, "orders:read", endpoint);
  if (auth.response) return auth.response;
  const { ctx } = auth;

  try {
    const cleanCode = decodeURIComponent(code).trim();
    const order = await prisma.order.findFirst({
      where: {
        dropshipPartnerId: ctx.partner.id,
        source: "DROPSHIP_API",
        OR: [{ orderCode: cleanCode }, { externalOrderCode: cleanCode }],
      },
      include: {
        items: {
          select: {
            sku: true,
            productName: true,
            variantName: true,
            quantity: true,
            unitPrice: true,
            lineTotal: true,
            note: true,
          },
        },
      },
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

    let timeline: unknown[] = [];
    try {
      const parsed = JSON.parse(order.timelineJson || "[]");
      if (Array.isArray(parsed)) timeline = parsed;
    } catch {
      timeline = [];
    }

    after(() =>
      logDropshipApiCall({
        partnerId: ctx.partner.id,
        apiKeyId: ctx.apiKey.id,
        method: "GET",
        endpoint: "/api/v1/dropship/orders/[code]",
        statusCode: 200,
        durationMs: Date.now() - ctx.startedAt,
        ipAddress: ctx.ipAddress,
        meta: { orderCode: order.orderCode },
      })
    );

    return buildDropshipResponse(
      {
        orderCode: order.orderCode,
        externalOrderCode: order.externalOrderCode,
        status: order.status,
        paymentStatus: order.paymentStatus,
        recipientName: order.shippingName,
        recipientPhone: order.shippingPhone,
        recipientAddress: order.shippingAddress,
        blindShipping: order.blindShipping,
        carrierName: order.carrierName,
        trackingCode: order.trackingCode,
        hasShippingLabel: Boolean(
          order.shippingLabelStorageKey || order.shippingLabelUrl
        ),
        shippingLabelFileName: order.shippingLabelFileName || null,
        subtotal: order.subtotal,
        totalAmount: order.totalAmount,
        currency: "VND",
        note: order.note,
        items: order.items,
        timeline,
        createdAt: order.createdAt.toISOString(),
        updatedAt: order.updatedAt.toISOString(),
      },
      200,
      ctx.rateHeaders
    );
  } catch (err) {
    console.error("GET /api/v1/dropship/orders/[code] error:", err);
    return buildDropshipError(
      "INTERNAL_ERROR",
      "Không thể tra cứu đơn hàng",
      500,
      undefined,
      ctx.rateHeaders
    );
  }
}
