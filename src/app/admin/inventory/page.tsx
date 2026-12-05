import { prisma } from "@/lib/prisma";
import { requireAdminPagePermission } from "@/lib/auth";
import { AdminInventoryClient } from "@/components/admin/AdminInventoryClient";

export const dynamic = "force-dynamic";

export default async function AdminInventoryPage() {
  const user = await requireAdminPagePermission("products:manage");
  const isSuperAdmin = user.role === "ADMIN";
  const [variants, categories] = await Promise.all([
    prisma.productVariant.findMany({
      where: { isActive: true, product: { isActive: true } },
      include: {
        product: {
          select: {
            id: true,
            code: true,
            name: true,
            imageUrl: true,
            categoryId: true,
            category: { select: { name: true } },
          },
        },
      },
      orderBy: [
        { product: { code: "asc" } },
        { color: "asc" },
        { size: "asc" },
        { sku: "asc" },
      ],
    }),
    prisma.category.findMany({
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true },
    }),
  ]);

  return (
    <AdminInventoryClient
      categories={categories}
      isSuperAdmin={isSuperAdmin}
      initialItems={variants.map((v) => ({
        id: v.id,
        productId: v.productId,
        productCode: v.product.code,
        productName: v.product.name,
        productImageUrl: v.product.imageUrl,
        categoryId: v.product.categoryId,
        categoryName: v.product.category.name,
        sku: v.sku,
        color: v.color || "Mặc định",
        size: v.size || v.variantName,
        imageUrl: v.imageUrl || v.product.imageUrl,
        packUnit: v.packUnit,
        moq: v.moq,
        wholesalePrice: v.wholesalePrice,
        stockQty: v.stockQty,
        stockStatus: v.stockStatus,
      }))}
    />
  );
}
