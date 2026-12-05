import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireAdminPagePermission } from "@/lib/auth";
import { parseTierPrices } from "@/lib/text";
import {
  ProductEditorForm,
  type VariantDraft,
} from "@/components/admin/ProductEditorForm";

export const dynamic = "force-dynamic";

function parseImagesList(raw: string, fallback: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const list = parsed.filter((x): x is string => typeof x === "string" && x.trim().length > 0);
      if (list.length > 0) return list;
    }
  } catch {}
  return fallback ? [fallback] : [];
}

export default async function AdminEditProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdminPagePermission("products:manage");
  const { id } = await params;
  const [product, categories, dbTags] = await Promise.all([
    prisma.product.findUnique({
      where: { id },
      include: {
        variants: {
          where: { isActive: true },
          orderBy: { sku: "asc" },
        },
      },
    }),
    prisma.category.findMany({
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true },
    }),
    prisma.productTag.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { slug: true, name: true },
    }),
  ]);

  if (!product) {
    notFound();
  }

  const images = parseImagesList(product.imagesJson, product.imageUrl);

  return (
    <ProductEditorForm
      mode="edit"
      categories={categories}
      availableTags={dbTags.map((t) => ({ key: t.slug, label: t.name }))}
      initial={{
        id: product.id,
        code: product.code,
        name: product.name,
        categoryId: product.categoryId,
        description: product.description,
        dimensions: product.dimensions,
        stockNote: product.stockNote,
        tags: product.tags,
        isActive: product.isActive,
        imageUrl: product.imageUrl,
        images,
        variants: product.variants.map((v) => ({
          id: v.id,
          tempKey: v.id,
          sku: v.sku,
          color: v.color,
          size: v.size,
          dimensions: v.dimensions,
          imageUrl: v.imageUrl || product.imageUrl,
          packUnit: v.packUnit,
          packSize: v.packSize,
          moq: v.moq,
          wholesalePrice: v.wholesalePrice,
          stockQty: v.stockQty,
          stockStatus: v.stockStatus as VariantDraft["stockStatus"],
          tierPrices: parseTierPrices(v.tierPricesJson),
        })),
      }}
    />
  );
}
