import { after } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  authenticateDropshipRequest,
  broadcastInventoryWebhook,
  buildDropshipError,
  buildDropshipResponse,
  hashRequestPayload,
  isSafeExternalHttpsUrl,
  logDropshipApiCall,
} from "@/lib/dropship";
import { generateOrderCode } from "@/lib/security";
import { getEffectiveUnitPrice, parseTierPrices } from "@/lib/text";
import { invalidateCatalogCache } from "@/lib/catalog";
import { notifyLowStockTelegram, notifyNewOrderTelegram } from "@/lib/telegram";

export const dynamic = "force-dynamic";

class DropshipStockError extends Error {
  sku: string;
  available: number;
  constructor(sku: string, available: number, message: string) {
    super(message);
    this.name = "DropshipStockError";
    this.sku = sku;
    this.available = available;
  }
}

class DropshipCreditError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DropshipCreditError";
  }
}

const createDropshipOrderSchema = z.object({
  externalOrderCode: z.string().trim().min(2).max(80),
  recipientName: z.string().trim().min(2).max(120),
  recipientPhone: z.string().trim().min(8).max(30),
  recipientAddress: z.string().trim().min(5).max(500),
  blindShipping: z.boolean().optional().default(true),
  carrierName: z.string().trim().max(80).optional().default(""),
  trackingCode: z.string().trim().max(100).optional().default(""),
  shippingLabelUrl: z.string().trim().max(1000).optional().default(""),
  note: z.string().trim().max(500).optional().default(""),
  items: z
    .array(
      z.object({
        sku: z.string().trim().min(1).max(80),
        quantity: z.number().int().positive().max(10_000),
        note: z.string().trim().max(200).optional().default(""),
      })
    )
    .min(1)
    .max(100),
});

export async function GET(request: Request) {
  const endpoint = "/api/v1/dropship/orders";
  const auth = await authenticateDropshipRequest(request, "orders:read", endpoint);
  if (auth.response) return auth.response;
  const { ctx } = auth;

  try {
    const url = new URL(request.url);
    const status = (url.searchParams.get("status") || "").trim();
    const externalOrderCode = (url.searchParams.get("externalOrderCode") || "").trim();
    const cursor = (url.searchParams.get("cursor") || "").trim();
    const limit = Math.min(
      100,
      Math.max(1, parseInt(url.searchParams.get("limit") || "50", 10) || 50)
    );

    const where: Prisma.OrderWhereInput = {
      dropshipPartnerId: ctx.partner.id,
      source: "DROPSHIP_API",
    };
    if (status) where.status = status;
    if (externalOrderCode) where.externalOrderCode = externalOrderCode;

    const rows = await prisma.order.findMany({
      where,
      select: {
        id: true,
        orderCode: true,
        externalOrderCode: true,
        status: true,
        paymentStatus: true,
        shippingName: true,
        shippingPhone: true,
        shippingAddress: true,
        blindShipping: true,
        carrierName: true,
        trackingCode: true,
        shippingLabelUrl: true,
        shippingLabelFileName: true,
        subtotal: true,
        totalAmount: true,
        note: true,
        createdAt: true,
        updatedAt: true,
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
      orderBy: { createdAt: "desc" },
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: limit + 1,
    });

    const hasMore = rows.length > limit;
    const sliced = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore ? sliced[sliced.length - 1]?.id ?? null : null;

    after(() =>
      logDropshipApiCall({
        partnerId: ctx.partner.id,
        apiKeyId: ctx.apiKey.id,
        method: "GET",
        endpoint,
        statusCode: 200,
        durationMs: Date.now() - ctx.startedAt,
        ipAddress: ctx.ipAddress,
        meta: { returned: sliced.length },
      })
    );

    return buildDropshipResponse(
      {
        orders: sliced.map((o) => ({
          orderCode: o.orderCode,
          externalOrderCode: o.externalOrderCode,
          status: o.status,
          paymentStatus: o.paymentStatus,
          recipientName: o.shippingName,
          recipientPhone: o.shippingPhone,
          recipientAddress: o.shippingAddress,
          blindShipping: o.blindShipping,
          carrierName: o.carrierName,
          trackingCode: o.trackingCode,
          hasShippingLabel: Boolean(o.shippingLabelUrl || o.shippingLabelFileName),
          subtotal: o.subtotal,
          totalAmount: o.totalAmount,
          currency: "VND",
          note: o.note,
          items: o.items,
          createdAt: o.createdAt.toISOString(),
          updatedAt: o.updatedAt.toISOString(),
        })),
        pagination: { limit, hasMore, nextCursor },
      },
      200,
      ctx.rateHeaders
    );
  } catch (err) {
    console.error("GET /api/v1/dropship/orders error:", err);
    return buildDropshipError(
      "INTERNAL_ERROR",
      "Không thể tải danh sách đơn Dropship",
      500,
      undefined,
      ctx.rateHeaders
    );
  }
}

export async function POST(request: Request) {
  const endpoint = "/api/v1/dropship/orders";
  const auth = await authenticateDropshipRequest(request, "orders:write", endpoint);
  if (auth.response) return auth.response;
  const { ctx } = auth;

  try {
    const body = await request.json().catch(() => null);
    const parsed = createDropshipOrderSchema.safeParse(body);
    if (!parsed.success) {
      after(() =>
        logDropshipApiCall({
          partnerId: ctx.partner.id,
          apiKeyId: ctx.apiKey.id,
          method: "POST",
          endpoint,
          statusCode: 400,
          errorCode: "INVALID_PAYLOAD",
          durationMs: Date.now() - ctx.startedAt,
          ipAddress: ctx.ipAddress,
        })
      );
      return buildDropshipError(
        "INVALID_PAYLOAD",
        parsed.error.issues[0]?.message || "Thông tin đơn hàng không hợp lệ",
        400,
        parsed.error.issues,
        ctx.rateHeaders
      );
    }

    const d = parsed.data;
    if (d.shippingLabelUrl && !isSafeExternalHttpsUrl(d.shippingLabelUrl)) {
      return buildDropshipError(
        "INVALID_LABEL_URL",
        "shippingLabelUrl phải là đường dẫn HTTPS công khai hợp lệ",
        400,
        undefined,
        ctx.rateHeaders
      );
    }

    // Idempotency-Key check (header preferred, fallback to externalOrderCode)
    const idempotencyKey = (
      request.headers.get("idempotency-key") || `ext:${d.externalOrderCode}`
    )
      .trim()
      .slice(0, 120);
    const reqHash = hashRequestPayload(d);

    const existingIdem = await prisma.dropshipIdempotencyKey.findUnique({
      where: {
        partnerId_idempotencyKey: {
          partnerId: ctx.partner.id,
          idempotencyKey,
        },
      },
    });
    if (existingIdem) {
      if (existingIdem.requestHash !== reqHash) {
        return buildDropshipError(
          "IDEMPOTENCY_CONFLICT",
          "Idempotency-Key đã được sử dụng cho một payload khác",
          409,
          undefined,
          ctx.rateHeaders
        );
      }
      return new Response(existingIdem.responseJson, {
        status: existingIdem.statusCode,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
          "X-Idempotent-Replayed": "true",
          ...ctx.rateHeaders,
        },
      });
    }

    // Check duplicate externalOrderCode for this partner
    const dupExternal = await prisma.order.findFirst({
      where: {
        dropshipPartnerId: ctx.partner.id,
        externalOrderCode: d.externalOrderCode,
      },
      select: { orderCode: true, status: true },
    });
    if (dupExternal) {
      return buildDropshipError(
        "DUPLICATE_EXTERNAL_ORDER",
        `Mã đơn đối tác '${d.externalOrderCode}' đã tồn tại trên hệ thống (${dupExternal.orderCode})`,
        409,
        { existingOrderCode: dupExternal.orderCode, status: dupExternal.status },
        ctx.rateHeaders
      );
    }

    // Aggregate items by SKU
    const aggMap = new Map<string, { sku: string; quantity: number; notes: string[] }>();
    for (const item of d.items) {
      const sku = item.sku.toUpperCase();
      const prev = aggMap.get(sku);
      if (prev) {
        prev.quantity += item.quantity;
        if (item.note && !prev.notes.includes(item.note)) prev.notes.push(item.note);
      } else {
        aggMap.set(sku, {
          sku,
          quantity: item.quantity,
          notes: item.note ? [item.note] : [],
        });
      }
    }
    const aggregatedItems = Array.from(aggMap.values());
    const skus = aggregatedItems.map((i) => i.sku);

    const dbVariants = await prisma.productVariant.findMany({
      where: {
        sku: { in: skus },
        isActive: true,
        product: { isActive: true },
      },
      include: { product: { select: { name: true, code: true, imageUrl: true } } },
    });
    const variantMap = new Map(dbVariants.map((v) => [v.sku.toUpperCase(), v]));
    const buffer = Math.max(0, ctx.partner.safetyStockBuffer || 0);

    const orderItemsData: Array<{
      variantId: string;
      sku: string;
      productCode: string;
      productName: string;
      variantName: string;
      imageUrl: string;
      packUnit: string;
      quantity: number;
      unitPrice: number;
      unitCost: number;
      lineTotal: number;
      note: string;
    }> = [];

    for (const reqItem of aggregatedItems) {
      const v = variantMap.get(reqItem.sku);
      if (!v) {
        return buildDropshipError(
          "SKU_NOT_FOUND",
          `Mã SKU '${reqItem.sku}' không tồn tại hoặc đã ngừng kinh doanh`,
          400,
          { sku: reqItem.sku },
          ctx.rateHeaders
        );
      }
      const available = Math.max(0, v.stockQty - buffer);
      if (available < reqItem.quantity) {
        return buildDropshipError(
          "OUT_OF_STOCK",
          `SKU '${v.sku}' không đủ tồn kho (khả dụng: ${available}, yêu cầu: ${reqItem.quantity})`,
          409,
          { sku: v.sku, availableQty: available, requestedQty: reqItem.quantity },
          ctx.rateHeaders
        );
      }

      // Default wholesale price (with tier pricing if quantity qualifies; no MOQ restriction for dropship!)
      const tiers = parseTierPrices(v.tierPricesJson);
      const unitPrice = getEffectiveUnitPrice(v.wholesalePrice, tiers, reqItem.quantity);
      const lineTotal = unitPrice * reqItem.quantity;

      orderItemsData.push({
        variantId: v.id,
        sku: v.sku,
        productCode: v.product.code,
        productName: v.product.name,
        variantName: v.variantName,
        imageUrl: v.imageUrl || v.product.imageUrl,
        packUnit: v.packUnit,
        quantity: reqItem.quantity,
        unitPrice,
        unitCost: v.costPrice || 0,
        lineTotal,
        note: reqItem.notes.join("; ").slice(0, 200),
      });
    }

    const totalUnits = orderItemsData.reduce((s, i) => s + i.quantity, 0);
    const subtotal = orderItemsData.reduce((s, i) => s + i.lineTotal, 0);
    const packingFee =
      totalUnits * Math.max(0, ctx.partner.packingFeePerItem || 0);
    const totalAmount = subtotal + packingFee;
    const orderCode = generateOrderCode();
    const nowIso = new Date().toISOString();

    const timeline = [
      {
        at: nowIso,
        status: "PENDING",
        title: `Đơn Dropship từ ${ctx.partner.name}`,
        note: `Mã đơn đối tác: ${d.externalOrderCode}${d.trackingCode ? ` · Vận đơn: ${d.trackingCode}` : ""} · Ghi nhận công nợ ${totalAmount.toLocaleString("vi-VN")}đ`,
        actor: `Dropship API (${ctx.partner.code})`,
      },
    ];

    const txResult = await prisma.$transaction(async (tx) => {
      // 1. Single atomic conditional SQL update for creditLimit + debtBalance (zero race condition!)
      const creditRows = await tx.$queryRaw<Array<{ debtBalance: number }>>`
        UPDATE "DropshipPartner"
        SET
          "debtBalance" = "debtBalance" + ${totalAmount},
          "totalOrderedAmount" = "totalOrderedAmount" + ${totalAmount},
          "updatedAt" = NOW()
        WHERE "id" = ${ctx.partner.id}
          AND "status" = 'ACTIVE'
          AND ("creditLimit" = 0 OR "debtBalance" + ${totalAmount} <= "creditLimit")
        RETURNING "debtBalance"
      `;
      if (creditRows.length === 0) {
        const cur = await tx.dropshipPartner.findUnique({
          where: { id: ctx.partner.id },
          select: { status: true, creditLimit: true, debtBalance: true },
        });
        if (!cur || cur.status !== "ACTIVE") {
          throw new DropshipCreditError("Tài khoản đối tác Dropship đang bị tạm khóa");
        }
        throw new DropshipCreditError(
          `Vượt hạn mức công nợ cho phép (Công nợ hiện tại: ${cur.debtBalance.toLocaleString("vi-VN")}đ, Hạn mức: ${cur.creditLimit.toLocaleString("vi-VN")}đ). Vui lòng liên hệ Admin Zalo đối soát thanh toán.`
        );
      }
      const newDebtBalance = Number(creditRows[0].debtBalance);

      // 2. Atomic conditional stock deduction (prevents oversell under concurrent multi-partner bursts)
      const updatedVariants: Array<{
        sku: string;
        productCode: string;
        stockQty: number;
        stockStatus: string;
        wholesalePrice: number;
      }> = [];

      for (const item of orderItemsData) {
        const minRequired = item.quantity + buffer;
        const affected = await tx.$executeRaw`
          UPDATE "ProductVariant"
          SET
            "stockQty" = "stockQty" - ${item.quantity},
            "stockStatus" = CASE
              WHEN "stockQty" - ${item.quantity} <= 0 THEN 'OUT_OF_STOCK'
              WHEN "stockQty" - ${item.quantity} < 10 THEN 'LOW_STOCK'
              ELSE 'IN_STOCK'
            END
          WHERE "id" = ${item.variantId}
            AND "isActive" = true
            AND "stockQty" >= ${minRequired}
        `;
        if (Number(affected) === 0) {
          const cur = await tx.productVariant.findUnique({
            where: { id: item.variantId },
            select: { stockQty: true },
          });
          const curAvail = Math.max(0, (cur?.stockQty ?? 0) - buffer);
          throw new DropshipStockError(
            item.sku,
            curAvail,
            `SKU '${item.sku}' vừa hết hoặc không đủ tồn kho (khả dụng: ${curAvail})`
          );
        }
        const afterRow = await tx.productVariant.findUnique({
          where: { id: item.variantId },
          select: { stockQty: true, stockStatus: true, wholesalePrice: true },
        });
        if (afterRow) {
          updatedVariants.push({
            sku: item.sku,
            productCode: item.productCode,
            stockQty: afterRow.stockQty,
            stockStatus: afterRow.stockStatus,
            wholesalePrice: afterRow.wholesalePrice,
          });
        }
      }

      // 3. Create Order
      const createdOrder = await tx.order.create({
        data: {
          orderCode,
          source: "DROPSHIP_API",
          dropshipPartnerId: ctx.partner.id,
          externalOrderCode: d.externalOrderCode,
          ownerAdminId: ctx.partner.ownerAdminId,
          ownerAdminTag: ctx.partner.ownerAdminTag,
          ownerAdminColor: ctx.partner.ownerAdminColor,
          status: "PENDING",
          paymentMethod: "COD",
          paymentStatus: "UNPAID",
          shippingMethod: "DELIVERY",
          shippingName: d.recipientName,
          shippingPhone: d.recipientPhone,
          zaloPhone: ctx.partner.zaloPhone,
          shippingAddress: d.recipientAddress,
          blindShipping: d.blindShipping,
          carrierName: d.carrierName,
          trackingCode: d.trackingCode,
          shippingLabelUrl: d.shippingLabelUrl,
          note: d.note,
          subtotal,
          packingFee,
          discountAmount: 0,
          shippingFee: 0,
          depositAmount: 0,
          codAmount: totalAmount,
          totalAmount,
          timelineJson: JSON.stringify(timeline),
          items: {
            create: orderItemsData.map((i) => ({
              variantId: i.variantId,
              sku: i.sku,
              productName: i.productName,
              variantName: i.variantName,
              imageUrl: i.imageUrl,
              packUnit: i.packUnit,
              quantity: i.quantity,
              unitPrice: i.unitPrice,
              unitCost: i.unitCost,
              lineTotal: i.lineTotal,
              note: i.note,
            })),
          },
        },
        include: { items: true },
      });

      // 4. Append separated Debt Ledger entries (Product Cost + Packing Fee)
      const balanceBeforePacking = newDebtBalance - packingFee;
      if (subtotal > 0) {
        await tx.dropshipDebtLedger.create({
          data: {
            partnerId: ctx.partner.id,
            orderId: createdOrder.id,
            type: "ORDER_CHARGE",
            amount: subtotal,
            balanceAfter: balanceBeforePacking,
            referenceCode: orderCode,
            note: `Tiền hàng đơn Dropship ${orderCode} (Mã đối tác: ${d.externalOrderCode})`,
          },
        });
      }
      if (packingFee > 0) {
        await tx.dropshipDebtLedger.create({
          data: {
            partnerId: ctx.partner.id,
            orderId: createdOrder.id,
            type: "PACKING_FEE",
            amount: packingFee,
            balanceAfter: newDebtBalance,
            referenceCode: orderCode,
            note: `Phí đóng gói & in đơn ${orderCode} (${totalUnits} SP × ${(ctx.partner.packingFeePerItem || 0).toLocaleString("vi-VN")}đ)`,
          },
        });
      }

      return {
        order: createdOrder,
        newDebtBalance,
        updatedVariants,
      };
    });

    invalidateCatalogCache();

    const responsePayload = {
      orderCode: txResult.order.orderCode,
      externalOrderCode: txResult.order.externalOrderCode,
      status: txResult.order.status,
      subtotal: txResult.order.subtotal,
      packingFee: txResult.order.packingFee,
      totalAmount: txResult.order.totalAmount,
      currency: "VND",
      debtBalanceAfter: txResult.newDebtBalance,
      blindShipping: txResult.order.blindShipping,
      carrierName: txResult.order.carrierName,
      trackingCode: txResult.order.trackingCode,
      hasShippingLabel: Boolean(txResult.order.shippingLabelUrl),
      items: txResult.order.items.map((i) => ({
        sku: i.sku,
        productName: i.productName,
        variantName: i.variantName,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        lineTotal: i.lineTotal,
      })),
      createdAt: txResult.order.createdAt.toISOString(),
    };

    const finalRes = buildDropshipResponse(responsePayload, 201, ctx.rateHeaders);
    const responseBodyText = await finalRes.clone().text();

    // Save Idempotency record (7 days TTL)
    await prisma.dropshipIdempotencyKey
      .create({
        data: {
          partnerId: ctx.partner.id,
          idempotencyKey,
          requestHash: reqHash,
          statusCode: 201,
          responseJson: responseBodyText,
          orderId: txResult.order.id,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
      })
      .catch(() => {});

    const durationMs = Date.now() - ctx.startedAt;
    const totalQty = orderItemsData.reduce((s, i) => s + i.quantity, 0);

    after(async () => {
      await logDropshipApiCall({
        partnerId: ctx.partner.id,
        apiKeyId: ctx.apiKey.id,
        method: "POST",
        endpoint,
        statusCode: 201,
        durationMs,
        ipAddress: ctx.ipAddress,
        meta: {
          orderCode: txResult.order.orderCode,
          externalOrderCode: d.externalOrderCode,
          totalAmount,
          totalQty,
        },
      });

      await notifyNewOrderTelegram({
        orderCode: txResult.order.orderCode,
        customerName: d.recipientName,
        shopName: `[DROPSHIP] ${ctx.partner.name}`,
        phone: ctx.partner.zaloPhone || d.recipientPhone,
        totalAmount,
        itemCount: totalQty,
        ownerAdminId: ctx.partner.ownerAdminId,
        ownerAdminTag: ctx.partner.ownerAdminTag,
      }).catch(() => {});

      const lowStockAlerts = txResult.updatedVariants
        .filter((v) => v.stockQty < 10)
        .map((v) => ({
          sku: v.sku,
          productName:
            orderItemsData.find((x) => x.sku === v.sku)?.productName || v.sku,
          stockQty: v.stockQty,
        }));
      if (lowStockAlerts.length > 0) {
        await notifyLowStockTelegram(lowStockAlerts).catch(() => {});
      }

      await broadcastInventoryWebhook(txResult.updatedVariants);
    });

    return finalRes;
  } catch (err) {
    if (err instanceof DropshipStockError) {
      after(() =>
        logDropshipApiCall({
          partnerId: ctx.partner.id,
          apiKeyId: ctx.apiKey.id,
          method: "POST",
          endpoint,
          statusCode: 409,
          errorCode: "OUT_OF_STOCK",
          durationMs: Date.now() - ctx.startedAt,
          ipAddress: ctx.ipAddress,
          meta: { sku: err.sku, available: err.available },
        })
      );
      return buildDropshipError(
        "OUT_OF_STOCK",
        err.message,
        409,
        { sku: err.sku, availableQty: err.available },
        ctx.rateHeaders
      );
    }
    if (err instanceof DropshipCreditError) {
      after(() =>
        logDropshipApiCall({
          partnerId: ctx.partner.id,
          apiKeyId: ctx.apiKey.id,
          method: "POST",
          endpoint,
          statusCode: 402,
          errorCode: "CREDIT_LIMIT_EXCEEDED",
          durationMs: Date.now() - ctx.startedAt,
          ipAddress: ctx.ipAddress,
        })
      );
      return buildDropshipError(
        "CREDIT_LIMIT_EXCEEDED",
        err.message,
        402,
        undefined,
        ctx.rateHeaders
      );
    }
    console.error("POST /api/v1/dropship/orders error:", err);
    after(() =>
      logDropshipApiCall({
        partnerId: ctx.partner.id,
        apiKeyId: ctx.apiKey.id,
        method: "POST",
        endpoint,
        statusCode: 500,
        errorCode: "INTERNAL_ERROR",
        durationMs: Date.now() - ctx.startedAt,
        ipAddress: ctx.ipAddress,
      })
    );
    return buildDropshipError(
      "INTERNAL_ERROR",
      "Không thể tạo đơn hàng Dropship",
      500,
      undefined,
      ctx.rateHeaders
    );
  }
}
