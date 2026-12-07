import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { isSafeMediaUrl, sanitizeProductForRole } from "@/lib/security";
import { normalizeVietnamese } from "@/lib/text";
import { invalidateCatalogCache } from "@/lib/catalog";
import { prewarmAllLocales } from "@/lib/i18n/translator";

const variantUpsertSchema = z.object({
  id: z.string().optional(),
  sku: z.string().trim().min(1).max(60),
  color: z.string().trim().max(60).optional().default("Mặc định"),
  size: z.string().trim().max(60).optional().default("Tiêu chuẩn"),
  dimensions: z.string().trim().max(120).optional().default(""),
  imageUrl: z.string().max(500).optional().default(""),
  packUnit: z.string().trim().min(1).max(30).optional().default("Cái"),
  packSize: z.number().int().positive().max(1000).optional().default(1),
  moq: z.number().int().positive().max(10000).optional().default(1),
  wholesalePrice: z.number().int().positive().max(500_000_000),
  stockQty: z.number().int().min(0).max(1_000_000).optional(),
  stockStatus: z
    .enum(["IN_STOCK", "LOW_STOCK", "OUT_OF_STOCK", "INCOMING"])
    .optional(),
  tierPrices: z
    .array(
      z.object({
        minQty: z.number().int().positive(),
        price: z.number().int().positive(),
      })
    )
    .max(10)
    .optional()
    .default([]),
});

const patchProductSchema = z.object({
  code: z.string().trim().min(2).max(30).optional(),
  name: z.string().trim().min(2).max(200).optional(),
  categoryId: z.string().min(1).optional(),
  tags: z.string().max(150).optional(),
  description: z.string().max(3000).optional(),
  dimensions: z.string().max(200).optional(),
  stockNote: z.string().max(200).optional(),
  imageUrl: z.string().max(500).optional(),
  images: z.array(z.string().max(500)).max(20).optional(),
  isActive: z.boolean().optional(),
  variants: z.array(variantUpsertSchema).min(1).max(100).optional(),
});

function autoStockStatus(qty: number, explicit?: string): string {
  if (explicit === "INCOMING") return "INCOMING";
  if (qty <= 0) return "OUT_OF_STOCK";
  if (qty < 10) return "LOW_STOCK";
  return explicit || "IN_STOCK";
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminPermission("products:manage");
  if (auth.response) return auth.response;

  const { id } = await context.params;
  const product = await prisma.product.findUnique({
    where: { id },
    include: {
      category: true,
      variants: {
        where: { isActive: true },
        orderBy: { sku: "asc" },
      },
    },
  });

  if (!product) {
    return NextResponse.json({ error: "Không tìm thấy sản phẩm" }, { status: 404 });
  }

  return NextResponse.json({
    product: sanitizeProductForRole(product, auth.user.role),
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdminPermission("products:manage");
    if (auth.response) return auth.response;

    const { id } = await context.params;
    const existing = await prisma.product.findUnique({
      where: { id },
      include: { variants: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Không tìm thấy sản phẩm" }, { status: 404 });
    }

    const body = await request.json();
    const parsed = patchProductSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || "Dữ liệu sản phẩm không hợp lệ",
        },
        { status: 400 }
      );
    }

    const d = parsed.data;
    if (d.imageUrl !== undefined && !isSafeMediaUrl(d.imageUrl)) {
      return NextResponse.json(
        { error: "Đường dẫn ảnh sản phẩm không hợp lệ" },
        { status: 400 }
      );
    }
    if (d.images && d.images.some((u) => !isSafeMediaUrl(u))) {
      return NextResponse.json(
        { error: "Đường dẫn ảnh phụ không hợp lệ" },
        { status: 400 }
      );
    }
    if (d.variants && d.variants.some((v) => v.imageUrl && !isSafeMediaUrl(v.imageUrl))) {
      return NextResponse.json(
        { error: "Đường dẫn ảnh phân loại không hợp lệ" },
        { status: 400 }
      );
    }

    const nextImageUrl = d.imageUrl !== undefined ? d.imageUrl.trim() : existing.imageUrl;
    let nextImagesJson = existing.imagesJson;
    if (d.images !== undefined) {
      const merged = Array.from(
        new Set([nextImageUrl, ...d.images].map((u) => u.trim()).filter(Boolean))
      );
      nextImagesJson = JSON.stringify(merged.length > 0 ? merged : [nextImageUrl]);
    }

    const updated = await prisma.$transaction(async (tx) => {
      let nextColors = existing.colors;

      if (d.variants) {
        const seenSkus = new Set<string>();
        const incomingIds = new Set<string>();
        for (const v of d.variants) {
          const cleanSku = v.sku.trim().toUpperCase();
          if (seenSkus.has(cleanSku)) {
            throw new Error(`Mã SKU bị trùng lặp: ${cleanSku}`);
          }
          seenSkus.add(cleanSku);
          if (v.id) incomingIds.add(v.id);
        }

        // Deactivate or delete removed variants
        const toRemove = existing.variants.filter(
          (ev) => ev.isActive && !incomingIds.has(ev.id)
        );
        for (const rem of toRemove) {
          const usedCount = await tx.orderItem.count({
            where: { variantId: rem.id },
          });
          if (usedCount === 0) {
            await tx.productVariant.delete({ where: { id: rem.id } });
          } else {
            await tx.productVariant.update({
              where: { id: rem.id },
              data: { isActive: false },
            });
          }
        }

        // Update existing or create new variants
        for (const v of d.variants) {
          const cleanSku = v.sku.trim().toUpperCase();
          const color = v.color.trim() || "Mặc định";
          const size = v.size.trim() || "Tiêu chuẩn";
          const variantName =
            color !== "Mặc định" && size !== "Tiêu chuẩn"
              ? `${size} - ${color}`
              : color !== "Mặc định"
                ? color
                : size;
          const sortedTiers = [...(v.tierPrices || [])].sort(
            (a, b) => a.minQty - b.minQty
          );

          const matchedExisting = v.id
            ? existing.variants.find((ev) => ev.id === v.id)
            : existing.variants.find(
                (ev) => ev.sku.toUpperCase() === cleanSku
              );
          const effectiveQty =
            v.stockQty !== undefined
              ? v.stockQty
              : matchedExisting
                ? matchedExisting.stockQty
                : 0;

          const basePayload = {
            sku: cleanSku,
            variantName,
            color,
            size,
            dimensions: v.dimensions.trim() || d.dimensions || existing.dimensions,
            imageUrl: v.imageUrl.trim() || nextImageUrl,
            packUnit: v.packUnit.trim() || "Cái",
            packSize: v.packSize || 1,
            moq: v.moq || 1,
            wholesalePrice: v.wholesalePrice,
            tierPricesJson: JSON.stringify(sortedTiers),
            isActive: true,
          };

          if (matchedExisting) {
            await tx.productVariant.update({
              where: { id: matchedExisting.id },
              data: {
                ...basePayload,
                ...(v.stockQty !== undefined
                  ? {
                      stockQty: effectiveQty,
                      stockStatus: autoStockStatus(effectiveQty, v.stockStatus),
                    }
                  : v.stockStatus === "INCOMING"
                    ? { stockStatus: "INCOMING" }
                    : {}),
              },
            });
          } else {
            await tx.productVariant.create({
              data: {
                productId: id,
                ...basePayload,
                stockQty: effectiveQty,
                stockStatus: autoStockStatus(effectiveQty, v.stockStatus),
              },
            });
          }
        }

        const uniqueColors = Array.from(
          new Set(
            d.variants
              .map((v) => v.color.trim())
              .filter((c) => c && c !== "Mặc định")
          )
        );
        nextColors = uniqueColors.join(", ");
      }

      const nextCode = d.code ? d.code.trim().toUpperCase() : existing.code;
      const nextName = d.name ?? existing.name;
      const nextDesc = d.description ?? existing.description;
      const nextDims = d.dimensions ?? existing.dimensions;

      const activeVariants = await tx.productVariant.findMany({
        where: { productId: id, isActive: true },
        select: { sku: true, color: true, size: true },
      });
      const searchText = normalizeVietnamese(
        [
          nextCode,
          nextName,
          nextDesc,
          nextColors,
          nextDims,
          ...activeVariants.map((v) => `${v.sku} ${v.color} ${v.size}`),
        ].join(" ")
      );

      return tx.product.update({
        where: { id },
        data: {
          code: nextCode,
          name: nextName,
          searchText,
          ...(d.categoryId !== undefined ? { categoryId: d.categoryId } : {}),
          ...(d.tags !== undefined ? { tags: d.tags } : {}),
          ...(d.description !== undefined ? { description: d.description } : {}),
          ...(d.dimensions !== undefined ? { dimensions: d.dimensions } : {}),
          ...(d.stockNote !== undefined ? { stockNote: d.stockNote } : {}),
          imageUrl: nextImageUrl,
          imagesJson: nextImagesJson,
          colors: nextColors,
          ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
        },
        include: {
          category: true,
          variants: { where: { isActive: true }, orderBy: { sku: "asc" } },
        },
      });
    });

    invalidateCatalogCache();
    revalidatePath("/", "layout");
    await prewarmAllLocales([
      updated.name,
      updated.description,
      updated.dimensions,
      updated.stockNote,
      updated.category.name,
      ...updated.variants.flatMap((v) => [
        v.color,
        v.size,
        v.packUnit,
        v.dimensions,
      ]),
    ]);
    return NextResponse.json({
      product: sanitizeProductForRole(updated, auth.user.role),
    });
  } catch (err) {
    console.error("PATCH /api/admin/products/[id] error:", err);
    const rawMsg = err instanceof Error ? err.message : "";
    const isP2002 = rawMsg.includes("Unique constraint");
    return NextResponse.json(
      {
        error: isP2002
          ? "Mã sản phẩm hoặc mã SKU đã tồn tại trên sản phẩm khác"
          : "Không thể cập nhật sản phẩm",
      },
      { status: isP2002 ? 409 : 400 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdminPermission("products:manage");
    if (auth.response) return auth.response;

    const { id } = await context.params;
    const existing = await prisma.product.findUnique({
      where: { id },
      include: { variants: { select: { id: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: "Không tìm thấy sản phẩm" }, { status: 404 });
    }

    const variantIds = existing.variants.map((v) => v.id);
    const linkedOrdersCount =
      variantIds.length > 0
        ? await prisma.orderItem.count({
            where: { variantId: { in: variantIds } },
          })
        : 0;

    if (linkedOrdersCount === 0) {
      await prisma.product.delete({ where: { id } });
      invalidateCatalogCache();
      revalidatePath("/", "layout");
      return NextResponse.json({
        ok: true,
        deletedType: "HARD",
        message: `Đã xóa vĩnh viễn sản phẩm ${existing.code}.`,
      });
    }

    // Preserve historical order integrity -> archive product & variants
    await prisma.$transaction([
      prisma.product.update({
        where: { id },
        data: { isActive: false },
      }),
      prisma.productVariant.updateMany({
        where: { productId: id },
        data: { isActive: false },
      }),
    ]);

    invalidateCatalogCache();
    revalidatePath("/", "layout");
    return NextResponse.json({
      ok: true,
      deletedType: "ARCHIVED",
      message: `Sản phẩm ${existing.code} đã có lịch sử đơn hàng nên đã được ẩn hoàn toàn khỏi bảng giá sỉ.`,
    });
  } catch (err) {
    console.error("DELETE /api/admin/products/[id] error:", err);
    return NextResponse.json(
      { error: "Không thể xóa sản phẩm" },
      { status: 500 }
    );
  }
}
