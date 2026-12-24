import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireDropshipPartner } from "@/lib/auth";
import { normalizeVietnamese } from "@/lib/text";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireDropshipPartner();
  if (auth.response) return auth.response;
  const { partner } = auth;

  const url = new URL(request.url);
  const q = (url.searchParams.get("q") || "").trim();
  const categoryId = (url.searchParams.get("categoryId") || "").trim();
  const buffer = Math.max(0, partner.safetyStockBuffer || 0);

  const [products, existingDrops] = await Promise.all([
    prisma.product.findMany({
      where: {
        isActive: true,
        ...(categoryId ? { categoryId } : {}),
        ...(q ? { searchText: { contains: normalizeVietnamese(q) } } : {}),
      },
      select: {
        id: true,
        code: true,
        name: true,
        imageUrl: true,
        categoryId: true,
        category: { select: { name: true, sortOrder: true } },
        variants: {
          where: { isActive: true },
          select: { wholesalePrice: true, stockQty: true },
        },
      },
      orderBy: [{ code: "asc" }, { name: "asc" }],
      take: 400,
    }),
    prisma.dropshipPartnerProduct.findMany({
      where: { partnerId: partner.id },
      select: { productId: true },
    }),
  ]);

  const dropSet = new Set(existingDrops.map((d) => d.productId));

  return NextResponse.json(
    {
      products: products.map((p) => {
        const totalStock = p.variants.reduce(
          (s, v) => s + Math.max(0, v.stockQty - buffer),
          0
        );
        const minPrice =
          p.variants.length > 0
            ? Math.min(...p.variants.map((v) => v.wholesalePrice))
            : 0;
        return {
          id: p.id,
          code: p.code,
          name: p.name,
          imageUrl: p.imageUrl,
          categoryId: p.categoryId,
          categoryName: p.category.name,
          variantCount: p.variants.length,
          minPrice,
          totalStock,
          inDropCatalog: dropSet.has(p.id),
        };
      }),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

const addSchema = z.object({
  productId: z.string().min(1),
});

export async function POST(request: Request) {
  const auth = await requireDropshipPartner();
  if (auth.response) return auth.response;
  const { partner } = auth;

  const body = await request.json().catch(() => null);
  const parsed = addSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Thiếu mã sản phẩm" }, { status: 400 });
  }

  const product = await prisma.product.findFirst({
    where: { id: parsed.data.productId, isActive: true },
    select: { id: true, name: true },
  });
  if (!product) {
    return NextResponse.json(
      { error: "Sản phẩm không tồn tại hoặc đã ngừng kinh doanh" },
      { status: 404 }
    );
  }

  await prisma.dropshipPartnerProduct.upsert({
    where: {
      partnerId_productId: {
        partnerId: partner.id,
        productId: product.id,
      },
    },
    update: {},
    create: {
      partnerId: partner.id,
      productId: product.id,
    },
  });

  return NextResponse.json({ ok: true, productId: product.id });
}

export async function DELETE(request: Request) {
  const auth = await requireDropshipPartner();
  if (auth.response) return auth.response;
  const { partner } = auth;

  const productId = (new URL(request.url).searchParams.get("productId") || "").trim();
  if (!productId) {
    return NextResponse.json({ error: "Thiếu productId" }, { status: 400 });
  }

  await prisma.dropshipPartnerProduct.deleteMany({
    where: { partnerId: partner.id, productId },
  });

  return NextResponse.json({ ok: true, productId });
}
