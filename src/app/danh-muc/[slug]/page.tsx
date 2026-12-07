import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, ShieldCheck, Truck, Layers } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { canAccessWholesale, getSessionUser } from "@/lib/auth";
import {
  isCustomOrRenamedCategory,
  queryCatalog,
  resolveLocalizedCategoryName,
} from "@/lib/catalog";
import { getServerLocale } from "@/lib/i18n/server-locale";
import { getUiStrings } from "@/lib/i18n/ui-strings";
import { translateTexts } from "@/lib/i18n/translator";
import { CatalogBrowser } from "@/components/CatalogBrowser";
import {
  buildBreadcrumbJsonLd,
  getCategorySeoCopy,
  getPublicSafeImageUrl,
  getSiteUrl,
  safeJsonLd,
  toAbsoluteUrl,
} from "@/lib/seo";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const [{ slug }, locale] = await Promise.all([params, getServerLocale()]);
  const category = await prisma.category.findUnique({
    where: { slug },
    select: {
      id: true,
      name: true,
      slug: true,
      products: {
        where: { isActive: true },
        select: { imageUrl: true },
        take: 1,
      },
      _count: { select: { products: { where: { isActive: true } } } },
    },
  });

  if (!category) {
    return { title: "LyePet WholeSale" };
  }

  const copy = getCategorySeoCopy(
    category.name,
    category.slug,
    category._count.products
  );
  let headline = copy.headline;
  let intro = copy.intro;
  if (locale !== "vi") {
    const tMap = await translateTexts([copy.headline, copy.intro], locale);
    headline = tMap.get(copy.headline.trim()) || copy.headline;
    intro = tMap.get(copy.intro.trim()) || copy.intro;
  }
  const siteUrl = getSiteUrl();
  const canonical = `${siteUrl}/danh-muc/${category.slug}`;
  const ogImg = toAbsoluteUrl(
    getPublicSafeImageUrl(category.products[0]?.imageUrl, category.slug)
  );

  return {
    title: `${headline} | LyePet WholeSale`,
    description: intro,
    alternates: { canonical },
    openGraph: {
      type: "website",
      locale: "vi_VN",
      url: canonical,
      siteName: "LyePet WholeSale",
      title: `${copy.headline} | LyePet WholeSale`,
      description: copy.intro,
      images: [{ url: ogImg, width: 1200, height: 630, alt: copy.headline }],
    },
  };
}

export default async function CategorySeoPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ q?: string; stock?: string; tag?: string; sort?: string }>;
}) {
  const [{ slug }, sp, locale, user] = await Promise.all([
    params,
    searchParams,
    getServerLocale(),
    getSessionUser(),
  ]);
  const [category, allCategories] = await Promise.all([
    prisma.category.findUnique({
      where: { slug },
      select: { id: true, name: true, slug: true },
    }),
    prisma.category.findMany({
      orderBy: { sortOrder: "asc" },
      select: {
        id: true,
        name: true,
        slug: true,
        _count: { select: { products: { where: { isActive: true } } } },
      },
    }),
  ]);

  if (!category) notFound();

  const isAuthenticated = canAccessWholesale(user);
  const catalogData = await queryCatalog(
    {
      category: category.slug,
      q: sp.q,
      stock: sp.stock,
      tag: sp.tag,
      sort: sp.sort,
    },
    isAuthenticated,
    locale
  );
  const copy = getCategorySeoCopy(
    category.name,
    category.slug,
    catalogData.products.length
  );
  const ui = getUiStrings(locale);
  let tCategoryName = category.name;
  let tHeadline = copy.headline;
  let tIntro = copy.intro;
  let tFaqs = copy.faqs;
  let siblingTranslationMap = new Map<string, string>();

  if (locale !== "vi") {
    const texts = [copy.headline, copy.intro];
    if (isCustomOrRenamedCategory(category.slug, category.name)) {
      texts.push(category.name);
    }
    for (const c of allCategories) {
      if (
        c._count.products > 0 &&
        isCustomOrRenamedCategory(c.slug, c.name)
      ) {
        texts.push(c.name);
      }
    }
    for (const f of copy.faqs) {
      texts.push(f.q, f.a);
    }
    siblingTranslationMap = await translateTexts(texts, locale);
    const tr = (s: string) => siblingTranslationMap.get(s.trim()) || s;
    tCategoryName = resolveLocalizedCategoryName(
      category.slug,
      category.name,
      locale,
      tr
    );
    tHeadline = tr(copy.headline);
    tIntro = tr(copy.intro);
    tFaqs = copy.faqs.map((f) => ({ q: tr(f.q), a: tr(f.a) }));
  } else {
    tCategoryName = category.name;
  }

  const breadcrumbLd = buildBreadcrumbJsonLd([
    { name: ui.home, path: "/" },
    { name: tCategoryName, path: `/danh-muc/${category.slug}` },
  ]);

  const faqLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: tFaqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: f.a,
      },
    })),
  };

  return (
    <div className="space-y-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(faqLd) }}
      />

      {/* SEO Hero + Breadcrumb */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <nav
          aria-label="Breadcrumb"
          className="flex flex-wrap items-center gap-1 text-xs text-slate-500"
        >
          <Link href="/" className="font-semibold hover:text-teal-700">
            {ui.home}
          </Link>
          <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
          <span className="font-bold text-teal-800">{tCategoryName}</span>
        </nav>

        <h1 className="mt-2 text-lg font-bold text-slate-900 sm:text-xl">
          {tHeadline}
        </h1>
        <p className="mt-1.5 max-w-3xl text-xs leading-relaxed text-slate-600 sm:text-sm">
          {tIntro}
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-teal-800">
          <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-1">
            <Layers className="h-3.5 w-3.5" /> {ui.promiseMix2m}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-1">
            <Truck className="h-3.5 w-3.5" /> {ui.promiseCargo}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-1">
            <ShieldCheck className="h-3.5 w-3.5" /> {ui.promiseEinvoice}
          </span>
        </div>

        {/* Crawlable sibling category links */}
        <div className="mt-3.5 flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
          {allCategories
            .filter((c) => c._count.products > 0)
            .map((c) => {
              const cName = resolveLocalizedCategoryName(
                c.slug,
                c.name,
                locale,
                (s) => siblingTranslationMap.get(s.trim()) || s
              );
              return (
                <Link
                  key={c.id}
                  href={`/danh-muc/${c.slug}`}
                  className={`rounded-full px-3 py-1 text-[11px] font-bold transition-colors ${
                    c.slug === category.slug
                      ? "bg-teal-700 text-white"
                      : "border border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-600 hover:text-teal-700"
                  }`}
                >
                  {cName} ({c._count.products})
                </Link>
              );
            })}
        </div>
      </section>

      {/* Live Catalog filtered to this category */}
      <Suspense
        fallback={
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
            {ui.searchingStatus}
          </div>
        }
      >
        <CatalogBrowser initialData={catalogData} />
      </Suspense>

      {/* Pet Shop Wholesale FAQ */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="text-sm font-bold text-slate-900">
          {ui.faqTitle} — {tCategoryName}
        </h2>
        <div className="mt-3 divide-y divide-slate-100">
          {tFaqs.map((faq, idx) => (
            <div key={idx} className="py-3 first:pt-0 last:pb-0">
              <h3 className="text-xs font-bold text-slate-900 sm:text-sm">
                {faq.q}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                {faq.a}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
