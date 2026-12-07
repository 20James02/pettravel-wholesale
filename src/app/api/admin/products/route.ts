import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { isSafeMediaUrl, sanitizeProductForRole } from "@/lib/security";
import { normalizeVietnamese } from "@/lib/text";
import { invalidateCatalogCache } from "@/lib/catalog";
import { prewarmAllLocales } from "@/lib/i18n/translator";

const variantInputSchema = z.object({
  sku: z.string().trim().min(1).max(60),
  color: z.string().trim().max(60).optional().default("Mặc định"),
  size: z.string().trim().max(60).optional().default("Tiêu chuẩn"),
  dimensions: z.string().trim().max(120).optional().default(""),
  imageUrl: z.string().max(500).optional().default(""),
  packUnit: z.string().trim().min(1).max(30).optional().default("Cái"),
  packSize: z.number().int().positive().max(1000).optional().default(1),
  moq: z.number().int().positive().max(10000).optional().default(1),
  wholesalePrice: z.number().int().positive(),
  stockQty: z.number().int().min(0).default(30),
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

const createProductSchema = z.object({
  code: z.string().trim().min(2).max(30),
  name: z.string().trim().min(2).max(200),
  categoryId: z.string().min(1),
  description: z.string().max(3000).optional().default(""),
  dimensions: z.string().max(200).optional().default(""),
  stockNote: z.string().max(200).optional().default(""),
  tags: z.string().max(150).optional().default(""),
  isActive: z.boolean().optional().default(true),
  imageUrl: z.string().max(500).optional().default(""),
  images: z.array(z.string().max(500)).max(20).optional(),
  // Optional full variants list (from new /admin/products/new page)
  variants: z.array(variantInputSchema).min(1).max(100).optional(),
  // Legacy quick-create fields (backward compatible)
  colorsRaw: z.string().max(300).optional().default(""),
  sizesRaw: z.string().max(200).optional().default("Tiêu chuẩn"),
  wholesalePrice: z.number().int().positive().optional(),
  stockQty: z.number().int().min(0).optional().default(30),
});

function slugifySimple(text: string): string {
  return normalizeVietnamese(text)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function autoStockStatus(qty: number, explicit?: string): string {
  if (explicit === "INCOMING") return "INCOMING";
  if (qty <= 0) return "OUT_OF_STOCK";
  if (qty <= 10) return "LOW_STOCK";
  return explicit === "OUT_OF_STOCK" || explicit === "LOW_STOCK"
    ? "IN_STOCK"
    : explicit || "IN_STOCK";
}

export async function POST(request: Request) {
  try {
    const auth = await requireAdminPermission("products:manage");
    if (auth.response) return auth.response;

    const body = await request.json();
    const parsed = createProductSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Thông tin sản phẩm chưa đầy đủ hoặc không hợp lệ",
        },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const allImages = Array.from(
      new Set(
        [d.imageUrl, ...(d.images || [])]
          .map((u) => (u || "").trim())
          .filter(Boolean)
      )
    );

    if (allImages.some((u) => !isSafeMediaUrl(u))) {
      return NextResponse.json(
        { error: "Đường dẫn ảnh sản phẩm không hợp lệ" },
        { status: 400 }
      );
    }
    if (d.variants?.some((v) => v.imageUrl && !isSafeMediaUrl(v.imageUrl))) {
      return NextResponse.json(
        { error: "Đường dẫn ảnh phân loại không hợp lệ" },
        { status: 400 }
      );
    }

    const primaryImage = allImages[0] || "/catalog-images/s01-1.webp";
    const imagesJson = JSON.stringify(allImages.length > 0 ? allImages : [primaryImage]);

    const code = d.code.trim().toUpperCase();
    const name = d.name.trim();
    const description = d.description.trim() || name;
    const dimensions = d.dimensions.trim();

    let brand = await prisma.brand.findFirst();
    if (!brand) {
      brand = await prisma.brand.create({
        data: { name: "LyePet WholeSale", slug: "pt-pet" },
      });
    }

    const baseSlug = `${slugifySimple(code)}-${slugifySimple(name).slice(0, 48)}`;
    const existingSlug = await prisma.product.findUnique({ where: { slug: baseSlug } });
    const slug = existingSlug ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;

    let variantsToCreate: Array<{
      sku: string;
      variantName: string;
      color: string;
      size: string;
      dimensions: string;
      imageUrl: string;
      packUnit: string;
      packSize: number;
      moq: number;
      wholesalePrice: number;
      tierPricesJson: string;
      stockQty: number;
      stockStatus: string;
      isActive: boolean;
    }> = [];

    if (d.variants && d.variants.length > 0) {
      const seenSkus = new Set<string>();
      for (const v of d.variants) {
        const cleanSku = v.sku.trim().toUpperCase();
        if (seenSkus.has(cleanSku)) {
          return NextResponse.json(
            { error: `Mã SKU bị trùng lặp: ${cleanSku}` },
            { status: 400 }
          );
        }
        seenSkus.add(cleanSku);

        const color = v.color.trim() || "Mặc định";
        const size = v.size.trim() || "Tiêu chuẩn";
        const sortedTiers = [...(v.tierPrices || [])].sort((a, b) => a.minQty - b.minQty);

        variantsToCreate.push({
          sku: cleanSku,
          variantName:
            color !== "Mặc định" && size !== "Tiêu chuẩn"
              ? `${size} - ${color}`
              : color !== "Mặc định"
                ? color
                : size,
          color,
          size,
          dimensions: v.dimensions.trim() || dimensions,
          imageUrl: v.imageUrl.trim() || primaryImage,
          packUnit: v.packUnit.trim() || "Cái",
          packSize: v.packSize || 1,
          moq: v.moq || 1,
          wholesalePrice: v.wholesalePrice,
          tierPricesJson: JSON.stringify(sortedTiers),
          stockQty: v.stockQty,
          stockStatus: autoStockStatus(v.stockQty, v.stockStatus),
          isActive: true,
        });
      }
    } else {
      // Backward compatible matrix generation
      if (!d.wholesalePrice) {
        return NextResponse.json(
          { error: "Vui lòng nhập giá sỉ hoặc thêm ít nhất 1 phân loại" },
          { status: 400 }
        );
      }
      const colors = d.colorsRaw
        .split(/[,/–—]/)
        .map((s) => s.trim())
        .filter(Boolean);
      const colorList = colors.length > 0 ? colors : ["Mặc định"];
      const sizes = d.sizesRaw
        .split(/[,/]/)
        .map((s) => s.trim())
        .filter(Boolean);
      const sizeList = sizes.length > 0 ? sizes : ["Tiêu chuẩn"];

      for (const sz of sizeList) {
        for (const cl of colorList) {
          const szSlug = slugifySimple(sz).toUpperCase().slice(0, 6);
          const clSlug = slugifySimple(cl).toUpperCase().slice(0, 6);
          let sku = code;
          if (sizeList.length > 1 && szSlug) sku += `-${szSlug}`;
          if (colorList.length > 1 && clSlug) sku += `-${clSlug}`;
          const existingSku = await prisma.productVariant.findUnique({ where: { sku } });
          if (existingSku) sku = `${sku}-${Date.now().toString().slice(-3)}`;

          variantsToCreate.push({
            sku,
            variantName:
              cl !== "Mặc định" && sz !== "Tiêu chuẩn"
                ? `${sz} - ${cl}`
                : cl !== "Mặc định"
                  ? cl
                  : sz,
            color: cl,
            size: sz,
            dimensions,
            imageUrl: primaryImage,
            packUnit: "Cái",
            packSize: 1,
            moq: 1,
            wholesalePrice: d.wholesalePrice,
            tierPricesJson: "[]",
            stockQty: d.stockQty,
            stockStatus: autoStockStatus(d.stockQty),
            isActive: true,
          });
        }
      }
    }

    // Check SKU conflicts in DB before creating
    const existingSkus = await prisma.productVariant.findMany({
      where: { sku: { in: variantsToCreate.map((v) => v.sku) } },
      select: { sku: true },
    });
    if (existingSkus.length > 0) {
      return NextResponse.json(
        {
          error: `Mã SKU đã tồn tại trong hệ thống: ${existingSkus.map((s) => s.sku).join(", ")}`,
        },
        { status: 409 }
      );
    }

    const uniqueColors = Array.from(
      new Set(variantsToCreate.map((v) => v.color).filter((c) => c && c !== "Mặc định"))
    );

    const searchText = normalizeVietnamese(
      [
        code,
        name,
        description,
        uniqueColors.join(" "),
        dimensions,
        ...variantsToCreate.map((v) => `${v.sku} ${v.color} ${v.size}`),
      ].join(" ")
    );

    const created = await prisma.product.create({
      data: {
        code,
        name,
        slug,
        searchText,
        description,
        imageUrl: primaryImage,
        imagesJson,
        colors: uniqueColors.join(", "),
        dimensions,
        stockNote: d.stockNote.trim(),
        tags: d.tags.trim(),
        isActive: d.isActive,
        categoryId: d.categoryId,
        brandId: brand.id,
        variants: {
          create: variantsToCreate,
        },
      },
      include: {
        category: true,
        variants: true,
      },
    });

    invalidateCatalogCache();
    revalidatePath("/", "layout");
    await prewarmAllLocales([
      name,
      description,
      dimensions,
      d.stockNote.trim(),
      created.category.name,
      ...variantsToCreate.flatMap((v) => [
        v.color,
        v.size,
        v.packUnit,
        v.dimensions,
      ]),
    ]);

    return NextResponse.json(
      { product: sanitizeProductForRole(created, auth.user.role) },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/admin/products error:", err);
    return NextResponse.json(
      { error: "Không thể tạo sản phẩm mới" },
      { status: 500 }
    );
  }
}
