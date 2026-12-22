import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const auth = await requireAdminPermission("products:manage");
    if (auth.response) return auth.response;

    const variants = await prisma.productVariant.findMany({
      select: {
        id: true,
        sku: true,
        variantName: true,
        color: true,
        size: true,
        imageUrl: true,
        packUnit: true,
        moq: true,
        wholesalePrice: true,
        tierPricesJson: true,
        stockQty: true,
        stockStatus: true,
        product: { select: { name: true, imageUrl: true } },
      },
      orderBy: { sku: "asc" },
    });

    return NextResponse.json({
      variants: variants.map((v) => ({
        id: v.id,
        sku: v.sku,
        productName: v.product.name,
        variantName: v.variantName,
        color: v.color,
        size: v.size,
        imageUrl: v.imageUrl || v.product.imageUrl,
        packUnit: v.packUnit,
        moq: v.moq,
        wholesalePrice: v.wholesalePrice,
        tierPricesJson: v.tierPricesJson,
        stockQty: v.stockQty,
        stockStatus: v.stockStatus,
      })),
    });
  } catch (err) {
    console.error("GET /api/admin/variants error:", err);
    return NextResponse.json(
      { error: "Không thể tải danh sách phân loại SKU" },
      { status: 500 }
    );
  }
}
