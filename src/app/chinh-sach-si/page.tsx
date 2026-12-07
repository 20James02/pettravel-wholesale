import type { Metadata } from "next";
import Link from "next/link";
import {
  ChevronRight,
  Layers,
  Truck,
  ShieldCheck,
  ReceiptText,
  Crown,
  PackageCheck,
} from "lucide-react";
import { WholesaleLeadForm } from "@/components/WholesaleLeadForm";
import { buildBreadcrumbJsonLd, getSiteUrl, safeJsonLd } from "@/lib/seo";
import { getServerLocale } from "@/lib/i18n/server-locale";
import { translateTexts } from "@/lib/i18n/translator";
import { getUiStrings } from "@/lib/i18n/ui-strings";

export const dynamic = "force-dynamic";

const SITE_URL = getSiteUrl();

export const metadata: Metadata = {
  title: "Chính Sách Nhập Sỉ Phụ Kiện & Quần Áo Thú Cưng | LyePet WholeSale",
  description:
    "Chính sách bán sỉ tận kho LyePet WholeSale dành cho Pet Shop, Spa Grooming & Cửa hàng thú cưng: 315+ mẫu sẵn kho, nhập trộn màu size từ 2 triệu, gửi chành xe toàn quốc và xuất HĐĐT.",
  alternates: { canonical: `${SITE_URL}/chinh-sach-si` },
};

const WHOLESALE_FAQS = [
  {
    q: "Đơn hàng sỉ tối thiểu tại LyePet WholeSale là bao nhiêu?",
    a: "Đơn sỉ tối thiểu từ 2.000.000₫, bạn được chọn trộn tự do nhiều mẫu mã, màu sắc và size khác nhau để tối ưu vốn quay vòng cho Pet Shop. Đại lý thân thiết nhập đều sẽ được Admin mở hạn mức linh hoạt hơn.",
  },
  {
    q: "Quần áo thú cưng có bắt buộc phải lấy nguyên dây size không?",
    a: "Không bắt buộc. Bạn có thể chọn đúng các size bán chạy tại khu vực của shop (VD: tập trung S–M–L cho Poodle/Corgi/Mèo) ngay trên bảng đặt hàng trực tuyến.",
  },
  {
    q: "LyePet WholeSale có hỗ trợ gửi chành xe đi tỉnh không?",
    a: "Có. Kho đóng thùng cẩn thận, hỗ trợ giao ra chành xe theo chỉ định của đại lý (Phương Trang, Tô Châu, nhà xe liên tỉnh...) hoặc giao nhanh nội thành, xuất kèm Bill đối chiếu rõ từng mã SKU.",
  },
  {
    q: "Shop mới chuẩn bị mở Pet Shop chưa rành nguồn hàng có được tư vấn combo bán chạy không?",
    a: "Có. Đội ngũ Sale giàu kinh nghiệm Pet Shop sẽ gợi ý cơ cấu hàng quay vòng nhanh (balo vận chuyển, quần áo, dây dắt, phụ kiện thiết yếu) phù hợp ngân sách khai trương của bạn.",
  },
  {
    q: "Kho có xuất Hóa đơn điện tử (VAT) cho Hộ kinh doanh / Công ty không?",
    a: "Có. Hệ thống hỗ trợ gửi yêu cầu xuất HĐĐT trực tiếp trên từng đơn hàng, duyệt bản nháp trước khi phát hành và tải file PDF ngay trong mục Đơn hàng.",
  },
];

export default async function WholesalePolicyPage() {
  const locale = await getServerLocale();
  const ui = getUiStrings(locale);

  const rawBenefits = [
    {
      icon: Layers,
      title: "Trộn mẫu từ 2.000.000₫",
      desc: "Tự do chọn màu, chọn size bán chạy — không ép ôm lô tồn vốn.",
    },
    {
      icon: PackageCheck,
      title: "Tồn kho cập nhật Live",
      desc: "Thấy rõ số lượng còn lại từng SKU trước khi chốt đơn cho khách.",
    },
    {
      icon: Truck,
      title: "Đóng kiện & Gửi chành xe",
      desc: "Hỗ trợ gửi chành xe toàn quốc, xuất Bill đối chiếu PNG/PDF sắc nét.",
    },
    {
      icon: ReceiptText,
      title: "Hóa đơn điện tử đầy đủ",
      desc: "Duyệt bản nháp & tải PDF HĐĐT ngay trên trang quản lý đơn hàng.",
    },
    {
      icon: Crown,
      title: "Hạng Đại lý & Voucher Freeship",
      desc: "Tích lũy doanh số tự động lên hạng, nhận mã ưu đãi & Freeship riêng.",
    },
    {
      icon: ShieldCheck,
      title: "Bảo mật giá sỉ 100%",
      desc: "Khách lẻ không thể xem giá sỉ — giữ trọn biên lợi nhuận cho Pet Shop.",
    },
  ];

  const rawSteps = [
    {
      step: "01",
      title: "Gửi thông tin cửa hàng (30 giây)",
      desc: "Điền form bên cạnh hoặc nhắn trực tiếp Admin để xác nhận mô hình Pet Shop / Spa.",
    },
    {
      step: "02",
      title: "Cấp tài khoản mở khóa giá sỉ Live",
      desc: "Xem toàn bộ giá sỉ theo bậc số lượng, tồn kho thực tế 315+ mẫu và chọn trộn màu/size.",
    },
    {
      step: "03",
      title: "Đóng kiện giao chành xe & Xuất Bill / HĐĐT",
      desc: "Kho soạn hàng chuẩn SKU, gửi Bill đối chiếu PNG/PDF và hỗ trợ xuất Hóa đơn điện tử.",
    },
  ];

  let benefits = rawBenefits;
  let faqs = WHOLESALE_FAQS;
  let steps = rawSteps;
  if (locale !== "vi") {
    const texts: string[] = [];
    for (const b of rawBenefits) texts.push(b.title, b.desc);
    for (const f of WHOLESALE_FAQS) texts.push(f.q, f.a);
    for (const s of rawSteps) texts.push(s.title, s.desc);
    const tMap = await translateTexts(texts, locale);
    const tr = (s: string) => (s ? tMap.get(s.trim()) || s : s);
    benefits = rawBenefits.map((b) => ({
      ...b,
      title: tr(b.title),
      desc: tr(b.desc),
    }));
    faqs = WHOLESALE_FAQS.map((f) => ({ q: tr(f.q), a: tr(f.a) }));
    steps = rawSteps.map((s) => ({
      ...s,
      title: tr(s.title),
      desc: tr(s.desc),
    }));
  }

  const breadcrumbLd = buildBreadcrumbJsonLd([
    { name: ui.home, path: "/" },
    { name: ui.wholesalePolicy, path: "/chinh-sach-si" },
  ]);

  const faqLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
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

      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="flex items-center gap-1 text-xs text-slate-500"
      >
        <Link href="/" className="font-semibold hover:text-teal-700">
          {ui.home}
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
        <span className="font-bold text-teal-800">
          {ui.wholesalePolicy}
        </span>
      </nav>

      {/* Hero + Lead Form */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
        <div className="flex flex-col gap-4 lg:col-span-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
            <span className="inline-flex items-center rounded-full bg-teal-50 px-3 py-1 text-[11px] font-bold text-teal-800">
              {ui.policyHeroBadge}
            </span>
            <h1 className="mt-3 text-xl font-bold leading-snug text-slate-900 sm:text-2xl">
              {ui.policyHeroTitle}
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 sm:text-sm">
              {ui.policyHeroDesc}
            </p>

            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {benefits.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="rounded-xl border border-slate-100 bg-slate-50/70 p-3"
                  >
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                      <Icon className="h-4 w-4 shrink-0 text-teal-700" />
                      {item.title}
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                      {item.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-1 flex-col justify-between rounded-2xl border border-teal-200/80 bg-gradient-to-br from-teal-900 to-slate-900 p-5 text-white shadow-xs sm:p-6">
            <div className="space-y-3">
              {steps.map((s) => (
                <div key={s.step} className="flex items-start gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-teal-500/25 font-mono text-[11px] font-extrabold text-teal-200 ring-1 ring-teal-400/30">
                    {s.step}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white">{s.title}</div>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-slate-300">
                      {s.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
              <span className="text-[11px] font-medium text-teal-200">
                LyePet WholeSale B2B · 315+ SKUs
              </span>
              <Link
                href="/"
                className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-white/20"
              >
                {ui.showProductsBtn}
                <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>

        {/* Right: 30-second Lead Form */}
        <div className="flex flex-col lg:col-span-6 [&>form]:flex-1">
          <WholesaleLeadForm />
        </div>
      </div>

      {/* FAQ Section */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <h2 className="text-base font-bold text-slate-900">
          {ui.faqTitle} — LyePet WholeSale
        </h2>
        <div className="mt-4 divide-y divide-slate-100">
          {faqs.map((faq, i) => (
            <div key={i} className="py-3.5 first:pt-0 last:pb-0">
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
