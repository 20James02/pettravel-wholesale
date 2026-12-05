import { prisma } from "@/lib/prisma";
import { requireAdminPagePermission } from "@/lib/auth";
import { AdminCreateOrderClient } from "@/components/admin/AdminCreateOrderClient";

export const dynamic = "force-dynamic";

export default async function AdminNewOrderPage() {
  await requireAdminPagePermission("orders:edit");

  const variants = await prisma.productVariant.findMany({
    where: {
      isActive: true,
      product: { isActive: true },
    },
    select: {
      id: true,
      sku: true,
      variantName: true,
      color: true,
      size: true,
      packUnit: true,
      wholesalePrice: true,
      stockQty: true,
      imageUrl: true,
      product: {
        select: {
          code: true,
          name: true,
          imageUrl: true,
        },
      },
    },
    orderBy: [{ product: { code: "asc" } }, { sku: "asc" }],
  });

  return (
    <AdminCreateOrderClient
      variants={variants.map((v) => ({
        id: v.id,
        sku: v.sku,
        productCode: v.product.code,
        productName: v.product.name,
        variantName: v.variantName,
        color: v.color,
        size: v.size,
        packUnit: v.packUnit,
        wholesalePrice: v.wholesalePrice,
        stockQty: v.stockQty,
        imageUrl: v.imageUrl || v.product.imageUrl,
      }))}
    />
  );
}
