import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { canAccessDropshipPartner } from "@/lib/dropship";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminPermission("orders:view");
  if (auth.response) return auth.response;

  const { id } = await context.params;
  const partner = await prisma.dropshipPartner.findUnique({
    where: { id },
    select: {
      id: true,
      code: true,
      name: true,
      ownerAdminId: true,
      safetyStockBuffer: true,
    },
  });

  if (!partner) {
    return NextResponse.json(
      { error: "Không tìm thấy đối tác Dropship" },
      { status: 404 }
    );
  }
  if (!canAccessDropshipPartner(auth.user, partner)) {
    return NextResponse.json(
      { error: "Bạn không có quyền xem đối tác thuộc nhánh Admin khác" },
      { status: 403 }
    );
  }

  const buffer = Math.max(0, partner.safetyStockBuffer || 0);
  const last30d = new Date(Date.now() - 30 * 86400_000);

  const [dropRows, partnerStockRows, soldItems30d] = await Promise.all([
    prisma.dropshipPartnerProduct.findMany({
      where: { partnerId: partner.id },
      include: {
        product: {
          select: {
            id: true,
            code: true,
            name: true,
            imageUrl: true,
            isActive: true,
            category: { select: { name: true, sortOrder: true } },
            variants: {
              where: { isActive: true },
              orderBy: { sku: "asc" },
              select: {
                id: true,
                sku: true,
                variantName: true,
                wholesalePrice: true,
                stockQty: true,
                imageUrl: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.dropshipPartnerStock.findMany({
      where: { partnerId: partner.id, qty: { gt: 0 } },
      select: { variantId: true, qty: true },
    }),
    prisma.orderItem.findMany({
      where: {
        order: {
          source: "DROPSHIP_API",
          dropshipPartnerId: partner.id,
          createdAt: { gte: last30d },
          status: { not: "CANCELLED" },
        },
      },
      select: { variantId: true, quantity: true },
    }),
  ]);

  const ownStockMap = new Map(partnerStockRows.map((s) => [s.variantId, s.qty]));
  const soldByVariant = new Map<string, number>();
  for (const it of soldItems30d) {
    if (!it.variantId) continue;
    soldByVariant.set(
      it.variantId,
      (soldByVariant.get(it.variantId) || 0) + it.quantity
    );
  }

  let totalSkus = 0;
  let oosSkus = 0;
  let lowSkus = 0;
  let totalPartnerStock = 0;

  const products = dropRows
    .map((row) => {
      const p = row.product;
      const variants = p.variants.map((v) => {
        const availableQty = Math.max(0, v.stockQty - buffer);
        const partnerStockQty = ownStockMap.get(v.id) || 0;
        const sold30d = soldByVariant.get(v.id) || 0;
        totalSkus += 1;
        if (availableQty <= 0) oosSkus += 1;
        else if (availableQty <= 5) lowSkus += 1;
        totalPartnerStock += partnerStockQty;
        return {
          id: v.id,
          sku: v.sku,
          variantName: v.variantName,
          wholesalePrice: v.wholesalePrice,
          rawStockQty: v.stockQty,
          availableQty,
          partnerStockQty,
          sold30d,
          imageUrl: v.imageUrl || p.imageUrl,
        };
      });

      const totalStock = variants.reduce((s, v) => s + v.availableQty, 0);
      const productSold30d = variants.reduce((s, v) => s + v.sold30d, 0);
      const minPrice =
        variants.length > 0
          ? Math.min(...variants.map((v) => v.wholesalePrice))
          : 0;

      return {
        id: p.id,
        code: p.code,
        name: p.name,
        imageUrl: p.imageUrl,
        isActive: p.isActive,
        categoryName: p.category.name,
        categorySortOrder: p.category.sortOrder,
        minPrice,
        totalStock,
        sold30d: productSold30d,
        addedAt: row.createdAt,
        variants,
      };
    })
    .sort(
      (a, b) =>
        b.sold30d - a.sold30d ||
        a.categorySortOrder - b.categorySortOrder ||
        a.code.localeCompare(b.code, "vi", { numeric: true })
    );

  return NextResponse.json({
    partner: {
      id: partner.id,
      code: partner.code,
      name: partner.name,
      safetyStockBuffer: buffer,
    },
    stats: {
      totalProducts: products.length,
      totalSkus,
      oosSkus,
      lowSkus,
      totalPartnerStock,
    },
    products,
  });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminPermission("orders:edit");
  if (auth.response) return auth.response;

  const { id } = await context.params;
  const productId = new URL(req.url).searchParams.get("productId")?.trim() || "";
  if (!productId) {
    return NextResponse.json({ error: "Thiếu productId" }, { status: 400 });
  }

  const partner = await prisma.dropshipPartner.findUnique({
    where: { id },
    select: { id: true, ownerAdminId: true },
  });
  if (!partner) {
    return NextResponse.json({ error: "Không tìm thấy đối tác" }, { status: 404 });
  }
  if (!canAccessDropshipPartner(auth.user, partner)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await prisma.dropshipPartnerProduct.deleteMany({
    where: { partnerId: partner.id, productId },
  });

  return NextResponse.json({ ok: true });
}
