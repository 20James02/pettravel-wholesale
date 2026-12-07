import { prisma } from "@/lib/prisma";
import { normalizeVietnamese, parseTierPrices } from "@/lib/text";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/config";
import { DICTIONARIES } from "@/lib/i18n/dictionaries";
import { translateTexts } from "@/lib/i18n/translator";
import type {
  CatalogProductDTO,
  CatalogResponseDTO,
  StockStatus,
} from "@/types/wholesale";

export interface CatalogQueryParams {
  q?: string;
  category?: string;
  brand?: string;
  stock?: string; // in_stock | incoming | all
  tag?: string; // bestseller | multisize
  sort?: string; // relevance | price_asc | price_desc | stock_desc
  limit?: number;
  compact?: boolean;
}

function parseImagesJson(raw: string | null | undefined, fallback: string): string[] {
  if (!raw) return fallback ? [fallback] : [];
  try {
    const arr = JSON.parse(raw);
    if (Array.isArray(arr) && arr.length > 0) {
      return arr.filter((x): x is string => typeof x === "string" && x.length > 0);
    }
  } catch {
    // ignore
  }
  return fallback ? [fallback] : [];
}

const CATALOG_CACHE_TTL_MS = 15_000;
let rawCatalogCache: {
  at: number;
  data: Awaited<ReturnType<typeof fetchRawCatalog>>;
} | null = null;

export function invalidateCatalogCache(): void {
  rawCatalogCache = null;
}

export function isCustomOrRenamedCategory(slug: string, rawViName: string): boolean {
  const defaultVi = DICTIONARIES.vi.categories[slug];
  return !defaultVi || rawViName.trim() !== defaultVi;
}

export function resolveLocalizedCategoryName(
  slug: string,
  rawViName: string,
  locale: Locale,
  tr: (s: string) => string
): string {
  if (locale === "vi") return rawViName;
  const curated = DICTIONARIES[locale]?.categories?.[slug];
  if (curated && !isCustomOrRenamedCategory(slug, rawViName)) {
    return curated;
  }
  const translated = tr(rawViName);
  if (translated && translated !== rawViName) {
    return translated;
  }
  return curated || rawViName;
}

async function fetchRawCatalog() {
  const [rawProducts, dbTags] = await Promise.all([
    prisma.product.findMany({
      where: { isActive: true },
      include: {
        category: true,
        brand: true,
        variants: {
          where: { isActive: true },
          orderBy: { sku: "asc" },
        },
      },
      orderBy: [{ category: { sortOrder: "asc" } }, { code: "asc" }],
    }),
    prisma.productTag.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
  ]);
  return { rawProducts, dbTags };
}

export async function queryCatalog(
  params: CatalogQueryParams,
  isAuthenticated: boolean,
  locale: Locale = DEFAULT_LOCALE
): Promise<CatalogResponseDTO> {
  const now = Date.now();
  const cached =
    rawCatalogCache && now - rawCatalogCache.at < CATALOG_CACHE_TTL_MS
      ? rawCatalogCache.data
      : null;

  const { rawProducts, dbTags } = cached ?? (await fetchRawCatalog());
  if (!cached) {
    rawCatalogCache = { at: now, data: { rawProducts, dbTags } };
  }

  const normalizedQuery = params.q ? normalizeVietnamese(params.q) : "";
  const queryTokens = normalizedQuery ? normalizedQuery.split(" ").filter(Boolean) : [];

  // Pre-lookup localized searchable fields when searching in a non-Vietnamese locale
  let searchTranslationMap: Map<string, string> | null = null;
  if (locale !== "vi" && normalizedQuery && rawProducts.length > 0) {
    const searchStrings: string[] = [];
    for (const p of rawProducts) {
      searchStrings.push(p.name);
      if (isCustomOrRenamedCategory(p.category.slug, p.category.name)) {
        searchStrings.push(p.category.name);
      }
      for (const v of p.variants) {
        if (v.color) searchStrings.push(v.color);
        if (v.size) searchStrings.push(v.size);
      }
    }
    searchTranslationMap = await translateTexts(searchStrings, locale);
  }

  const allMapped: Array<{
    dto: CatalogProductDTO;
    score: number;
    catSort: number;
  }> = rawProducts.map((p) => {
    const cleanDim = (raw: string | null | undefined) =>
      (raw || "").replace(/^[\s:–—-]+/, "").trim();
    const cleanDesc = (raw: string | null | undefined) =>
      (raw || "").replace(/(Kích thước|KT)\s*:\s*:\s*/gi, "$1: ").trim();

    // Hide price-stamped clothing photos from unauthenticated guests at the server/API layer
    const hideStampedPhoto = !isAuthenticated && p.category.slug === "ao";
    const images = hideStampedPhoto
      ? ["/brand-logo.png"]
      : parseImagesJson(p.imagesJson, p.imageUrl);
    const defaultImg = images[0] || (hideStampedPhoto ? "/brand-logo.png" : p.imageUrl);
    const variants = p.variants.map((v) => ({
      id: v.id,
      sku: v.sku,
      barcode: v.barcode,
      variantName: v.variantName,
      color: v.color,
      size: v.size,
      dimensions: cleanDim(v.dimensions),
      imageUrl: hideStampedPhoto ? "/brand-logo.png" : (v.imageUrl || defaultImg),
      packUnit: v.packUnit,
      packSize: v.packSize,
      moq: v.moq,
      wholesalePrice: isAuthenticated ? v.wholesalePrice : null,
      tierPrices: isAuthenticated ? parseTierPrices(v.tierPricesJson) : [],
      stockQty: v.stockQty,
      stockStatus: v.stockStatus as StockStatus,
    }));

    const prices = isAuthenticated
      ? variants.map((v) => v.wholesalePrice ?? 0).filter((n) => n > 0)
      : [];
    const minWholesalePrice = prices.length ? Math.min(...prices) : null;
    const maxWholesalePrice = prices.length ? Math.max(...prices) : null;
    const totalStock = variants.reduce((sum, v) => sum + v.stockQty, 0);
    const tags = p.tags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    const skuList = p.variants.map((v) => v.sku.toLowerCase());
    const codeLower = p.code.toLowerCase();

    let score = 0;
    if (normalizedQuery) {
      if (codeLower === normalizedQuery || skuList.some((s) => s === normalizedQuery)) {
        score += 120;
      } else if (
        codeLower.includes(normalizedQuery) ||
        skuList.some((s) => s.includes(normalizedQuery))
      ) {
        score += 70;
      }
      const normName = normalizeVietnamese(p.name);
      if (normName.includes(normalizedQuery)) {
        score += 40;
      }
      if (queryTokens.every((tok) => p.searchText.includes(tok))) {
        score += 20;
      }

      // Multilingual search matching (English, Thai, Indonesian, Malay, Khmer, Lao)
      if (searchTranslationMap) {
        const trS = (s: string) => (s ? searchTranslationMap!.get(s.trim()) || s : "");
        const tNameNorm = normalizeVietnamese(trS(p.name));
        const tCatNorm = normalizeVietnamese(
          resolveLocalizedCategoryName(p.category.slug, p.category.name, locale, trS)
        );
        const tVariantTerms = p.variants
          .map((v) => `${trS(v.color)} ${trS(v.size)}`)
          .join(" ");
        const tHaystack = normalizeVietnamese(
          `${tNameNorm} ${tCatNorm} ${tVariantTerms} ${p.code} ${skuList.join(" ")}`
        );

        if (tNameNorm.includes(normalizedQuery)) {
          score += 45;
        } else if (tCatNorm.includes(normalizedQuery)) {
          score += 30;
        }
        if (queryTokens.every((tok) => tHaystack.includes(tok))) {
          score += 25;
        }
      }
    } else {
      score = 1;
    }

    return {
      dto: {
        id: p.id,
        code: p.code,
        name: p.name,
        slug: p.slug,
        description: cleanDesc(p.description),
        imageUrl: defaultImg,
        images,
        colors: p.colors,
        dimensions: cleanDim(p.dimensions),
        stockNote: p.stockNote,
        tags,
        category: {
          id: p.category.id,
          name: p.category.name,
          slug: p.category.slug,
          sortOrder: p.category.sortOrder,
        },
        brand: { id: p.brand.id, name: p.brand.name, slug: p.brand.slug },
        variants,
        minWholesalePrice,
        maxWholesalePrice,
        totalStock,
      },
      score,
      catSort: p.category.sortOrder,
    };
  });

  const catCountMap = new Map<
    string,
    { id: string; name: string; slug: string; count: number; sortOrder: number }
  >();
  const brandCountMap = new Map<
    string,
    { id: string; name: string; slug: string; count: number }
  >();

  const tagCountMap = new Map<string, number>();

  for (const item of allMapped) {
    const c = item.dto.category;
    const prevC = catCountMap.get(c.slug);
    catCountMap.set(c.slug, {
      id: c.id,
      name: c.name,
      slug: c.slug,
      sortOrder: c.sortOrder,
      count: (prevC?.count ?? 0) + 1,
    });

    const b = item.dto.brand;
    const prevB = brandCountMap.get(b.slug);
    brandCountMap.set(b.slug, { ...b, count: (prevB?.count ?? 0) + 1 });

    for (const tSlug of item.dto.tags) {
      const k = tSlug.toLowerCase();
      tagCountMap.set(k, (tagCountMap.get(k) || 0) + 1);
    }
  }

  let filtered = allMapped.filter((item) => {
    if (normalizedQuery && item.score === 0) return false;
    if (params.category && item.dto.category.slug !== params.category) return false;
    if (params.brand && item.dto.brand.slug !== params.brand) return false;
    if (
      params.tag &&
      !item.dto.tags.some((t) => t.toLowerCase() === params.tag!.toLowerCase())
    ) {
      return false;
    }
    if (params.stock === "in_stock" && item.dto.totalStock <= 0) return false;
    if (
      params.stock === "low_stock" &&
      !(item.dto.totalStock > 0 && item.dto.totalStock < 15)
    ) {
      return false;
    }
    if (params.stock === "out_of_stock" && item.dto.totalStock > 0) return false;
    if (
      params.stock === "incoming" &&
      !item.dto.variants.some((v) => v.stockStatus === "INCOMING")
    ) {
      return false;
    }
    return true;
  });

  const sort = params.sort || "relevance";
  filtered = [...filtered].sort((a, b) => {
    if (sort === "relevance" && normalizedQuery) {
      return b.score - a.score;
    }
    if (sort === "price_asc" && isAuthenticated) {
      return (a.dto.minWholesalePrice ?? 0) - (b.dto.minWholesalePrice ?? 0);
    }
    if (sort === "price_desc" && isAuthenticated) {
      return (b.dto.minWholesalePrice ?? 0) - (a.dto.minWholesalePrice ?? 0);
    }
    if (sort === "stock_desc") {
      return b.dto.totalStock - a.dto.totalStock;
    }
    return 0;
  });

  const total = filtered.length;
  const limited = params.limit ? filtered.slice(0, params.limit) : filtered;
  let productsOut = limited.map((x) => x.dto);

  // Auto-translate product names, descriptions, tags, colors, sizes, and stock notes for non-default locales
  let translatedTags = dbTags.map((t) => ({
    id: t.id,
    name: t.name,
    slug: t.slug,
    color: t.color,
    count: tagCountMap.get(t.slug.toLowerCase()) || 0,
  }));

  if (
    locale !== "vi" &&
    (productsOut.length > 0 || translatedTags.length > 0 || catCountMap.size > 0)
  ) {
    const textsToTranslate: string[] = [];
    for (const cf of catCountMap.values()) {
      if (isCustomOrRenamedCategory(cf.slug, cf.name)) {
        textsToTranslate.push(cf.name);
      }
    }
    for (const tf of translatedTags) {
      if (tf.name) textsToTranslate.push(tf.name);
    }
    // Pass 1: Always prioritize category names, product names, variant colors/sizes/units & stock notes first
    for (const p of productsOut) {
      if (isCustomOrRenamedCategory(p.category.slug, p.category.name)) {
        textsToTranslate.push(p.category.name);
      }
      textsToTranslate.push(p.name);
      if (p.stockNote) textsToTranslate.push(p.stockNote);
      for (const v of p.variants) {
        if (v.color) textsToTranslate.push(v.color);
        if (v.size) textsToTranslate.push(v.size);
        if (v.packUnit) textsToTranslate.push(v.packUnit);
      }
    }
    // Pass 2: Append descriptions & dimensions after core titles/variants (skipped in compact mode)
    if (!params.compact) {
      for (const p of productsOut) {
        if (p.description) textsToTranslate.push(p.description);
        if (p.dimensions) textsToTranslate.push(p.dimensions);
        for (const v of p.variants) {
          if (v.dimensions) textsToTranslate.push(v.dimensions);
        }
      }
    }

    const tMap = await translateTexts(textsToTranslate, locale);
    const tr = (s: string) => (s ? tMap.get(s.trim()) || s : s);

    for (const [slug, cf] of catCountMap.entries()) {
      catCountMap.set(slug, {
        ...cf,
        name: resolveLocalizedCategoryName(cf.slug, cf.name, locale, tr),
      });
    }

    translatedTags = translatedTags.map((tf) => ({
      ...tf,
      name: tr(tf.name),
    }));

    productsOut = productsOut.map((p) => {
      const translatedColors = Array.from(
        new Set(
          p.variants
            .map((v) => tr(v.color))
            .filter((c) => c && c !== tr("Mặc định"))
        )
      ).join(", ");

      return {
        ...p,
        name: tr(p.name),
        description: tr(p.description),
        dimensions: tr(p.dimensions),
        stockNote: tr(p.stockNote),
        colors: translatedColors || p.colors,
        category: {
          ...p.category,
          name: resolveLocalizedCategoryName(
            p.category.slug,
            p.category.name,
            locale,
            tr
          ),
        },
        variants: p.variants.map((v) => {
          const tColor = tr(v.color);
          const tSize = tr(v.size);
          const tUnit = tr(v.packUnit);
          const isDefColor = !v.color || v.color === "Mặc định";
          const tVariantName = isDefColor
            ? tSize
            : v.size === "Tiêu chuẩn"
            ? tColor
            : `${tSize} · ${tColor}`;
          return {
            ...v,
            color: tColor,
            size: tSize,
            dimensions: tr(v.dimensions),
            packUnit: tUnit,
            variantName: tVariantName,
          };
        }),
      };
    });
  }

  return {
    isAuthenticated,
    products: productsOut,
    total,
    facets: {
      categories: Array.from(catCountMap.values())
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map(({ id, name, slug, count }) => ({
          id,
          name,
          slug,
          count,
        })),
      brands: Array.from(brandCountMap.values()).sort((a, b) =>
        a.name.localeCompare(b.name, "vi")
      ),
      tags: translatedTags,
    },
  };
}
