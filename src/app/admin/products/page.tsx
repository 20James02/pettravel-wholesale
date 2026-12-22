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
  const loadVariantsEagerly = Boolean(sp.stock);

  const [variants, totalVariantCount, products, variantStats, categories, tags] =
    await Promise.all([
      loadVariantsEagerly
        ? prisma.productVariant.findMany({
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
          })
        : Promise.resolve([]),
      prisma.productVariant.count(),
      prisma.product.findMany({
        select: {
          id: true,
          code: true,
          name: true,
          categoryId: true,
          imageUrl: true,
          tags: true,
          isActive: true,
          category: { select: { name: true } },
        },
        orderBy: [{ code: "asc" }, { name: "asc" }],
      }),
      prisma.productVariant.groupBy({
        by: ["productId"],
        where: { isActive: true },
        _sum: { stockQty: true },
        _count: { _all: true },
      }),
      prisma.category.findMany({
        include: { _count: { select: { products: true } } },
        orderBy: { sortOrder: "asc" },
      }),
      prisma.productTag.findMany({
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      }),
    ]);

  const statsMap = new Map<string, { totalStock: number; variantCount: number }>();
  for (const st of variantStats) {
    statsMap.set(st.productId, {
      totalStock: st._sum.stockQty ?? 0,
      variantCount: st._count._all,
    });
  }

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
      initialVariantCount={totalVariantCount}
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
      initialProducts={products.map((p) => {
        const st = statsMap.get(p.id);
        return {
          id: p.id,
          code: p.code,
          name: p.name,
          categoryId: p.categoryId,
          categoryName: p.category.name,
          imageUrl: p.imageUrl,
          tags: p.tags,
          isActive: p.isActive,
          variantCount: st?.variantCount ?? 0,
          totalStock: st?.totalStock ?? 0,
        };
      })}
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
