import { Suspense } from "react";
import { canAccessWholesale, getSessionUser } from "@/lib/auth";
import { queryCatalog } from "@/lib/catalog";
import { getServerLocale } from "@/lib/i18n/server-locale";
import { CatalogBrowser } from "@/components/CatalogBrowser";

export const dynamic = "force-dynamic";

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

  return (
    <Suspense
      fallback={
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
          Đang tải bảng giá sỉ...
        </div>
      }
    >
      <CatalogBrowser initialData={data} />
    </Suspense>
  );
}
