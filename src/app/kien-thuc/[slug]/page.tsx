import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, Clock, ArrowRight, Package } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { canAccessWholesale, getSessionUser } from "@/lib/auth";
import { getAllPublishedGuides, getPublishedGuideBySlug } from "@/lib/blog";
import {
  buildBreadcrumbJsonLd,
  getSiteUrl,
  isPriceStampedCategory,
  safeJsonLd,
} from "@/lib/seo";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const guide = await getPublishedGuideBySlug(slug);
  if (!guide) {
    return { title: "Không tìm thấy bài viết | LyePet WholeSale" };
  }
  const siteUrl = getSiteUrl();
  const canonical = `${siteUrl}/kien-thuc/${guide.slug}`;
  return {
    title: `${guide.title} | LyePet WholeSale`,
    description: guide.description,
    alternates: { canonical },
    openGraph: {
      type: "article",
      locale: "vi_VN",
      url: canonical,
      siteName: "LyePet WholeSale",
      title: guide.title,
      description: guide.description,
      images: [
        {
          url: `${siteUrl}/brand-logo.png`,
          width: 1200,
          height: 630,
          alt: guide.title,
        },
      ],
    },
  };
}

export default async function GuideDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [guide, allGuides] = await Promise.all([
    getPublishedGuideBySlug(slug),
    getAllPublishedGuides(),
  ]);
  if (!guide) notFound();

  const [user, relatedProducts] = await Promise.all([
    getSessionUser(),
    prisma.product.findMany({
      where: {
        isActive: true,
        ...(guide.relatedCategorySlug
          ? { category: { slug: guide.relatedCategorySlug } }
          : {}),
      },
      select: {
        id: true,
        code: true,
        name: true,
        slug: true,
        imageUrl: true,
        category: { select: { name: true, slug: true } },
      },
      orderBy: { code: "asc" },
      take: 6,
    }),
  ]);

  const isAuthenticated = canAccessWholesale(user);
  const siteUrl = getSiteUrl();

  const breadcrumbLd = buildBreadcrumbJsonLd([
    { name: "Trang chủ", path: "/" },
    { name: "Cẩm nang Pet Shop", path: "/kien-thuc" },
    { name: guide.title, path: `/kien-thuc/${guide.slug}` },
  ]);

  const articleLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: guide.title,
    description: guide.description,
    datePublished: guide.publishedAt,
    author: {
      "@type": "Organization",
      name: "LyePet WholeSale",
    },
    publisher: {
      "@type": "Organization",
      name: "LyePet WholeSale",
      logo: { "@type": "ImageObject", url: `${siteUrl}/brand-logo.png` },
    },
  };

  const faqLd =
    guide.faqs.length > 0
      ? {
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: guide.faqs.map((f) => ({
            "@type": "Question",
            name: f.q,
            acceptedAnswer: { "@type": "Answer", text: f.a },
          })),
        }
      : null;

  const otherGuides = allGuides
    .filter((g) => g.slug !== guide.slug)
    .slice(0, 4);

  return (
    <div className="space-y-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(articleLd) }}
      />
      {faqLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonLd(faqLd) }}
        />
      )}

      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-1 text-xs text-slate-500"
      >
        <Link href="/" className="font-semibold hover:text-teal-700">
          Trang chủ
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
        <Link href="/kien-thuc" className="font-semibold hover:text-teal-700">
          Cẩm nang Pet Shop
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
        <span className="truncate font-bold text-slate-900">{guide.tag}</span>
      </nav>

      <article className="mx-auto max-w-4xl space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-7">
        <div className="space-y-2 border-b border-slate-100 pb-4">
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="rounded-full bg-teal-50 px-2.5 py-0.5 font-bold text-teal-800">
              {guide.tag}
            </span>
            <span className="inline-flex items-center gap-1 text-slate-400">
              <Clock className="h-3 w-3" /> {guide.readMinutes} phút đọc
            </span>
          </div>
          <h1 className="text-xl font-bold leading-snug text-slate-900 sm:text-2xl">
            {guide.title}
          </h1>
          <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
            {guide.description}
          </p>
        </div>

        <div className="space-y-5 text-xs leading-relaxed text-slate-700 sm:text-sm">
          {guide.sections.map((sec, idx) => (
            <section key={idx} className="space-y-2.5">
              <h2 className="text-base font-bold text-slate-900">
                {sec.heading}
              </h2>
              {sec.paragraphs.map((p, pIdx) => (
                <p key={pIdx}>{p}</p>
              ))}
              {sec.bullets && sec.bullets.length > 0 && (
                <ul className="space-y-1.5 rounded-xl bg-slate-50 p-4 text-xs sm:text-sm">
                  {sec.bullets.map((b, bIdx) => (
                    <li key={bIdx} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-600" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>

        {guide.faqs.length > 0 && (
          <div className="border-t border-slate-100 pt-5">
            <h2 className="text-sm font-bold text-slate-900">
              Giải đáp nhanh cho chủ Pet Shop
            </h2>
            <div className="mt-3 divide-y divide-slate-100">
              {guide.faqs.map((f, i) => (
                <div key={i} className="py-3 first:pt-0 last:pb-0">
                  <h3 className="text-xs font-bold text-slate-900 sm:text-sm">
                    {f.q}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    {f.a}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Inline B2B CTA */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-200 bg-teal-50/70 p-4">
          <div className="text-xs">
            <div className="font-bold text-teal-950">
              Xem bảng giá sỉ tận kho &amp; tồn kho thực tế?
            </div>
            <div className="text-teal-900/80">
              Đăng ký mở tài khoản đại lý LyePet WholeSale miễn phí trong 30 giây.
            </div>
          </div>
          <Link
            href="/chinh-sach-si"
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800"
          >
            Đăng ký nhận bảng giá sỉ <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </article>

      {/* Live In-Stock Related Products */}
      {relatedProducts.length > 0 && (
        <section className="mx-auto max-w-4xl space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Package className="h-4 w-4 text-teal-700" />
              Mẫu hàng liên quan đang sẵn kho
            </h2>
            <Link
              href={
                guide.relatedCategorySlug
                  ? `/danh-muc/${guide.relatedCategorySlug}`
                  : "/"
              }
              className="text-xs font-bold text-teal-700 hover:underline"
            >
              Xem toàn bộ kho →
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {relatedProducts.map((p) => {
              const img =
                !isAuthenticated && isPriceStampedCategory(p.category.slug)
                  ? "/brand-logo.png"
                  : p.imageUrl || "/brand-logo.png";
              return (
                <Link
                  key={p.id}
                  href={`/san-pham/${p.slug}`}
                  className="group overflow-hidden rounded-xl border border-slate-200 bg-white p-2.5 transition-all hover:border-teal-500 hover:shadow-xs"
                >
                  <div className="aspect-square overflow-hidden rounded-lg bg-slate-50">
                    <img
                      src={img}
                      alt={p.name}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform group-hover:scale-105"
                    />
                  </div>
                  <div className="mt-2 font-mono text-[10px] font-bold text-teal-700">
                    {p.code}
                  </div>
                  <div className="mt-0.5 line-clamp-2 text-xs font-bold text-slate-900 group-hover:text-teal-700">
                    {p.name}
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Other Guides */}
      <section className="mx-auto max-w-4xl space-y-2.5">
        <h2 className="text-sm font-bold text-slate-900">Bài viết khác cho chủ Pet Shop</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {otherGuides.map((og) => (
            <Link
              key={og.slug}
              href={`/kien-thuc/${og.slug}`}
              className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs transition-colors hover:border-teal-500"
            >
              <div className="text-[10px] font-bold text-teal-700">{og.tag}</div>
              <div className="mt-1 line-clamp-2 font-bold text-slate-900">
                {og.title}
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
