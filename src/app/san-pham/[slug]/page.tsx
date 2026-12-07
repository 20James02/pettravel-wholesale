import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { canAccessWholesale, getSessionUser } from "@/lib/auth";
import { parseTierPrices } from "@/lib/text";
import {
  isCustomOrRenamedCategory,
  resolveLocalizedCategoryName,
} from "@/lib/catalog";
import { getServerLocale } from "@/lib/i18n/server-locale";
import { translateTexts } from "@/lib/i18n/translator";
import { getUiStrings } from "@/lib/i18n/ui-strings";
import { ProductDetailClient } from "@/components/ProductDetailClient";
import {
  buildBreadcrumbJsonLd,
  getPublicSafeImageUrl,
  getSiteUrl,
  isPriceStampedCategory,
  safeJsonLd,
  toAbsoluteUrl,
} from "@/lib/seo";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const [locale, product] = await Promise.all([
    getServerLocale(),
    prisma.product.findUnique({
      where: { slug },
      select: {
        code: true,
        name: true,
        slug: true,
        description: true,
        imageUrl: true,
        dimensions: true,
        isActive: true,
        category: { select: { name: true, slug: true } },
      },
    }),
  ]);

  if (!product || !product.isActive) {
    return { title: "LyePet WholeSale" };
  }

  const siteUrl = getSiteUrl();
  const canonical = `${siteUrl}/san-pham/${product.slug}`;
  let catName = product.category.name;
  let metaName = product.name;
  let metaDesc = product.description?.trim() || "";
  if (locale !== "vi") {
    const metaTexts = [
      product.name,
      ...(metaDesc ? [metaDesc.slice(0, 220)] : []),
      ...(isCustomOrRenamedCategory(product.category.slug, product.category.name)
        ? [product.category.name]
        : []),
    ];
    const mMap = await translateTexts(metaTexts, locale);
    const trM = (s: string) => mMap.get(s.trim()) || s;
    catName = resolveLocalizedCategoryName(
      product.category.slug,
      product.category.name,
      locale,
      trM
    );
    metaName = trM(product.name);
    if (metaDesc) {
      metaDesc = trM(metaDesc.slice(0, 220));
    }
  }
  const title =
    locale === "vi"
      ? `[${product.code}] ${metaName} — Sỉ ${catName} | LyePet WholeSale`
      : `[${product.code}] ${metaName} — ${catName} Wholesale | LyePet WholeSale`;
  const description =
    metaDesc.slice(0, 155) ||
    (locale === "vi"
      ? `Nguồn sỉ ${metaName} (${product.code}) thuộc nhóm ${catName} tại Tổng kho LyePet WholeSale.`
      : `Direct factory wholesale for ${metaName} (${product.code}) in ${catName} at LyePet WholeSale.`);

  // Strictly mask price-stamped category photos from OG scrapers & search engines
  const safeImg = toAbsoluteUrl(
    getPublicSafeImageUrl(product.imageUrl, product.category.slug)
  );

  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      type: "website",
      locale: "vi_VN",
      url: canonical,
      siteName: "LyePet WholeSale",
      title,
      description,
      images: [{ url: safeImg, width: 1200, height: 630, alt: product.name }],
    },
  };
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [user, locale, product] = await Promise.all([
    getSessionUser(),
    getServerLocale(),
    prisma.product.findUnique({
      where: { slug },
      select: {
        id: true,
        code: true,
        name: true,
        slug: true,
        description: true,
        imageUrl: true,
        imagesJson: true,
        dimensions: true,
        isActive: true,
        categoryId: true,
        category: { select: { name: true, slug: true } },
        brand: { select: { name: true } },
        variants: {
          where: { isActive: true },
          select: {
            id: true,
            sku: true,
            variantName: true,
            color: true,
            size: true,
            dimensions: true,
            imageUrl: true,
            packUnit: true,
            packSize: true,
            moq: true,
            wholesalePrice: true,
            tierPricesJson: true,
            stockQty: true,
            stockStatus: true,
          },
          orderBy: [{ color: "asc" }, { size: "asc" }, { sku: "asc" }],
        },
      },
    }),
  ]);

  if (!product || !product.isActive || product.variants.length === 0) {
    notFound();
  }

  const isAuthenticated = canAccessWholesale(user);
  const hideStampedPhoto =
    !isAuthenticated && isPriceStampedCategory(product.category.slug);

  let parsedImages: string[] = [];
  if (!hideStampedPhoto) {
    try {
      const raw = JSON.parse(product.imagesJson || "[]");
      if (Array.isArray(raw)) {
        parsedImages = raw.filter(
          (u): u is string => typeof u === "string" && u.trim().length > 0
        );
      }
    } catch {
      parsedImages = [];
    }
    if (parsedImages.length === 0 && product.imageUrl) {
      parsedImages = [product.imageUrl];
    }
  } else {
    parsedImages = ["/brand-logo.png"];
  }

  const totalStock = product.variants.reduce((s, v) => s + v.stockQty, 0);

  // Related products in same category (for internal SEO linking & browsing)
  const related = await prisma.product.findMany({
    where: {
      isActive: true,
      categoryId: product.categoryId,
      id: { not: product.id },
    },
    select: {
      id: true,
      code: true,
      name: true,
      slug: true,
      imageUrl: true,
      category: { select: { slug: true } },
    },
    take: 6,
    orderBy: { code: "asc" },
  });

  const ui = getUiStrings(locale);
  let tProductName = product.name;
  let tProductDesc = product.description;
  let tProductDim = product.dimensions;
  let tCategoryName = product.category.name;
  let tRelated = related;
  let tVariants = product.variants.map((v) => ({
    ...v,
    color: v.color || "Mặc định",
    size: v.size || v.variantName || "Tiêu chuẩn",
  }));

  if (locale !== "vi") {
    const texts: string[] = [product.name];
    if (isCustomOrRenamedCategory(product.category.slug, product.category.name)) {
      texts.push(product.category.name);
    }
    if (product.description) texts.push(product.description);
    if (product.dimensions) texts.push(product.dimensions);
    for (const r of related) texts.push(r.name);
    for (const v of tVariants) {
      texts.push(v.color, v.size, v.packUnit);
      if (v.dimensions) texts.push(v.dimensions);
    }
    const tMap = await translateTexts(texts, locale);
    const tr = (s: string) => (s ? tMap.get(s.trim()) || s : s);
    tCategoryName = resolveLocalizedCategoryName(
      product.category.slug,
      product.category.name,
      locale,
      tr
    );
    tProductName = tr(product.name);
    tProductDesc = product.description ? tr(product.description) : "";
    tProductDim = product.dimensions ? tr(product.dimensions) : "";
    tRelated = related.map((r) => ({ ...r, name: tr(r.name) }));
    tVariants = tVariants.map((v) => {
      const tc = tr(v.color);
      const ts = tr(v.size);
      const tu = tr(v.packUnit);
      const td = v.dimensions ? tr(v.dimensions) : "";
      const isDefColor = !v.color || v.color === "Mặc định";
      return {
        ...v,
        color: tc,
        size: ts,
        dimensions: td,
        packUnit: tu,
        variantName: isDefColor
          ? ts
          : v.size === "Tiêu chuẩn"
            ? tc
            : `${ts} · ${tc}`,
      };
    });
  }

  const breadcrumbLd = buildBreadcrumbJsonLd([
    { name: ui.home, path: "/" },
    {
      name: tCategoryName,
      path: `/danh-muc/${product.category.slug}`,
    },
    { name: `${product.code} - ${tProductName}`, path: `/san-pham/${product.slug}` },
  ]);

  // Price-free Product JSON-LD (NEVER expose wholesale prices to Googlebot!)
  const productLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    sku: product.code,
    category: product.category.name,
    brand: {
      "@type": "Brand",
      name: product.brand.name || "LyePet WholeSale",
    },
    image: toAbsoluteUrl(
      getPublicSafeImageUrl(product.imageUrl, product.category.slug)
    ),
    description:
      product.description?.trim() ||
      `${product.name} (${product.code}) — Nguồn sỉ ${product.category.name} tại LyePet WholeSale.`,
  };

  return (
    <div className="space-y-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(productLd) }}
      />

      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-1 text-xs text-slate-500"
      >
        <Link href="/" className="font-semibold hover:text-teal-700">
          {ui.home}
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
        <Link
          href={`/danh-muc/${product.category.slug}`}
          className="font-semibold hover:text-teal-700"
        >
          {tCategoryName}
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
        <span className="font-bold text-slate-900">{product.code}</span>
      </nav>

      {/* Main Product Detail */}
      <ProductDetailClient
        product={{
          id: product.id,
          code: product.code,
          name: tProductName,
          slug: product.slug,
          description: tProductDesc,
          imageUrl: hideStampedPhoto ? "/brand-logo.png" : product.imageUrl,
          images: parsedImages,
          dimensions: tProductDim,
          categoryName: tCategoryName,
          categorySlug: product.category.slug,
          brandName: product.brand.name,
          totalStock,
          hideStampedPhoto,
          isAuthenticated,
          variants: tVariants.map((v) => ({
            id: v.id,
            sku: v.sku,
            variantName: v.variantName,
            color: v.color,
            size: v.size,
            dimensions: v.dimensions,
            imageUrl: hideStampedPhoto
              ? "/brand-logo.png"
              : v.imageUrl || parsedImages[0] || product.imageUrl,
            packUnit: v.packUnit,
            packSize: v.packSize,
            moq: v.moq,
            wholesalePrice: isAuthenticated ? v.wholesalePrice : null,
            tierPrices: isAuthenticated ? parseTierPrices(v.tierPricesJson) : [],
            stockQty: v.stockQty,
            stockStatus: v.stockStatus,
          })),
        }}
      />

      {/* Related Products (Internal SEO Linking) */}
      {tRelated.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              {ui.relatedProducts} ({tCategoryName})
            </h2>
            <Link
              href={`/danh-muc/${product.category.slug}`}
              className="text-xs font-bold text-teal-700 hover:underline"
            >
              {ui.viewMoreInCat} →
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {tRelated.map((r) => {
              const rImg =
                !isAuthenticated && isPriceStampedCategory(r.category.slug)
                  ? "/brand-logo.png"
                  : r.imageUrl || "/brand-logo.png";
              return (
                <Link
                  key={r.id}
                  href={`/san-pham/${r.slug}`}
                  className="group overflow-hidden rounded-xl border border-slate-200 bg-white p-2.5 transition-all hover:border-teal-500 hover:shadow-xs"
                >
                  <div className="aspect-square overflow-hidden rounded-lg bg-slate-50">
                    <img
                      src={rImg}
                      alt={r.name}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform group-hover:scale-105"
                    />
                  </div>
                  <div className="mt-2 font-mono text-[10px] font-bold text-teal-700">
                    {r.code}
                  </div>
                  <div className="mt-0.5 line-clamp-2 text-xs font-bold text-slate-900 group-hover:text-teal-700">
                    {r.name}
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
