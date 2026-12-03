import { prisma } from "@/lib/prisma";
import { AdminProductsClient } from "@/components/admin/AdminProductsClient";

export const dynamic = "force-dynamic";

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ stock?: string }>;
}) {
  const sp = await searchParams;
  const [variants, products, categories] = await Promise.all([
    prisma.productVariant.findMany({
      include: { product: { select: { name: true, imageUrl: true } } },
      orderBy: { sku: "asc" },
    }),
    prisma.product.findMany({
      include: {
        category: { select: { name: true } },
        _count: { select: { variants: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.category.findMany({
      include: { _count: { select: { products: true } } },
      orderBy: { sortOrder: "asc" },
    }),
  ]);

  return (
    <AdminProductsClient
      initialStockFilter={sp.stock || ""}
      initialVariants={variants.map((v) => ({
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
      }))}
      initialProducts={products.map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        categoryId: p.categoryId,
        categoryName: p.category.name,
        imageUrl: p.imageUrl,
        tags: p.tags,
        isActive: p.isActive,
        variantCount: p._count.variants,
      }))}
      initialCategories={categories.map((c) => ({
        id: c.id,
        name: c.name,
        slug: c.slug,
        sortOrder: c.sortOrder,
        productCount: c._count.products,
      }))}
    />
  );
}
