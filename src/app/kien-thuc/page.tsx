import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, ChevronRight, Clock, ArrowRight } from "lucide-react";
import { getAllPublishedGuides } from "@/lib/blog";
import { buildBreadcrumbJsonLd, getSiteUrl, safeJsonLd } from "@/lib/seo";
import { getServerLocale } from "@/lib/i18n/server-locale";
import { translateTexts } from "@/lib/i18n/translator";
import { getUiStrings } from "@/lib/i18n/ui-strings";

export const dynamic = "force-dynamic";

const SITE_URL = getSiteUrl();

export const metadata: Metadata = {
  title: "Cẩm Nang Mở Pet Shop & Nhập Sỉ Phụ Kiện Thú Cưng | LyePet WholeSale",
  description:
    "Tổng hợp kinh nghiệm thực chiến cho chủ Pet Shop & Spa Grooming: bảng size quần áo chó mèo XS–2XL, cơ cấu nhập hàng quay vòng nhanh, chọn nguồn sỉ balo & phụ kiện tận kho.",
  alternates: { canonical: `${SITE_URL}/kien-thuc` },
};

export default async function KnowledgeHubPage() {
  const [rawGuides, locale] = await Promise.all([
    getAllPublishedGuides(),
    getServerLocale(),
  ]);
  const ui = getUiStrings(locale);

  let guides = rawGuides;
  if (locale !== "vi" && rawGuides.length > 0) {
    const texts: string[] = [];
    for (const g of rawGuides) {
      texts.push(g.title, g.description, g.tag);
    }
    const tMap = await translateTexts(texts, locale);
    const tr = (s: string) => (s ? tMap.get(s.trim()) || s : s);
    guides = rawGuides.map((g) => ({
      ...g,
      title: tr(g.title),
      description: tr(g.description),
      tag: tr(g.tag),
    }));
  }

  const breadcrumbLd = buildBreadcrumbJsonLd([
    { name: ui.home, path: "/" },
    { name: ui.knowledgeHub, path: "/kien-thuc" },
  ]);

  return (
    <div className="space-y-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbLd) }}
      />

      <nav
        aria-label="Breadcrumb"
        className="flex items-center gap-1 text-xs text-slate-500"
      >
        <Link href="/" className="font-semibold hover:text-teal-700">
          {ui.home}
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
        <span className="font-bold text-teal-800">
          {ui.knowledgeHub}
        </span>
      </nav>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex items-center gap-2 text-xs font-bold text-teal-700">
          <BookOpen className="h-4 w-4" />
          {ui.hubEyebrow}
        </div>
        <h1 className="mt-2 text-xl font-bold text-slate-900 sm:text-2xl">
          {ui.hubTitle}
        </h1>
        <p className="mt-1.5 max-w-3xl text-xs leading-relaxed text-slate-600 sm:text-sm">
          {ui.hubSubtitle}
        </p>
      </section>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {guides.map((g) => (
          <Link
            key={g.slug}
            href={`/kien-thuc/${g.slug}`}
            className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition-all hover:border-teal-500 hover:shadow-md"
          >
            <div>
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="rounded-full bg-teal-50 px-2.5 py-0.5 font-bold text-teal-800">
                  {g.tag}
                </span>
                <span className="inline-flex items-center gap-1 text-slate-400">
                  <Clock className="h-3 w-3" /> {g.readMinutes} {ui.minRead}
                </span>
              </div>
              <h2 className="mt-3 text-base font-bold leading-snug text-slate-900 group-hover:text-teal-700">
                {g.title}
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                {g.description}
              </p>
            </div>
            <div className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-teal-700">
              {ui.readDetail} <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
            </div>
          </Link>
        ))}
      </div>

      {/* Bottom B2B CTA */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-teal-200 bg-teal-50/70 p-5">
        <div className="space-y-1">
          <h2 className="text-sm font-bold text-teal-950">
            {ui.hubCtaTitle}
          </h2>
          <p className="text-xs text-teal-900/80">
            {ui.hubCtaDesc}
          </p>
        </div>
        <Link
          href="/chinh-sach-si"
          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-teal-800"
        >
          {ui.hubCtaBtn} <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </section>
    </div>
  );
}
