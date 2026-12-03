import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { isSafeMediaUrl } from "@/lib/security";
import { normalizeVietnamese } from "@/lib/text";
import { prewarmAllLocales } from "@/lib/i18n/translator";

const createProductSchema = z.object({
  code: z.string().min(2).max(30),
  name: z.string().min(2).max(200),
  categoryId: z.string().min(1),
  description: z.string().max(1000).optional().default(""),
  dimensions: z.string().max(200).optional().default(""),
  colorsRaw: z.string().max(300).optional().default(""), // comma-separated
  sizesRaw: z.string().max(200).optional().default("Tiêu chuẩn"), // comma-separated
  wholesalePrice: z.number().int().positive(),
  stockQty: z.number().int().min(0).default(30),
  imageUrl: z.string().max(300).optional().default(""),
});

function slugifySimple(text: string): string {
  return normalizeVietnamese(text)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export async function POST(request: Request) {
  try {
    const auth = await requireAdminPermission("products:manage");
    if (auth.response) return auth.response;

    const body = await request.json();
    const parsed = createProductSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Thông tin sản phẩm chưa đầy đủ hoặc không hợp lệ" },
        { status: 400 }
      );
    }

    if (parsed.data.imageUrl && !isSafeMediaUrl(parsed.data.imageUrl)) {
      return NextResponse.json(
        { error: "Đường dẫn ảnh sản phẩm không hợp lệ" },
        { status: 400 }
      );
    }

    const code = parsed.data.code.trim().toUpperCase();
    const name = parsed.data.name.trim();
    const description = parsed.data.description.trim() || name;
    const dimensions = parsed.data.dimensions.trim();

    const colors = parsed.data.colorsRaw
      .split(/[,/–—]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const colorList = colors.length > 0 ? colors : ["Mặc định"];

    const sizes = parsed.data.sizesRaw
      .split(/[,/]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const sizeList = sizes.length > 0 ? sizes : ["Tiêu chuẩn"];

    let brand = await prisma.brand.findFirst();
    if (!brand) {
      brand = await prisma.brand.create({
        data: { name: "PT.PET", slug: "pt-pet" },
      });
    }

    const slug = `${slugifySimple(code)}-${slugifySimple(name).slice(0, 40)}-${Date.now().toString(36).slice(-4)}`;
    const imageUrl = parsed.data.imageUrl.trim() || "/catalog-images/s01-1.webp";

    const searchText = normalizeVietnamese(
      [code, name, description, dimensions, ...colorList, ...sizeList].join(" ")
    );

    const product = await prisma.product.create({
      data: {
        code,
        name,
        slug,
        searchText,
        description,
        imageUrl,
        imagesJson: JSON.stringify([imageUrl]),
        colors: colorList[0] === "Mặc định" ? "" : colorList.join(", "),
        dimensions,
        categoryId: parsed.data.categoryId,
        brandId: brand.id,
        tags: [
          sizeList.length > 1 ? "multisize" : "",
          colorList.length > 1 ? "multicolor" : "",
        ]
          .filter(Boolean)
          .join(","),
      },
    });

    const createdVariants = [];
    for (const sz of sizeList) {
      for (const cl of colorList) {
        const szCode = normalizeVietnamese(sz).replace(/[^a-z0-9]/g, "").toUpperCase().slice(0, 5);
        const clCode =
          cl === "Mặc định"
            ? ""
            : normalizeVietnamese(cl).replace(/[^a-z0-9]/g, "").toUpperCase().slice(0, 5);
        const sku = [code, szCode !== "TIEUC" ? szCode : "", clCode]
          .filter(Boolean)
          .join("-");
        const variantName =
          cl === "Mặc định"
            ? sz
            : sz === "Tiêu chuẩn"
            ? cl
            : `${sz} · ${cl}`;

        const v = await prisma.productVariant.create({
          data: {
            productId: product.id,
            sku: `${sku}-${Math.floor(10 + Math.random() * 89)}`,
            variantName,
            color: cl,
            size: sz,
            dimensions,
            packUnit: "Cái",
            packSize: 1,
            moq: 1,
            wholesalePrice: parsed.data.wholesalePrice,
            stockQty: parsed.data.stockQty,
            stockStatus:
              parsed.data.stockQty === 0
                ? "OUT_OF_STOCK"
                : parsed.data.stockQty < 10
                ? "LOW_STOCK"
                : "IN_STOCK",
          },
        });
        createdVariants.push(v);
      }
    }

    // Automatically pre-translate product data from Admin's single input language to all 7 ASEAN languages
    await prewarmAllLocales([name, description, ...colorList, ...sizeList]);

    return NextResponse.json(
      {
        product,
        variants: createdVariants.map((v) => ({
          id: v.id,
          sku: v.sku,
          productName: product.name,
          variantName: v.variantName,
          color: v.color,
          size: v.size,
          packUnit: v.packUnit,
          moq: v.moq,
          wholesalePrice: v.wholesalePrice,
          stockQty: v.stockQty,
          stockStatus: v.stockStatus,
        })),
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/admin/products error:", err);
    return NextResponse.json({ error: "Không thể tạo sản phẩm mới" }, { status: 500 });
  }
}
