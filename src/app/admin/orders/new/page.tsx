import { prisma } from "@/lib/prisma";
import { requireAdminPagePermission } from "@/lib/auth";
import {
  AdminCreateOrderClient,
  type PickerCategoryItem,
  type PickerProductItem,
} from "@/components/admin/AdminCreateOrderClient";

export const dynamic = "force-dynamic";

export default async function AdminNewOrderPage() {
  await requireAdminPagePermission("orders:edit");

  const [categories, products] = await Promise.all([
    prisma.category.findMany({
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, slug: true },
    }),
    prisma.product.findMany({
      where: { isActive: true },
      select: {
        id: true,
        code: true,
        name: true,
        imageUrl: true,
        categoryId: true,
        category: { select: { name: true } },
        variants: {
          where: { isActive: true },
          select: {
            id: true,
            sku: true,
            variantName: true,
            color: true,
            size: true,
            packUnit: true,
            wholesalePrice: true,
            stockQty: true,
            stockStatus: true,
            imageUrl: true,
          },
          orderBy: [{ color: "asc" }, { size: "asc" }, { sku: "asc" }],
        },
      },
      orderBy: [{ code: "asc" }, { name: "asc" }],
    }),
  ]);

  const pickerProducts: PickerProductItem[] = products
    .filter((p) => p.variants.length > 0)
    .map((p) => {
      const totalStock = p.variants.reduce((s, v) => s + v.stockQty, 0);
      const minPrice = Math.min(...p.variants.map((v) => v.wholesalePrice));
      return {
        id: p.id,
        code: p.code,
        name: p.name,
        imageUrl: p.imageUrl,
        categoryId: p.categoryId,
        categoryName: p.category.name,
        totalStock,
        minPrice,
        variants: p.variants.map((v) => ({
          id: v.id,
          sku: v.sku,
          productCode: p.code,
          productName: p.name,
          variantName: v.variantName,
          color: v.color || "Mặc định",
          size: v.size || v.variantName || "Tiêu chuẩn",
          packUnit: v.packUnit,
          wholesalePrice: v.wholesalePrice,
          stockQty: v.stockQty,
          stockStatus: v.stockStatus,
          imageUrl: v.imageUrl || p.imageUrl,
        })),
      };
    });

  const catCountMap = new Map<string, number>();
  for (const p of pickerProducts) {
    catCountMap.set(p.categoryId, (catCountMap.get(p.categoryId) || 0) + 1);
  }

  const pickerCategories: PickerCategoryItem[] = categories
    .map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      count: catCountMap.get(c.id) || 0,
    }))
    .filter((c) => c.count > 0);

  return (
    <AdminCreateOrderClient
      categories={pickerCategories}
      products={pickerProducts}
    />
  );
}
