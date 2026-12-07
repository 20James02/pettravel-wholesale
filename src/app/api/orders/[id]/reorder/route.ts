import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireActiveUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { parseTierPrices } from "@/lib/text";
import { getServerLocale } from "@/lib/i18n/server-locale";
import { localizeLineItems } from "@/lib/i18n/translator";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireActiveUser();
    if (auth.response) return auth.response;
    const user = auth.user;

    const { id } = await context.params;
    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        items: {
          include: {
            variant: {
              include: { product: true },
            },
          },
        },
      },
    });

    if (
      !order ||
      (order.userId !== user.id && !hasPermission(user.role, "orders:view"))
    ) {
      return NextResponse.json({ error: "Không tìm thấy đơn hàng" }, { status: 404 });
    }

    const cartItems = [];
    const skipped: string[] = [];

    for (const item of order.items) {
      const v = item.variant;
      if (
        !v ||
        !v.isActive ||
        !v.product.isActive ||
        v.stockQty <= 0 ||
        v.stockStatus === "OUT_OF_STOCK"
      ) {
        skipped.push(`${item.sku} (${item.productName})`);
        continue;
      }

      cartItems.push({
        variantId: v.id,
        productId: v.productId,
        productName: v.product.name,
        variantName: v.variantName,
        sku: v.sku,
        imageUrl: v.imageUrl || v.product.imageUrl,
        packUnit: v.packUnit,
        packSize: v.packSize,
        moq: v.moq,
        basePrice: v.wholesalePrice,
        tierPrices: parseTierPrices(v.tierPricesJson),
        stockQty: v.stockQty,
        quantity: Math.min(item.quantity, v.stockQty),
      });
    }

    const locale = await getServerLocale();
    const localizedItems =
      locale !== "vi" ? await localizeLineItems(cartItems, locale) : cartItems;

    return NextResponse.json({ items: localizedItems, skipped });
  } catch (err) {
    console.error("Reorder error:", err);
    return NextResponse.json({ error: "Không thể đặt lại đơn hàng" }, { status: 500 });
  }
}
