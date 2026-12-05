import { prisma } from "@/lib/prisma";
import { requireAdminPagePermission } from "@/lib/auth";
import { AdminProductsClient } from "@/components/admin/AdminProductsClient";

export const dynamic = "force-dynamic";

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ stock?: string }>;
}) {
  await requireAdminPagePermission("products:manage");
  const sp = await searchParams;
  const [variants, products, categories, tags] = await Promise.all([
    prisma.productVariant.findMany({
      include: { product: { select: { name: true, imageUrl: true } } },
      orderBy: { sku: "asc" },
    }),
    prisma.product.findMany({
      include: {
        category: { select: { name: true } },
        variants: { where: { isActive: true }, select: { stockQty: true } },
        _count: { select: { variants: true } },
      },
      orderBy: [{ code: "asc" }, { name: "asc" }],
    }),
    prisma.category.findMany({
      include: { _count: { select: { products: true } } },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.productTag.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
  ]);

  const tagCountMap = new Map<string, number>();
  for (const p of products) {
    for (const raw of (p.tags || "").split(",")) {
      const slug = raw.trim().toLowerCase();
      if (slug) tagCountMap.set(slug, (tagCountMap.get(slug) || 0) + 1);
    }
  }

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
        totalStock: p.variants.reduce((sum, v) => sum + v.stockQty, 0),
      }))}
      initialCategories={categories.map((c) => ({
        id: c.id,
        name: c.name,
        slug: c.slug,
        sortOrder: c.sortOrder,
        productCount: c._count.products,
      }))}
      initialTags={tags.map((t) => ({
        id: t.id,
        slug: t.slug,
        name: t.name,
        color: t.color,
        sortOrder: t.sortOrder,
        isActive: t.isActive,
        productCount: tagCountMap.get(t.slug.toLowerCase()) || 0,
      }))}
    />
  );
}
