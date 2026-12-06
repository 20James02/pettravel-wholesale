import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { canAccessWholesale, getSessionUser } from "@/lib/auth";
import { queryCatalog } from "@/lib/catalog";
import { getServerLocale } from "@/lib/i18n/server-locale";
import { CatalogBrowser } from "@/components/CatalogBrowser";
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
    <div className="space-y-6">
      <Suspense
        fallback={
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
            Đang tải bảng giá sỉ...
          </div>
        }
      >
        <CatalogBrowser initialData={data} />
      </Suspense>

      {/* Crawlable SEO Category Directory & B2B Footer */}
      <footer className="rounded-2xl border border-slate-200 bg-white p-5 text-xs text-slate-600 shadow-xs print:hidden">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
          <div className="space-y-1.5 md:col-span-5">
            <div className="text-sm font-bold text-slate-900">
              LyePet WholeSale — Tổng kho sỉ phụ kiện &amp; quần áo thú cưng
            </div>
            <p className="leading-relaxed text-slate-500">
              Chuyên cung cấp nguồn hàng sỉ tận kho cho Pet Shop, Spa Grooming và cửa hàng phụ kiện thú cưng toàn quốc. Hơn 315+ mẫu sẵn kho, nhập trộn màu trộn size linh hoạt, gửi chành xe nhanh và hỗ trợ xuất HĐĐT.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <Link
                href="/chinh-sach-si"
                className="inline-flex items-center rounded-lg bg-teal-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-teal-800"
              >
                Chính sách sỉ &amp; Đăng ký đại lý →
              </Link>
              <Link
                href="/kien-thuc"
                className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:border-teal-600 hover:text-teal-700"
              >
                Cẩm nang mở Pet Shop
              </Link>
            </div>
          </div>
          <div className="space-y-2 md:col-span-7">
            <div className="font-bold text-slate-800">
              Danh mục nguồn hàng sỉ phổ biến
            </div>
            <div className="flex flex-wrap gap-1.5">
              {data.facets.categories.map((c) => (
                <Link
                  key={c.slug}
                  href={`/danh-muc/${c.slug}`}
                  className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-teal-600 hover:text-teal-700"
                >
                  Sỉ {c.name} ({c.count})
                </Link>
              ))}
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
