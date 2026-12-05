import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canAccessWholesale, getSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * Lightweight real-time inventory & wholesale price sync endpoint for clients.
 * Preserves guest price hiding (only includes wholesalePrice when authenticated).
 */
export async function GET() {
  try {
    const user = await getSessionUser();
    const showPrices = canAccessWholesale(user);

    const variants = await prisma.productVariant.findMany({
      where: { isActive: true, product: { isActive: true } },
      select: {
        id: true,
        stockQty: true,
        stockStatus: true,
        wholesalePrice: true,
        imageUrl: true,
      },
    });

    const map: Record<
      string,
      {
        stockQty: number;
        stockStatus: string;
        wholesalePrice?: number;
        imageUrl?: string;
      }
    > = {};

    for (const v of variants) {
      map[v.id] = {
        stockQty: v.stockQty,
        stockStatus: v.stockStatus,
        ...(showPrices ? { wholesalePrice: v.wholesalePrice } : {}),
        ...(showPrices && v.imageUrl ? { imageUrl: v.imageUrl } : {}),
      };
    }

    return NextResponse.json(
      {
        updatedAt: Date.now(),
        variants: map,
      },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  } catch (err) {
    console.error("GET /api/products/live-stock error:", err);
    return NextResponse.json(
      { error: "Không thể đồng bộ tồn kho" },
      { status: 500 }
    );
  }
}
