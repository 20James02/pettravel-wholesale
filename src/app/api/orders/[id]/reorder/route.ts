import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { parseTierPrices } from "@/lib/text";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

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

    if (!order || (order.userId !== user.id && user.role !== "ADMIN")) {
      return NextResponse.json({ error: "Không tìm thấy đơn hàng" }, { status: 404 });
    }

    const cartItems = [];
    const skipped: string[] = [];

    for (const item of order.items) {
      const v = item.variant;
      if (!v || !v.isActive || !v.product.isActive || v.stockQty <= 0) {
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

    return NextResponse.json({ items: cartItems, skipped });
  } catch (err) {
    console.error("Reorder error:", err);
    return NextResponse.json({ error: "Không thể đặt lại đơn hàng" }, { status: 500 });
  }
}
