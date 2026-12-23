import { after } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  authenticateDropshipRequest,
  buildDropshipError,
  buildDropshipResponse,
  logDropshipApiCall,
} from "@/lib/dropship";
import { parseTierPrices } from "@/lib/text";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const endpoint = "/api/v1/dropship/inventory";
  const auth = await authenticateDropshipRequest(request, "inventory:read", endpoint);
  if (auth.response) return auth.response;
  const { ctx } = auth;

  try {
    const url = new URL(request.url);
    const skusParam = (url.searchParams.get("skus") || "").trim();
    const updatedSinceRaw = (url.searchParams.get("updatedSince") || "").trim();
    const cursor = (url.searchParams.get("cursor") || "").trim();
    const inStockOnly = url.searchParams.get("inStockOnly") === "1";
    const limit = Math.min(
      200,
      Math.max(1, parseInt(url.searchParams.get("limit") || "100", 10) || 100)
    );

    const where: Prisma.ProductVariantWhereInput = {
      isActive: true,
      product: { isActive: true },
    };

    let skuList: string[] = [];
    if (skusParam) {
      skuList = Array.from(
        new Set(
          skusParam
            .split(",")
            .map((s) => s.trim().toUpperCase())
            .filter(Boolean)
        )
      ).slice(0, 200);
      if (skuList.length > 0) {
        where.sku = { in: skuList };
      }
    }

    if (updatedSinceRaw) {
      const since = new Date(updatedSinceRaw);
      if (Number.isNaN(since.getTime())) {
        return buildDropshipError(
          "INVALID_PARAM",
          "Tham số updatedSince không đúng định dạng ISO-8601",
          400,
          undefined,
          ctx.rateHeaders
        );
      }
      where.product = { isActive: true, updatedAt: { gte: since } };
    }

    const buffer = Math.max(0, ctx.partner.safetyStockBuffer || 0);
    if (inStockOnly) {
      where.stockQty = { gt: buffer };
    }

    const rows = await prisma.productVariant.findMany({
      where,
      select: {
        id: true,
        sku: true,
        variantName: true,
        color: true,
        size: true,
        wholesalePrice: true,
        tierPricesJson: true,
        stockQty: true,
        stockStatus: true,
        isActive: true,
        product: {
          select: {
            code: true,
            name: true,
            updatedAt: true,
          },
        },
      },
      orderBy: { id: "asc" },
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: limit + 1,
    });

    const hasMore = rows.length > limit;
    const sliced = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore ? sliced[sliced.length - 1]?.id ?? null : null;

    const items = sliced.map((v) => {
      const availableQty = Math.max(0, v.stockQty - buffer);
      const effectiveStatus =
        availableQty <= 0
          ? "OUT_OF_STOCK"
          : availableQty <= 10
            ? "LOW_STOCK"
            : "IN_STOCK";
      return {
        sku: v.sku,
        productCode: v.product.code,
        productName: v.product.name,
        variantName: v.variantName,
        color: v.color,
        size: v.size,
        availableQty,
        stockStatus: effectiveStatus,
        unitPrice: v.wholesalePrice,
        tierPrices: parseTierPrices(v.tierPricesJson),
        currency: "VND",
        updatedAt: v.product.updatedAt.toISOString(),
      };
    });

    const durationMs = Date.now() - ctx.startedAt;
    after(() =>
      logDropshipApiCall({
        partnerId: ctx.partner.id,
        apiKeyId: ctx.apiKey.id,
        method: "GET",
        endpoint,
        statusCode: 200,
        durationMs,
        ipAddress: ctx.ipAddress,
        meta: {
          returned: items.length,
          requestedSkus: skuList.length || undefined,
        },
      })
    );

    return buildDropshipResponse(
      {
        items,
        pagination: {
          limit,
          hasMore,
          nextCursor,
        },
      },
      200,
      ctx.rateHeaders
    );
  } catch (err) {
    console.error("GET /api/v1/dropship/inventory error:", err);
    after(() =>
      logDropshipApiCall({
        partnerId: ctx.partner.id,
        apiKeyId: ctx.apiKey.id,
        method: "GET",
        endpoint,
        statusCode: 500,
        errorCode: "INTERNAL_ERROR",
        durationMs: Date.now() - ctx.startedAt,
        ipAddress: ctx.ipAddress,
      })
    );
    return buildDropshipError(
      "INTERNAL_ERROR",
      "Không thể truy vấn tồn kho thời gian thực",
      500,
      undefined,
      ctx.rateHeaders
    );
  }
}
