export function isPriceStampedCategory(
  categorySlug: string | null | undefined
): boolean {
  return (categorySlug || "").trim().toLowerCase() === "ao";
}

export function getSiteUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://wholesale.lyepet.com";
  return raw.replace(/\/+$/, "");
}

/**
 * Safely serializes JSON-LD so `<`, `>`, `&`, and `</script>` cannot break out of script tags.
 */
export function safeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

export function getPublicSafeImageUrl(
  imageUrl: string | null | undefined,
  categorySlug: string | null | undefined
): string {
  if (isPriceStampedCategory(categorySlug)) {
    return "/brand-logo.png";
  }
  const clean = (imageUrl || "").trim();
  if (!clean) return "/brand-logo.png";
  return clean;
}

export function toAbsoluteUrl(pathOrUrl: string): string {
  if (!pathOrUrl) return `${getSiteUrl()}/brand-logo.png`;
  if (pathOrUrl.startsWith("https://") || pathOrUrl.startsWith("http://")) {
    return pathOrUrl;
  }
  return `${getSiteUrl()}${pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`}`;
}

export function buildOrganizationJsonLd(zaloPhone: string) {
  const siteUrl = getSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "WholesaleStore",
    name: "LyePet WholeSale",
    alternateName: "Tổng kho Phụ Kiện Thú Cưng LyePet WholeSale",
    url: siteUrl,
    logo: `${siteUrl}/brand-logo.png`,
    image: `${siteUrl}/brand-logo.png`,
    telephone: zaloPhone,
    description:
      "Tổng kho sỉ phụ kiện & quần áo thú cưng LyePet WholeSale — hơn 315+ mẫu sẵn kho, lên đơn sỉ nhanh cho Pet Shop & Spa Grooming toàn quốc, hỗ trợ gửi chành xe và xuất HĐĐT.",
    areaServed: {
      "@type": "Country",
      name: "Vietnam",
    },
  };
}

export function buildBreadcrumbJsonLd(
  items: Array<{ name: string; path: string }>
) {
  const siteUrl = getSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: it.name,
      item: `${siteUrl}${it.path.startsWith("/") ? it.path : `/${it.path}`}`,
    })),
  };
}

interface CategorySeoCopy {
  headline: string;
  intro: string;
  faqs: Array<{ q: string; a: string }>;
}

export function getCategorySeoCopy(
  categoryName: string,
  categorySlug: string,
  productCount: number
): CategorySeoCopy {
  const slug = categorySlug.toLowerCase();
  if (slug.includes("ao") || slug.includes("quan-ao")) {
    return {
      headline: `Nguồn sỉ ${categoryName} thú cưng giá tận kho (${productCount} mẫu)`,
      intro:
        "Tổng kho quần áo chó mèo LyePet WholeSale cung cấp đủ dây size từ XS đến 2XL, chất vải thoáng mát, form chuẩn dễ bán tại Pet Shop và Spa Grooming. Hàng sẵn kho số lượng lớn, dễ nhập trộn màu trộn size linh hoạt cho shop.",
      faqs: [
        {
          q: "Nhập sỉ quần áo thú cưng tại LyePet WholeSale có bắt buộc lấy nguyên dây size không?",
          a: "Shop được chọn linh hoạt từng màu, từng size ngay trên bảng đặt sỉ để tối ưu vốn quay vòng, chỉ cần tổng đơn từ 2.000.000₫ (khách quen được Admin hỗ trợ mở mức linh hoạt hơn).",
        },
        {
          q: "Làm sao xem bảng giá sỉ và ảnh gốc chi tiết của từng mẫu áo?",
          a: "Để bảo vệ quyền lợi bán lẻ của hệ thống Pet Shop đại lý, giá sỉ chỉ hiển thị khi đăng nhập tài khoản đại lý. Bạn có thể nhắn Zalo hoặc đăng ký mở tài khoản miễn phí trong 2 phút.",
        },
      ],
    };
  }
  if (slug.includes("balo") || slug.includes("van-chuyen") || slug.includes("tui")) {
    return {
      headline: `Tổng kho sỉ ${categoryName} chó mèo tận xưởng (${productCount} mẫu)`,
      intro:
        "Chuyên sỉ balo phi hành gia, túi vận chuyển 5 mặt thoáng khí, túi đeo chéo và giỏ xách thú cưng chất liệu dày dặn, khóa kéo bền bỉ. Dòng hàng chủ lực biên lợi nhuận cao cho Pet Shop, đóng thùng gọn và hỗ trợ gửi chành xe toàn quốc.",
      faqs: [
        {
          q: "Balo vận chuyển có sẵn nhiều màu để shop nhập trộn mẫu không?",
          a: "Tất cả mẫu đều cập nhật tồn kho thực tế theo từng màu sắc trên web. Shop có thể nhập trộn nhiều mã balo cùng phụ kiện khác trong cùng một đơn sỉ.",
        },
        {
          q: "Kho có hỗ trợ gửi chành xe đi tỉnh và xuất hóa đơn điện tử không?",
          a: "Có. LyePet WholeSale hỗ trợ đóng kiện gửi chành xe toàn quốc và xuất hóa đơn điện tử VAT đầy đủ cho hộ kinh doanh & công ty Pet Shop.",
        },
      ],
    };
  }
  return {
    headline: `Nguồn sỉ ${categoryName} thú cưng cho Pet Shop (${productCount} mẫu)`,
    intro: `Tổng kho LyePet WholeSale chuyên phân phối sỉ ${categoryName.toLowerCase()} chó mèo với ${productCount} mẫu sẵn kho, cập nhật tồn kho thời gian thực theo từng màu sắc & kích cỡ. Giá sỉ tận gốc tối ưu biên lợi nhuận cho chủ Pet Shop, cửa hàng phụ kiện và Spa thú cưng.`,
    faqs: [
      {
        q: `Điều kiện nhập sỉ ${categoryName.toLowerCase()} tại LyePet WholeSale là gì?`,
        a: "Đơn sỉ tối thiểu từ 2.000.000₫, được chọn trộn tự do nhiều mẫu mã, màu sắc và danh mục khác nhau trên hệ thống.",
      },
      {
        q: "Thời gian xác nhận đơn và giao hàng mất bao lâu?",
        a: "Ngay khi bạn gửi đơn trên web, Admin kho sẽ liên hệ qua Zalo để chốt tồn kho thực tế, gửi bill đối chiếu và lên phương án giao nội thành hoặc gửi chành xe trong ngày.",
      },
    ],
  };
}
