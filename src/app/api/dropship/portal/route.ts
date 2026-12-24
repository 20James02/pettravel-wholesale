import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireDropshipPartner } from "@/lib/auth";
import { getWholesaleSettings } from "@/lib/settings";
import { parseTierPrices } from "@/lib/text";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireDropshipPartner();
  if (auth.response) return auth.response;
  const { user, partner } = auth;

  try {
    const buffer = Math.max(0, partner.safetyStockBuffer || 0);

    const [
      dropRows,
      orders,
      debtLedger,
      categories,
      ownerAdminProfile,
      globalSettings,
    ] = await Promise.all([
      prisma.dropshipPartnerProduct.findMany({
        where: {
          partnerId: partner.id,
          product: { isActive: true },
        },
        include: {
          product: {
            select: {
              id: true,
              code: true,
              name: true,
              imageUrl: true,
              categoryId: true,
              category: { select: { name: true, sortOrder: true } },
              variants: {
                where: { isActive: true },
                orderBy: { sku: "asc" },
                select: {
                  id: true,
                  sku: true,
                  variantName: true,
                  color: true,
                  size: true,
                  imageUrl: true,
                  packUnit: true,
                  wholesalePrice: true,
                  tierPricesJson: true,
                  stockQty: true,
                },
              },
            },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.order.findMany({
        where: {
          dropshipPartnerId: partner.id,
          source: "DROPSHIP_API",
        },
        select: {
          id: true,
          orderCode: true,
          externalOrderCode: true,
          status: true,
          carrierName: true,
          trackingCode: true,
          shippingLabelUrl: true,
          shippingLabelFileName: true,
          shippingLabelStorageKey: true,
          note: true,
          totalAmount: true,
          createdAt: true,
          items: {
            select: {
              id: true,
              sku: true,
              productName: true,
              variantName: true,
              imageUrl: true,
              quantity: true,
              unitPrice: true,
              lineTotal: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.dropshipDebtLedger.findMany({
        where: { partnerId: partner.id },
        orderBy: { createdAt: "desc" },
        take: 80,
      }),
      prisma.category.findMany({
        select: { id: true, name: true, sortOrder: true },
        orderBy: { sortOrder: "asc" },
      }),
      partner.ownerAdminId
        ? prisma.adminProfile.findUnique({
            where: { userId: partner.ownerAdminId },
            select: { zaloPhone: true, zaloName: true },
          })
        : Promise.resolve(null),
      getWholesaleSettings(),
    ]);

    const adminZaloPhone =
      ownerAdminProfile?.zaloPhone?.trim() || globalSettings.zaloPhone || "";
    const adminZaloName =
      ownerAdminProfile?.zaloName?.trim() ||
      partner.ownerAdminTag ||
      "Admin LyePet";

    const dropProducts = dropRows
      .map((row) => {
        const p = row.product;
        const variants = p.variants.map((v) => {
          const availableQty = Math.max(0, v.stockQty - buffer);
          const stockStatus =
            availableQty <= 0
              ? "OUT_OF_STOCK"
              : availableQty <= 10
                ? "LOW_STOCK"
                : "IN_STOCK";
          return {
            id: v.id,
            sku: v.sku,
            variantName: v.variantName,
            color: v.color,
            size: v.size,
            imageUrl: v.imageUrl || p.imageUrl,
            packUnit: v.packUnit,
            wholesalePrice: v.wholesalePrice,
            tierPrices: parseTierPrices(v.tierPricesJson),
            availableQty,
            stockStatus,
          };
        });
        const totalStock = variants.reduce((s, v) => s + v.availableQty, 0);
        const minPrice =
          variants.length > 0
            ? Math.min(...variants.map((v) => v.wholesalePrice))
            : 0;
        return {
          id: p.id,
          code: p.code,
          name: p.name,
          imageUrl: p.imageUrl,
          categoryId: p.categoryId,
          categoryName: p.category.name,
          categorySortOrder: p.category.sortOrder,
          minPrice,
          totalStock,
          variants,
          addedAt: row.createdAt,
        };
      })
      .sort(
        (a, b) =>
          a.categorySortOrder - b.categorySortOrder ||
          a.code.localeCompare(b.code, "vi", { numeric: true })
      );

    return NextResponse.json(
      {
        user: {
          id: user.id,
          fullName: user.fullName,
          phone: user.phone,
          email: user.email,
        },
        partner: {
          id: partner.id,
          code: partner.code,
          name: partner.name,
          contactName: partner.contactName,
          zaloPhone: partner.zaloPhone,
          channels: partner.channels,
          billingNote: partner.billingNote,
          safetyStockBuffer: buffer,
          creditLimit: partner.creditLimit,
          debtBalance: partner.debtBalance,
          totalOrderedAmount: partner.totalOrderedAmount,
          totalPaidAmount: partner.totalPaidAmount,
          adminZaloPhone,
          adminZaloName,
        },
        dropProducts,
        orders: orders.map((o) => ({
          ...o,
          hasShippingLabel: Boolean(
            o.shippingLabelStorageKey || o.shippingLabelUrl
          ),
        })),
        debtLedger,
        categories,
        fetchedAt: new Date().toISOString(),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("GET /api/dropship/portal error:", err);
    return NextResponse.json(
      { error: "Không thể tải dữ liệu Cổng Dropship" },
      { status: 500 }
    );
  }
}
