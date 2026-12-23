import { after } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  authenticateDropshipRequest,
  buildDropshipError,
  buildDropshipResponse,
  logDropshipApiCall,
} from "@/lib/dropship";
import { getEffectiveUnitPrice, parseTierPrices } from "@/lib/text";

export const dynamic = "force-dynamic";

const checkSchema = z.object({
  items: z
    .array(
      z.object({
        sku: z.string().trim().min(1).max(80),
        quantity: z.number().int().positive().max(10_000),
      })
    )
    .min(1)
    .max(100),
});

export async function POST(request: Request) {
  const endpoint = "/api/v1/dropship/inventory/check";
  const auth = await authenticateDropshipRequest(request, "inventory:read", endpoint);
  if (auth.response) return auth.response;
  const { ctx } = auth;

  try {
    const body = await request.json().catch(() => null);
    const parsed = checkSchema.safeParse(body);
    if (!parsed.success) {
      return buildDropshipError(
        "INVALID_PAYLOAD",
        parsed.error.issues[0]?.message || "Danh sách kiểm tra tồn kho không hợp lệ",
        400,
        undefined,
        ctx.rateHeaders
      );
    }

    const aggregated = new Map<string, number>();
    for (const item of parsed.data.items) {
      const sku = item.sku.toUpperCase();
      aggregated.set(sku, (aggregated.get(sku) || 0) + item.quantity);
    }

    const skus = Array.from(aggregated.keys());
    const dbVariants = await prisma.productVariant.findMany({
      where: {
        sku: { in: skus },
        isActive: true,
        product: { isActive: true },
      },
      select: {
        sku: true,
        variantName: true,
        wholesalePrice: true,
        tierPricesJson: true,
        stockQty: true,
        product: { select: { code: true, name: true } },
      },
    });
    const map = new Map(dbVariants.map((v) => [v.sku.toUpperCase(), v]));
    const buffer = Math.max(0, ctx.partner.safetyStockBuffer || 0);

    let allAvailable = true;
    let subtotal = 0;
    const missingSkus: string[] = [];

    const results = skus.map((sku) => {
      const requestedQty = aggregated.get(sku) || 0;
      const v = map.get(sku);
      if (!v) {
        allAvailable = false;
        missingSkus.push(sku);
        return {
          sku,
          found: false,
          requestedQty,
          availableQty: 0,
          sufficient: false,
          unitPrice: 0,
          lineTotal: 0,
          reason: "SKU_NOT_FOUND_OR_INACTIVE",
        };
      }
      const availableQty = Math.max(0, v.stockQty - buffer);
      const sufficient = availableQty >= requestedQty;
      if (!sufficient) {
        allAvailable = false;
        missingSkus.push(sku);
      }
      const tiers = parseTierPrices(v.tierPricesJson);
      const unitPrice = getEffectiveUnitPrice(v.wholesalePrice, tiers, requestedQty);
      const lineTotal = unitPrice * requestedQty;
      subtotal += lineTotal;
      return {
        sku: v.sku,
        productCode: v.product.code,
        productName: v.product.name,
        variantName: v.variantName,
        found: true,
        requestedQty,
        availableQty,
        sufficient,
        unitPrice,
        lineTotal,
        reason: sufficient ? null : "INSUFFICIENT_STOCK",
      };
    });

    const durationMs = Date.now() - ctx.startedAt;
    after(() =>
      logDropshipApiCall({
        partnerId: ctx.partner.id,
        apiKeyId: ctx.apiKey.id,
        method: "POST",
        endpoint,
        statusCode: 200,
        durationMs,
        ipAddress: ctx.ipAddress,
        meta: {
          skuCount: skus.length,
          allAvailable,
          insufficientCount: missingSkus.length,
        },
      })
    );

    return buildDropshipResponse(
      {
        allAvailable,
        subtotal,
        currency: "VND",
        items: results,
      },
      200,
      ctx.rateHeaders
    );
  } catch (err) {
    console.error("POST /api/v1/dropship/inventory/check error:", err);
    return buildDropshipError(
      "INTERNAL_ERROR",
      "Không thể kiểm tra tồn kho",
      500,
      undefined,
      ctx.rateHeaders
    );
  }
}
