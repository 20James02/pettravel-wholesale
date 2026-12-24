import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireActiveUser } from "@/lib/auth";
import { normalizeOrderQuantity, parseTierPrices } from "@/lib/text";
import { getServerLocale } from "@/lib/i18n/server-locale";
import { localizeLineItems } from "@/lib/i18n/translator";

export const dynamic = "force-dynamic";

interface StoredCartEntry {
  variantId: string;
  quantity: number;
  note?: string;
}

const putCartSchema = z.object({
  items: z
    .array(
      z.object({
        variantId: z.string().trim().min(1).max(80),
        quantity: z.number().int().positive().max(100_000),
        note: z.string().max(200).optional().default(""),
      })
    )
    .max(150),
});

export async function GET() {
  try {
    const auth = await requireActiveUser();
    if (auth.response) return auth.response;
    if (auth.user.role === "DROPSHIP") {
      return NextResponse.json(
        { error: "Tài khoản Dropship không sử dụng giỏ hàng sỉ" },
        { status: 403 }
      );
    }

    const row = await prisma.userCart.findUnique({
      where: { userId: auth.user.id },
      select: { itemsJson: true, updatedAt: true },
    });

    if (!row) {
      return NextResponse.json(
        { items: [], updatedAt: null },
        { headers: { "Cache-Control": "private, no-store" } }
      );
    }

    let stored: StoredCartEntry[] = [];
    try {
      const parsed = JSON.parse(row.itemsJson || "[]");
      if (Array.isArray(parsed)) stored = parsed;
    } catch {
      stored = [];
    }

    const ids = stored
      .map((s) => s.variantId)
      .filter((id): id is string => typeof id === "string" && id.length > 0);

    if (ids.length === 0) {
      return NextResponse.json(
        { items: [], updatedAt: row.updatedAt.toISOString() },
        { headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const variants = await prisma.productVariant.findMany({
      where: {
        id: { in: ids },
        isActive: true,
        product: { isActive: true },
      },
      select: {
        id: true,
        productId: true,
        sku: true,
        variantName: true,
        imageUrl: true,
        packUnit: true,
        packSize: true,
        moq: true,
        wholesalePrice: true,
        tierPricesJson: true,
        stockQty: true,
        product: {
          select: { name: true, imageUrl: true },
        },
      },
    });
    const vMap = new Map(variants.map((v) => [v.id, v]));

    const hydrated = stored
      .map((entry) => {
        const v = vMap.get(entry.variantId);
        if (!v || v.stockQty <= 0) return null;
        const normalizedQty = normalizeOrderQuantity(
          entry.quantity,
          v.moq,
          v.packSize
        );
        const safeQty = Math.min(v.stockQty, Math.max(1, normalizedQty));
        return {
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
          quantity: safeQty,
          note: (entry.note || "").slice(0, 200),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const locale = await getServerLocale();
    const localized =
      locale !== "vi" ? await localizeLineItems(hydrated, locale) : hydrated;

    return NextResponse.json(
      { items: localized, updatedAt: row.updatedAt.toISOString() },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    console.error("GET /api/account/cart error:", err);
    return NextResponse.json(
      { error: "Không thể đồng bộ giỏ hàng" },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  try {
    const auth = await requireActiveUser();
    if (auth.response) return auth.response;
    if (auth.user.role === "DROPSHIP") {
      return NextResponse.json(
        { error: "Tài khoản Dropship không sử dụng giỏ hàng sỉ" },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = putCartSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dữ liệu giỏ hàng không hợp lệ" },
        { status: 400 }
      );
    }

    const compact = parsed.data.items.map((i) => ({
      variantId: i.variantId,
      quantity: i.quantity,
      note: i.note || "",
    }));

    await prisma.userCart.upsert({
      where: { userId: auth.user.id },
      update: { itemsJson: JSON.stringify(compact) },
      create: {
        userId: auth.user.id,
        itemsJson: JSON.stringify(compact),
      },
    });

    return NextResponse.json({ ok: true, count: compact.length });
  } catch (err) {
    console.error("PUT /api/account/cart error:", err);
    return NextResponse.json(
      { error: "Không thể lưu giỏ hàng lên máy chủ" },
      { status: 500 }
    );
  }
}
