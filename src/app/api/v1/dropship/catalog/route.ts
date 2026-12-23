import { after } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  authenticateDropshipRequest,
  buildDropshipError,
  buildDropshipResponse,
  logDropshipApiCall,
} from "@/lib/dropship";
import { normalizeVietnamese, parseTierPrices } from "@/lib/text";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const endpoint = "/api/v1/dropship/catalog";
  const auth = await authenticateDropshipRequest(request, "catalog:read", endpoint);
  if (auth.response) return auth.response;
  const { ctx } = auth;

  try {
    const url = new URL(request.url);
    const categorySlug = (url.searchParams.get("category") || "").trim();
    const search = (url.searchParams.get("search") || "").trim();
    const updatedSinceRaw = (url.searchParams.get("updatedSince") || "").trim();
    const cursor = (url.searchParams.get("cursor") || "").trim();
    const limit = Math.min(
      100,
      Math.max(1, parseInt(url.searchParams.get("limit") || "50", 10) || 50)
    );

    const where: Prisma.ProductWhereInput = { isActive: true };
    if (categorySlug) {
      where.category = { slug: categorySlug };
    }
    if (search) {
      where.searchText = { contains: normalizeVietnamese(search) };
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
      where.updatedAt = { gte: since };
    }

    const products = await prisma.product.findMany({
      where,
      select: {
        id: true,
        code: true,
        name: true,
        slug: true,
        description: true,
        imageUrl: true,
        imagesJson: true,
        dimensions: true,
        tags: true,
        updatedAt: true,
        category: { select: { name: true, slug: true } },
        variants: {
          where: { isActive: true },
          orderBy: { sku: "asc" },
          select: {
            sku: true,
            variantName: true,
            color: true,
            size: true,
            dimensions: true,
            imageUrl: true,
            packUnit: true,
            wholesalePrice: true,
            tierPricesJson: true,
            stockQty: true,
          },
        },
      },
      orderBy: { id: "asc" },
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: limit + 1,
    });

    const hasMore = products.length > limit;
    const sliced = hasMore ? products.slice(0, limit) : products;
    const nextCursor = hasMore ? sliced[sliced.length - 1]?.id ?? null : null;
    const buffer = Math.max(0, ctx.partner.safetyStockBuffer || 0);

    const items = sliced.map((p) => {
      let images: string[] = [];
      try {
        const parsed = JSON.parse(p.imagesJson || "[]");
        if (Array.isArray(parsed)) images = parsed.filter((u) => typeof u === "string");
      } catch {
        images = [];
      }
      if (p.imageUrl && !images.includes(p.imageUrl)) {
        images.unshift(p.imageUrl);
      }

      return {
        code: p.code,
        name: p.name,
        slug: p.slug,
        category: p.category,
        description: p.description,
        imageUrl: p.imageUrl,
        images,
        dimensions: p.dimensions,
        tags: (p.tags || "")
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        updatedAt: p.updatedAt.toISOString(),
        variants: p.variants.map((v) => {
          const availableQty = Math.max(0, v.stockQty - buffer);
          return {
            sku: v.sku,
            variantName: v.variantName,
            color: v.color,
            size: v.size,
            dimensions: v.dimensions || p.dimensions,
            imageUrl: v.imageUrl || p.imageUrl,
            packUnit: v.packUnit,
            unitPrice: v.wholesalePrice,
            tierPrices: parseTierPrices(v.tierPricesJson),
            availableQty,
            stockStatus:
              availableQty <= 0
                ? "OUT_OF_STOCK"
                : availableQty <= 10
                  ? "LOW_STOCK"
                  : "IN_STOCK",
          };
        }),
      };
    });

    after(() =>
      logDropshipApiCall({
        partnerId: ctx.partner.id,
        apiKeyId: ctx.apiKey.id,
        method: "GET",
        endpoint,
        statusCode: 200,
        durationMs: Date.now() - ctx.startedAt,
        ipAddress: ctx.ipAddress,
        meta: { returned: items.length },
      })
    );

    return buildDropshipResponse(
      {
        products: items,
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
    console.error("GET /api/v1/dropship/catalog error:", err);
    return buildDropshipError(
      "INTERNAL_ERROR",
      "Không thể tải danh mục sản phẩm",
      500,
      undefined,
      ctx.rateHeaders
    );
  }
}
