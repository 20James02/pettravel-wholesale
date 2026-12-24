import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { canAccessWholesale, getSessionUser } from "@/lib/auth";
import { queryCatalog } from "@/lib/catalog";
import { getServerLocale } from "@/lib/i18n/server-locale";
import { DICTIONARIES } from "@/lib/i18n/dictionaries";
import { getUiStrings } from "@/lib/i18n/ui-strings";
import { CatalogBrowser } from "@/components/CatalogBrowser";
import { FooterContactCard } from "@/components/FooterContactCard";
import { getSiteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: {
    canonical: `${getSiteUrl()}/`,
  },
};

interface HomePageProps {
  searchParams: Promise<{
    q?: string;
    category?: string;
    brand?: string;
    stock?: string;
    tag?: string;
    sort?: string;
  }>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const [user, sp, locale] = await Promise.all([
    getSessionUser(),
    searchParams,
    getServerLocale(),
  ]);

  if (user?.role === "DROPSHIP") {
    redirect("/dropship");
  }

  const data = await queryCatalog(
    {
      q: sp.q,
      category: sp.category,
      brand: sp.brand,
      stock: sp.stock,
      tag: sp.tag,
      sort: sp.sort,
    },
    canAccessWholesale(user),
    locale
  );

  const ui = getUiStrings(locale);
  const catDict = DICTIONARIES[locale]?.categories || {};

  return (
    <div className="space-y-6">
      <Suspense
        fallback={
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
            {ui.searchingStatus}
          </div>
        }
      >
        <CatalogBrowser initialData={data} />
      </Suspense>

      {/* Crawlable SEO Category Directory & B2B Footer */}
      <footer className="rounded-2xl border border-slate-200 bg-white p-5 text-xs text-slate-600 shadow-xs print:hidden">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
          <div className="space-y-3 md:col-span-5">
            <div className="space-y-1.5">
              <div className="text-sm font-bold text-slate-900">
                {ui.footerTagline}
              </div>
              <p className="leading-relaxed text-slate-500">
                {ui.footerDesc}
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <Link
                  href="/chinh-sach-si"
                  className="inline-flex items-center rounded-lg bg-teal-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-teal-800"
                >
                  {ui.wholesalePolicy} →
                </Link>
                <Link
                  href="/kien-thuc"
                  className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:border-teal-600 hover:text-teal-700"
                >
                  {ui.knowledgeHub}
                </Link>
              </div>
            </div>
            <FooterContactCard />
          </div>
          <div className="space-y-2 md:col-span-7">
            <div className="font-bold text-slate-800">
              {ui.footerCategories}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {data.facets.categories.map((c) => (
                <Link
                  key={c.slug}
                  href={`/danh-muc/${c.slug}`}
                  className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-teal-600 hover:text-teal-700"
                >
                  {catDict[c.slug] || c.name} ({c.count})
                </Link>
              ))}
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
