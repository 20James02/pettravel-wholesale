import crypto from "crypto";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  authenticateDropshipRequest,
  broadcastInventoryWebhook,
  buildDropshipError,
  buildDropshipResponse,
  isSafeExternalHttpsUrl,
  logDropshipApiCall,
} from "@/lib/dropship";
import {
  isSupportedAdapterPlatform,
  normalizeAdapterPayload,
} from "@/lib/dropship-adapters";
import { generateOrderCode } from "@/lib/security";
import { getEffectiveUnitPrice, parseTierPrices } from "@/lib/text";
import { invalidateCatalogCache } from "@/lib/catalog";
import { notifyLowStockTelegram, notifyNewOrderTelegram } from "@/lib/telegram";

export const dynamic = "force-dynamic";

class AdapterStockError extends Error {
  sku: string;
  available: number;
  constructor(sku: string, available: number, message: string) {
    super(message);
    this.sku = sku;
    this.available = available;
  }
}

class AdapterCreditError extends Error {
  constructor(message: string) {
    super(message);
  }
}

/**
 * Health check / webhook URL verification ping (used by Nhanh.vn, Pancake, Shopee, TikTok).
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ platform: string }> }
) {
  const { platform } = await context.params;
  if (!isSupportedAdapterPlatform(platform)) {
    return buildDropshipError("UNSUPPORTED_PLATFORM", "Nền tảng không hỗ trợ", 404);
  }
  return buildDropshipResponse({
    platform: platform.toLowerCase(),
    status: "ready",
    message: `LyePet Dropship Adapter (${platform.toLowerCase()}) đang hoạt động`,
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ platform: string }> }
) {
  const { platform: rawPlatform } = await context.params;
  const platform = rawPlatform.toLowerCase();
  if (!isSupportedAdapterPlatform(platform)) {
    return buildDropshipError(
      "UNSUPPORTED_PLATFORM",
      `Nền tảng '${rawPlatform}' không hỗ trợ. Hỗ trợ: pancake, nhanh, shopify, tiktok, shopee`,
      404
    );
  }

  const endpoint = `/api/v1/dropship/adapters/${platform}`;
  const auth = await authenticateDropshipRequest(
    request,
    "orders:write",
    endpoint,
    { allowQueryApiKey: true }
  );
  if (auth.response) return auth.response;
  const { ctx } = auth;

  try {
    const rawText = await request.text();

    // Optional strict Shopify HMAC-SHA256 verification when ?verify_hmac=1 is enabled
    if (platform === "shopify") {
      const reqUrl = new URL(request.url);
      if (reqUrl.searchParams.get("verify_hmac") === "1" && ctx.partner.webhookSecret) {
        const shopifySig = (request.headers.get("x-shopify-hmac-sha256") || "").trim();
        const expected = crypto
          .createHmac("sha256", ctx.partner.webhookSecret)
          .update(rawText, "utf8")
          .digest("base64");
        const bufA = Buffer.from(expected);
        const bufB = Buffer.from(shopifySig);
        if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
          return buildDropshipError(
            "INVALID_SHOPIFY_HMAC",
            "Chữ ký X-Shopify-Hmac-Sha256 không hợp lệ",
            401,
            undefined,
            ctx.rateHeaders
          );
        }
      }
    }

    let rawBody: unknown = null;
    try {
      rawBody = rawText ? JSON.parse(rawText) : null;
    } catch {
      rawBody = null;
    }
    if (!rawBody || typeof rawBody !== "object") {
      return buildDropshipResponse(
        { platform, ignored: true, reason: "Payload rỗng hoặc ping kiểm tra" },
        200,
        ctx.rateHeaders
      );
    }

    const normalized = normalizeAdapterPayload(platform, rawBody, request.headers);

    if (normalized.action === "IGNORE") {
      after(() =>
        logDropshipApiCall({
          partnerId: ctx.partner.id,
          apiKeyId: ctx.apiKey.id,
          method: "POST",
          endpoint,
          statusCode: 200,
          durationMs: Date.now() - ctx.startedAt,
          ipAddress: ctx.ipAddress,
          meta: { ignored: true, reason: normalized.reason },
        })
      );
      return buildDropshipResponse(
        { platform, ignored: true, reason: normalized.reason },
        200,
        ctx.rateHeaders
      );
    }

    // Handle platform order cancellation
    if (normalized.action === "CANCEL_ORDER") {
      const existing = await prisma.order.findFirst({
        where: {
          dropshipPartnerId: ctx.partner.id,
          source: "DROPSHIP_API",
          externalOrderCode: normalized.externalOrderCode,
        },
        include: { items: true },
      });

      if (!existing || existing.status !== "PENDING") {
        return buildDropshipResponse(
          {
            platform,
            action: "CANCEL_SKIPPED",
            externalOrderCode: normalized.externalOrderCode,
            reason: !existing
              ? "Không tìm thấy đơn trên LyePet"
              : `Đơn đang ở trạng thái ${existing.status}`,
          },
          200,
          ctx.rateHeaders
        );
      }

      let timeline: Array<Record<string, unknown>> = [];
      try {
        const parsed = JSON.parse(existing.timelineJson || "[]");
        if (Array.isArray(parsed)) timeline = parsed;
      } catch {
        timeline = [];
      }
      timeline.push({
        at: new Date().toISOString(),
        status: "CANCELLED",
        title: `Tự động hủy qua Adapter ${platform.toUpperCase()}`,
        note: normalized.reason,
        actor: `Adapter ${platform.toUpperCase()} (${ctx.partner.code})`,
      });

      const cancelResult = await prisma.$transaction(async (tx) => {
        const upd = await tx.order.updateMany({
          where: { id: existing.id, status: "PENDING" },
          data: { status: "CANCELLED", timelineJson: JSON.stringify(timeline) },
        });
        if (upd.count === 0) return null;

        const restored: Array<{
          sku: string;
          stockQty: number;
          stockStatus: string;
          wholesalePrice: number;
        }> = [];
        for (const item of existing.items) {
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
          if (row) restored.push(row);
        }

        const p = await tx.dropshipPartner.update({
          where: { id: ctx.partner.id },
          data: {
            debtBalance: { decrement: existing.totalAmount },
            totalOrderedAmount: { decrement: existing.totalAmount },
          },
          select: { debtBalance: true },
        });
        await tx.dropshipDebtLedger.create({
          data: {
            partnerId: ctx.partner.id,
            orderId: existing.id,
            type: "ORDER_CANCEL_REFUND",
            amount: -existing.totalAmount,
            balanceAfter: p.debtBalance,
            referenceCode: existing.orderCode,
            note: `Hoàn công nợ do hủy đơn từ ${platform.toUpperCase()} (${normalized.externalOrderCode})`,
          },
        });
        return { restored };
      });

      if (cancelResult) {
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
            meta: { action: "CANCEL_ORDER", orderCode: existing.orderCode },
          });
          await broadcastInventoryWebhook(cancelResult.restored);
        });
      }

      return buildDropshipResponse(
        {
          platform,
          action: "CANCELLED",
          orderCode: existing.orderCode,
          externalOrderCode: existing.externalOrderCode,
        },
        200,
        ctx.rateHeaders
      );
    }

    // CREATE_ORDER flow
    const d = normalized.order;

    // Duplicate externalOrderCode check: return 200 (idempotent for platform webhooks!)
    const existingOrder = await prisma.order.findFirst({
      where: {
        dropshipPartnerId: ctx.partner.id,
        externalOrderCode: d.externalOrderCode,
      },
      select: { id: true, orderCode: true, status: true, trackingCode: true },
    });
    if (existingOrder) {
      // If platform sends updated trackingCode / label on orderUpdate, update safely!
      if (
        (d.trackingCode && d.trackingCode !== existingOrder.trackingCode) ||
        (d.shippingLabelUrl && isSafeExternalHttpsUrl(d.shippingLabelUrl))
      ) {
        await prisma.order.update({
          where: { id: existingOrder.id },
          data: {
            ...(d.trackingCode ? { trackingCode: d.trackingCode } : {}),
            ...(d.carrierName ? { carrierName: d.carrierName } : {}),
            ...(d.shippingLabelUrl && isSafeExternalHttpsUrl(d.shippingLabelUrl)
              ? { shippingLabelUrl: d.shippingLabelUrl }
              : {}),
          },
        });
      }
      return buildDropshipResponse(
        {
          platform,
          alreadyExists: true,
          orderCode: existingOrder.orderCode,
          externalOrderCode: d.externalOrderCode,
          status: existingOrder.status,
        },
        200,
        ctx.rateHeaders
      );
    }

    // Resolve external SKU -> LyePet SKU via DropshipSkuMapping
    const rawExternalSkus = Array.from(
      new Set(d.items.map((i) => i.sku.trim().toUpperCase()))
    );
    const mappings = await prisma.dropshipSkuMapping.findMany({
      where: {
        partnerId: ctx.partner.id,
        platform: { in: [platform, "ALL"] },
        externalSku: { in: rawExternalSkus },
      },
    });
    const skuMap = new Map<string, string>();
    // Apply ALL first, then platform-specific overrides
    for (const m of mappings.filter((x) => x.platform === "ALL")) {
      skuMap.set(m.externalSku.toUpperCase(), m.lyepetSku.toUpperCase());
    }
    for (const m of mappings.filter((x) => x.platform === platform)) {
      skuMap.set(m.externalSku.toUpperCase(), m.lyepetSku.toUpperCase());
    }

    // Aggregate mapped SKUs
    const aggMap = new Map<string, { sku: string; quantity: number; notes: string[] }>();
    for (const item of d.items) {
      const extUpper = item.sku.trim().toUpperCase();
      const targetSku = skuMap.get(extUpper) || extUpper;
      const prev = aggMap.get(targetSku);
      if (prev) {
        prev.quantity += item.quantity;
        if (item.note && !prev.notes.includes(item.note)) prev.notes.push(item.note);
      } else {
        aggMap.set(targetSku, {
          sku: targetSku,
          quantity: item.quantity,
          notes: item.note ? [item.note] : [],
        });
      }
    }

    const aggregatedItems = Array.from(aggMap.values());
    const dbVariants = await prisma.productVariant.findMany({
      where: {
        sku: { in: aggregatedItems.map((i) => i.sku) },
        isActive: true,
        product: { isActive: true },
      },
      include: { product: { select: { name: true, code: true, imageUrl: true } } },
    });
    const variantMap = new Map(dbVariants.map((v) => [v.sku.toUpperCase(), v]));
    const buffer = Math.max(0, ctx.partner.safetyStockBuffer || 0);

    // Filter only items belonging to LyePet catalog & track unmatched SKUs for instant visibility
    const matchedItems = aggregatedItems.filter((i) => variantMap.has(i.sku));
    const unmatchedSkus = aggregatedItems
      .filter((i) => !variantMap.has(i.sku))
      .map((i) => i.sku);
    if (matchedItems.length === 0) {
      after(() =>
        logDropshipApiCall({
          partnerId: ctx.partner.id,
          apiKeyId: ctx.apiKey.id,
          method: "POST",
          endpoint,
          statusCode: 200,
          durationMs: Date.now() - ctx.startedAt,
          ipAddress: ctx.ipAddress,
          meta: {
            ignored: true,
            reason: "NO_LYEPET_SKU_MATCHED",
            skus: rawExternalSkus.slice(0, 10),
          },
        })
      );
      return buildDropshipResponse(
        {
          platform,
          ignored: true,
          reason: "Không có SKU nào khớp với kho LyePet (bỏ qua đơn ngoài kho)",
        },
        200,
        ctx.rateHeaders
      );
    }

    const orderItemsData = matchedItems.map((reqItem) => {
      const v = variantMap.get(reqItem.sku)!;
      const tiers = parseTierPrices(v.tierPricesJson);
      const unitPrice = getEffectiveUnitPrice(v.wholesalePrice, tiers, reqItem.quantity);
      return {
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
        lineTotal: unitPrice * reqItem.quantity,
        note: reqItem.notes.join("; ").slice(0, 200),
      };
    });

    const subtotal = orderItemsData.reduce((s, i) => s + i.lineTotal, 0);
    const totalAmount = subtotal;
    const orderCode = generateOrderCode();
    const safeLabelUrl =
      d.shippingLabelUrl && isSafeExternalHttpsUrl(d.shippingLabelUrl)
        ? d.shippingLabelUrl
        : "";

    const unmatchedWarning =
      unmatchedSkus.length > 0
        ? `⚠️ SKU chưa khớp kho LyePet (đã bỏ qua): ${unmatchedSkus.join(", ")}`
        : "";
    const mergedNote = [d.note, unmatchedWarning].filter(Boolean).join(" | ").slice(0, 500);

    const timeline = [
      {
        at: new Date().toISOString(),
        status: "PENDING",
        title: `Đơn Dropship từ ${platform.toUpperCase()} (${ctx.partner.name})`,
        note: `Mã đơn ${platform.toUpperCase()}: ${d.externalOrderCode}${d.trackingCode ? ` · Vận đơn: ${d.trackingCode}` : ""}${unmatchedWarning ? ` · ${unmatchedWarning}` : ""}`,
        actor: `Adapter ${platform.toUpperCase()} (${ctx.partner.code})`,
      },
    ];

    const txResult = await prisma.$transaction(async (tx) => {
      // Single atomic conditional SQL update for creditLimit + debtBalance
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
          throw new AdapterCreditError("Tài khoản đối tác đang bị tạm khóa");
        }
        throw new AdapterCreditError(
          `Vượt hạn mức công nợ (${cur.creditLimit.toLocaleString("vi-VN")}đ)`
        );
      }
      const newDebtBalance = Number(creditRows[0].debtBalance);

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
          throw new AdapterStockError(
            item.sku,
            Math.max(0, (cur?.stockQty ?? 0) - buffer),
            `SKU '${item.sku}' không đủ tồn kho`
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
          shippingLabelUrl: safeLabelUrl,
          note: mergedNote,
          subtotal,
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
      });

      await tx.dropshipDebtLedger.create({
        data: {
          partnerId: ctx.partner.id,
          orderId: createdOrder.id,
          type: "ORDER_CHARGE",
          amount: totalAmount,
          balanceAfter: newDebtBalance,
          referenceCode: orderCode,
          note: `Ghi nợ đơn ${platform.toUpperCase()} ${orderCode} (${d.externalOrderCode})`,
        },
      });

      return { createdOrder, updatedVariants, newDebtBalance };
    });

    invalidateCatalogCache();
    const totalQty = orderItemsData.reduce((s, i) => s + i.quantity, 0);

    after(async () => {
      await logDropshipApiCall({
        partnerId: ctx.partner.id,
        apiKeyId: ctx.apiKey.id,
        method: "POST",
        endpoint,
        statusCode: 201,
        durationMs: Date.now() - ctx.startedAt,
        ipAddress: ctx.ipAddress,
        meta: {
          platform,
          orderCode: txResult.createdOrder.orderCode,
          externalOrderCode: d.externalOrderCode,
          totalAmount,
          ...(unmatchedSkus.length > 0 ? { unmatchedSkus } : {}),
        },
      });

      await notifyNewOrderTelegram({
        orderCode: txResult.createdOrder.orderCode,
        customerName: d.recipientName,
        shopName: `[${platform.toUpperCase()}] ${ctx.partner.name}`,
        phone: ctx.partner.zaloPhone || d.recipientPhone,
        totalAmount,
        itemCount: totalQty,
        ownerAdminId: ctx.partner.ownerAdminId,
        ownerAdminTag: ctx.partner.ownerAdminTag,
      }).catch(() => {});

      const lowStock = txResult.updatedVariants
        .filter((v) => v.stockQty < 10)
        .map((v) => ({
          sku: v.sku,
          productName:
            orderItemsData.find((x) => x.sku === v.sku)?.productName || v.sku,
          stockQty: v.stockQty,
        }));
      if (lowStock.length > 0) {
        await notifyLowStockTelegram(lowStock).catch(() => {});
      }

      await broadcastInventoryWebhook(txResult.updatedVariants);
    });

    return buildDropshipResponse(
      {
        platform,
        orderCode: txResult.createdOrder.orderCode,
        externalOrderCode: d.externalOrderCode,
        status: "PENDING",
        totalAmount,
        debtBalanceAfter: txResult.newDebtBalance,
        matchedItems: orderItemsData.length,
        ...(unmatchedSkus.length > 0 ? { unmatchedSkus } : {}),
      },
      201,
      ctx.rateHeaders
    );
  } catch (err) {
    if (err instanceof AdapterStockError) {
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
    if (err instanceof AdapterCreditError) {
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
    console.error(`POST ${endpoint} error:`, err);
    return buildDropshipError(
      "INTERNAL_ERROR",
      "Lỗi xử lý Adapter Webhook",
      500,
      undefined,
      ctx.rateHeaders
    );
  }
}
