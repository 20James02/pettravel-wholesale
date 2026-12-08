import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ChevronRight,
  Clock,
  ArrowRight,
  Package,
  CalendarClock,
  EyeOff,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { canAccessWholesale, getSessionUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import {
  getAllPublishedGuides,
  getPreviewGuideBySlug,
  getPublishedGuideBySlug,
} from "@/lib/blog";
import { getServerLocale } from "@/lib/i18n/server-locale";
import { translateTexts } from "@/lib/i18n/translator";
import { getUiStrings } from "@/lib/i18n/ui-strings";
import {
  buildBreadcrumbJsonLd,
  getSiteUrl,
  isPriceStampedCategory,
  safeJsonLd,
} from "@/lib/seo";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ preview?: string }>;
}): Promise<Metadata> {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const isPreviewReq = sp?.preview === "1";

  let guide = await getPublishedGuideBySlug(slug);
  let isUnpublishedPreview = false;
  if (!guide && isPreviewReq) {
    const user = await getSessionUser();
    if (
      user &&
      user.status === "ACTIVE" &&
      !user.mustChangePassword &&
      hasPermission(user.role, "marketing:manage")
    ) {
      const preview = await getPreviewGuideBySlug(slug);
      if (preview) {
        guide = preview.guide;
        isUnpublishedPreview = preview.status !== "PUBLISHED";
      }
    }
  }

  const locale = await getServerLocale();
  if (!guide) {
    return { title: "Không tìm thấy bài viết | LyePet WholeSale" };
  }
  let metaTitle = guide.title;
  let metaDesc = guide.description;
  if (locale !== "vi") {
    const tMap = await translateTexts([guide.title, guide.description], locale);
    metaTitle = tMap.get(guide.title.trim()) || guide.title;
    metaDesc = tMap.get(guide.description.trim()) || guide.description;
  }
  const siteUrl = getSiteUrl();
  const canonical = `${siteUrl}/kien-thuc/${guide.slug}`;
  const ogImage = guide.coverImage
    ? guide.coverImage.startsWith("https://")
      ? guide.coverImage
      : `${siteUrl}${guide.coverImage}`
    : `${siteUrl}/brand-logo.png`;
  return {
    title: `${metaTitle} | LyePet WholeSale`,
    description: metaDesc,
    alternates: { canonical },
    ...(isUnpublishedPreview
      ? { robots: { index: false, follow: false } }
      : {}),
    openGraph: {
      type: "article",
      locale: locale === "vi" ? "vi_VN" : locale,
      url: canonical,
      siteName: "LyePet WholeSale",
      title: metaTitle,
      description: metaDesc,
      images: [
        {
          url: ogImage,
          width: 1200,
          height: 675,
          alt: metaTitle,
        },
      ],
    },
  };
}

function formatScheduledVn(iso: string): string {
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(iso));
}

export default async function GuideDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ preview?: string }>;
}) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const isPreviewReq = sp?.preview === "1";

  const [publishedGuide, rawAllGuides, locale, user] = await Promise.all([
    getPublishedGuideBySlug(slug),
    getAllPublishedGuides(),
    getServerLocale(),
    getSessionUser(),
  ]);

  let rawGuide = publishedGuide;
  let previewMeta: {
    status: "PUBLISHED" | "SCHEDULED" | "DRAFT";
    scheduledAt: string | null;
  } | null = null;

  const canPreview = Boolean(
    isPreviewReq &&
      user &&
      user.status === "ACTIVE" &&
      !user.mustChangePassword &&
      hasPermission(user.role, "marketing:manage")
  );

  if (!rawGuide && canPreview) {
    const previewData = await getPreviewGuideBySlug(slug);
    if (previewData) {
      rawGuide = previewData.guide;
      previewMeta = {
        status: previewData.status,
        scheduledAt: previewData.scheduledAt,
      };
    }
  }

  if (!rawGuide) notFound();
  const ui = getUiStrings(locale);

  const rawRelatedProducts = await prisma.product.findMany({
      where: {
        isActive: true,
        ...(rawGuide.relatedCategorySlug
          ? { category: { slug: rawGuide.relatedCategorySlug } }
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
    });

  let guide = rawGuide;
  let relatedProducts = rawRelatedProducts;
  let otherGuides = rawAllGuides
    .filter((g) => g.slug !== rawGuide.slug)
    .slice(0, 4);

  if (locale !== "vi") {
    const texts: string[] = [rawGuide.title, rawGuide.description, rawGuide.tag];
    for (const s of rawGuide.sections) {
      texts.push(
        s.heading,
        ...s.paragraphs,
        ...(s.bullets || []),
        ...(s.images || []).map((img) => img.caption)
      );
    }
    for (const f of rawGuide.faqs) {
      texts.push(f.q, f.a);
    }
    for (const rp of rawRelatedProducts) texts.push(rp.name);
    for (const og of otherGuides) texts.push(og.title, og.tag);

    const tMap = await translateTexts(texts, locale);
    const tr = (s: string) => (s ? tMap.get(s.trim()) || s : s);

    guide = {
      ...rawGuide,
      title: tr(rawGuide.title),
      description: tr(rawGuide.description),
      tag: tr(rawGuide.tag),
      sections: rawGuide.sections.map((s) => ({
        heading: tr(s.heading),
        paragraphs: s.paragraphs.map(tr),
        ...(s.bullets ? { bullets: s.bullets.map(tr) } : {}),
        ...(s.images
          ? {
              images: s.images.map((img) => ({
                ...img,
                caption: tr(img.caption),
              })),
            }
          : {}),
      })),
      faqs: rawGuide.faqs.map((f) => ({ q: tr(f.q), a: tr(f.a) })),
    };
    relatedProducts = rawRelatedProducts.map((rp) => ({
      ...rp,
      name: tr(rp.name),
    }));
    otherGuides = otherGuides.map((og) => ({
      ...og,
      title: tr(og.title),
      tag: tr(og.tag),
    }));
  }

  const isAuthenticated = canAccessWholesale(user);
  const siteUrl = getSiteUrl();

  const breadcrumbLd = buildBreadcrumbJsonLd([
    { name: ui.home, path: "/" },
    { name: ui.knowledgeHub, path: "/kien-thuc" },
    { name: guide.title, path: `/kien-thuc/${guide.slug}` },
  ]);

  const articleImage = guide.coverImage
    ? guide.coverImage.startsWith("https://")
      ? guide.coverImage
      : `${siteUrl}${guide.coverImage}`
    : `${siteUrl}/brand-logo.png`;

  const articleLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: guide.title,
    description: guide.description,
    image: [articleImage],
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
          {ui.home}
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
        <Link href="/kien-thuc" className="font-semibold hover:text-teal-700">
          {ui.knowledgeHub}
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
        <span className="truncate font-bold text-slate-900">{guide.tag}</span>
      </nav>

      {previewMeta && previewMeta.status !== "PUBLISHED" && (
        <div
          className={`mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-xs font-semibold ${
            previewMeta.status === "SCHEDULED"
              ? "border-indigo-200 bg-indigo-50 text-indigo-950"
              : "border-amber-200 bg-amber-50 text-amber-950"
          }`}
        >
          <div className="flex items-center gap-2">
            {previewMeta.status === "SCHEDULED" ? (
              <CalendarClock className="h-4 w-4 shrink-0 text-indigo-700" />
            ) : (
              <EyeOff className="h-4 w-4 shrink-0 text-amber-700" />
            )}
            <span>
              {previewMeta.status === "SCHEDULED" && previewMeta.scheduledAt
                ? `CHẾ ĐỘ XEM TRƯỚC NỘI BỘ — Bài viết đang hẹn giờ tự động xuất bản lúc ${formatScheduledVn(
                    previewMeta.scheduledAt
                  )} (GMT+7). Khách ngoài chưa thể xem.`
                : "CHẾ ĐỘ XEM TRƯỚC NỘI BỘ — Đây là bản nháp đang ẩn, chưa công khai trên /kien-thuc."}
            </span>
          </div>
          <Link
            href="/admin/posts"
            className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-slate-800 shadow-2xs hover:bg-slate-100"
          >
            Quản lý lịch đăng →
          </Link>
        </div>
      )}

      <article className="mx-auto max-w-4xl space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-7">
        <div className="space-y-2 border-b border-slate-100 pb-4">
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="rounded-full bg-teal-50 px-2.5 py-0.5 font-bold text-teal-800">
              {guide.tag}
            </span>
            <span className="inline-flex items-center gap-1 text-slate-400">
              <Clock className="h-3 w-3" /> {guide.readMinutes} {ui.minRead}
            </span>
          </div>
          <h1 className="text-xl font-bold leading-snug text-slate-900 sm:text-2xl">
            {guide.title}
          </h1>
          <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
            {guide.description}
          </p>
        </div>

        {guide.coverImage && (
          <figure className="overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-100">
            <div className="aspect-[16/9] w-full overflow-hidden">
              <img
                src={guide.coverImage}
                alt={guide.title}
                className="h-full w-full object-cover"
              />
            </div>
          </figure>
        )}

        <div className="space-y-6 text-xs leading-relaxed text-slate-700 sm:text-sm">
          {guide.sections.map((sec, idx) => (
            <section key={idx} className="space-y-3">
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
              {sec.images && sec.images.length > 0 && (
                <div
                  className={
                    sec.images.length >= 2
                      ? "grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2"
                      : "pt-1"
                  }
                >
                  {sec.images.map((img, iIdx) => {
                    const isCatalogProduct =
                      img.url.startsWith("/catalog-images/");
                    return (
                      <figure
                        key={iIdx}
                        className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs"
                      >
                        <div
                          className={
                            isCatalogProduct
                              ? "aspect-[4/3] w-full overflow-hidden bg-slate-50/70 p-2"
                              : "aspect-[16/9] w-full overflow-hidden bg-slate-100"
                          }
                        >
                          <img
                            src={img.url}
                            alt={img.caption || sec.heading}
                            loading="lazy"
                            className={
                              isCatalogProduct
                                ? "h-full w-full object-contain"
                                : "h-full w-full object-cover"
                            }
                          />
                        </div>
                        {img.caption && (
                          <figcaption className="border-t border-slate-100 bg-slate-50/70 px-3 py-2 text-center text-[11px] leading-snug text-slate-600 italic">
                            {img.caption}
                          </figcaption>
                        )}
                      </figure>
                    );
                  })}
                </div>
              )}
            </section>
          ))}
        </div>

        {guide.faqs.length > 0 && (
          <div className="border-t border-slate-100 pt-5">
            <h2 className="text-sm font-bold text-slate-900">
              {ui.faqTitle}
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
              {ui.hubCtaTitle}
            </div>
            <div className="text-teal-900/80">
              {ui.hubCtaDesc}
            </div>
          </div>
          <Link
            href="/chinh-sach-si"
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800"
          >
            {ui.hubCtaBtn} <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </article>

      {/* Live In-Stock Related Products */}
      {relatedProducts.length > 0 && (
        <section className="mx-auto max-w-4xl space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Package className="h-4 w-4 text-teal-700" />
              {ui.relatedProducts}
            </h2>
            <Link
              href={
                guide.relatedCategorySlug
                  ? `/danh-muc/${guide.relatedCategorySlug}`
                  : "/"
              }
              className="text-xs font-bold text-teal-700 hover:underline"
            >
              {ui.viewMoreInCat} →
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
        <h2 className="text-sm font-bold text-slate-900">{ui.otherGuides}</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {otherGuides.map((og) => (
            <Link
              key={og.slug}
              href={`/kien-thuc/${og.slug}`}
              className="group overflow-hidden rounded-xl border border-slate-200 bg-white text-xs transition-all hover:border-teal-500 hover:shadow-xs"
            >
              {og.coverImage && (
                <div className="aspect-[16/9] w-full overflow-hidden border-b border-slate-100 bg-slate-100">
                  <img
                    src={og.coverImage}
                    alt={og.title}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                </div>
              )}
              <div className="p-3">
                <div className="text-[10px] font-bold text-teal-700">{og.tag}</div>
                <div className="mt-1 line-clamp-2 font-bold text-slate-900 group-hover:text-teal-700">
                  {og.title}
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
