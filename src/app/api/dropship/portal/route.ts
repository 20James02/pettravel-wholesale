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
    const last30d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const [
      dropRows,
      partnerStockRows,
      orders,
      debtLedger,
      categories,
      ownerAdminProfile,
      globalSettings,
      stockLogs,
      withdrawals,
      notifications,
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
      prisma.dropshipPartnerStock.findMany({
        where: { partnerId: partner.id, qty: { gt: 0 } },
        include: {
          variant: {
            select: {
              id: true,
              sku: true,
              variantName: true,
              imageUrl: true,
              wholesalePrice: true,
              product: {
                select: { id: true, code: true, name: true, imageUrl: true },
              },
            },
          },
        },
        orderBy: { updatedAt: "desc" },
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
          subtotal: true,
          packingFee: true,
          totalAmount: true,
          returnStatus: true,
          returnFaultParty: true,
          returnNote: true,
          returnVideoStorageKey: true,
          returnVideoFileName: true,
          returnVideoExpiresAt: true,
          returnItemsJson: true,
          returnDisputeStatus: true,
          returnDisputeNote: true,
          createdAt: true,
          items: {
            select: {
              id: true,
              variantId: true,
              sku: true,
              productName: true,
              variantName: true,
              imageUrl: true,
              quantity: true,
              unitPrice: true,
              lineTotal: true,
              stockSource: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.dropshipDebtLedger.findMany({
        where: { partnerId: partner.id },
        orderBy: { createdAt: "desc" },
        take: 100,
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
      prisma.dropshipPartnerStockLog.findMany({
        where: { partnerId: partner.id },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
      prisma.dropshipStockWithdrawal.findMany({
        where: { partnerId: partner.id },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
      prisma.notification.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
    ]);

    const adminZaloPhone =
      ownerAdminProfile?.zaloPhone?.trim() || globalSettings.zaloPhone || "";
    const adminZaloName =
      ownerAdminProfile?.zaloName?.trim() ||
      partner.ownerAdminTag ||
      "Admin LyePet";

    const partnerStockByVariant = new Map<string, number>();
    for (const ps of partnerStockRows) {
      partnerStockByVariant.set(ps.variantId, ps.qty);
    }

    const dropProducts = dropRows
      .map((row) => {
        const p = row.product;
        const variants = p.variants.map((v) => {
          const availableQty = Math.max(0, v.stockQty - buffer);
          const partnerStockQty = partnerStockByVariant.get(v.id) || 0;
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
            partnerStockQty,
            stockStatus,
          };
        });
        const totalStock = variants.reduce((s, v) => s + v.availableQty, 0);
        const totalPartnerStock = variants.reduce(
          (s, v) => s + v.partnerStockQty,
          0
        );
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
          totalPartnerStock,
          variants,
          addedAt: row.createdAt,
        };
      })
      .sort(
        (a, b) =>
          a.categorySortOrder - b.categorySortOrder ||
          a.code.localeCompare(b.code, "vi", { numeric: true })
      );

    // Rich 30-day & cumulative analytics for Seller Dashboard
    const orders30d = orders.filter((o) => new Date(o.createdAt) >= last30d);
    const validOrders30d = orders30d.filter((o) => o.status !== "CANCELLED");
    const returnedOrders30d = validOrders30d.filter(
      (o) => o.status === "RETURNED" || o.returnStatus !== "NONE"
    );
    const productSpend30d = validOrders30d.reduce((s, o) => s + o.subtotal, 0);
    const packingFees30d = validOrders30d.reduce((s, o) => s + o.packingFee, 0);
    const totalUnits30d = validOrders30d.reduce(
      (s, o) => s + o.items.reduce((x, i) => x + i.quantity, 0),
      0
    );
    const totalPackingFeesLedger = debtLedger
      .filter((e) => e.type === "PACKING_FEE")
      .reduce((s, e) => s + e.amount, 0);
    const totalProductChargesLedger = debtLedger
      .filter((e) => e.type === "ORDER_CHARGE")
      .reduce((s, e) => s + e.amount, 0);

    const nowMs = Date.now();
    const partnerStocks = partnerStockRows.map((ps) => {
      const daysInStock = Math.max(
        0,
        Math.floor((nowMs - new Date(ps.updatedAt).getTime()) / 86400_000)
      );
      return {
        id: ps.id,
        variantId: ps.variantId,
        qty: ps.qty,
        sku: ps.variant.sku,
        variantName: ps.variant.variantName,
        imageUrl: ps.variant.imageUrl || ps.variant.product.imageUrl,
        wholesalePrice: ps.variant.wholesalePrice,
        productId: ps.variant.product.id,
        productCode: ps.variant.product.code,
        productName: ps.variant.product.name,
        updatedAt: ps.updatedAt,
        daysInStock,
      };
    });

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
          packingFeePerItem: partner.packingFeePerItem,
          creditLimit: partner.creditLimit,
          debtBalance: partner.debtBalance,
          totalOrderedAmount: partner.totalOrderedAmount,
          totalPaidAmount: partner.totalPaidAmount,
          adminZaloPhone,
          adminZaloName,
        },
        analytics: {
          orders30d: validOrders30d.length,
          totalUnits30d,
          productSpend30d,
          packingFees30d,
          returnedOrders30d: returnedOrders30d.length,
          returnRate30d:
            validOrders30d.length > 0
              ? Math.round(
                  (returnedOrders30d.length / validOrders30d.length) * 1000
                ) / 10
              : 0,
          warehouseFaultCount: orders.filter(
            (o) => o.returnFaultParty === "WAREHOUSE_FAULT"
          ).length,
          sellerFaultCount: orders.filter(
            (o) => o.returnFaultParty === "SELLER_OR_CARRIER"
          ).length,
          partnerStockTotalUnits: partnerStocks.reduce((s, x) => s + x.qty, 0),
          partnerStockValue: partnerStocks.reduce(
            (s, x) => s + x.qty * x.wholesalePrice,
            0
          ),
          totalPackingFeesLedger,
          totalProductChargesLedger,
        },
        dropProducts,
        partnerStocks,
        stockLogs,
        withdrawals,
        notifications,
        orders: orders.map((o) => ({
          ...o,
          hasShippingLabel: Boolean(
            o.shippingLabelStorageKey || o.shippingLabelUrl
          ),
          hasReturnVideo: Boolean(o.returnVideoStorageKey),
          videoDaysLeft: o.returnVideoExpiresAt
            ? Math.max(
                0,
                Math.ceil(
                  (new Date(o.returnVideoExpiresAt).getTime() - nowMs) / 86400_000
                )
              )
            : null,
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
