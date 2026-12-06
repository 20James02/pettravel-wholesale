import type { Locale } from "@/lib/i18n/config";

export type ContactChannel = "ZALO" | "WHATSAPP";

export function normalizeGeoCountry(raw: string | null | undefined): string {
  const clean = (raw || "").trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(clean)) return clean;
  return "VN";
}

/**
 * Determines active contact channel:
 * - If visitor explicitly selected a language: "vi" -> ZALO, any other locale -> WHATSAPP.
 * - Before explicit language selection: non-VN IP or non-"vi" locale -> WHATSAPP, else ZALO.
 */
export function resolveContactChannel(params: {
  locale: Locale;
  geoCountry: string;
  hasExplicitLocale: boolean;
}): ContactChannel {
  if (params.hasExplicitLocale) {
    return params.locale === "vi" ? "ZALO" : "WHATSAPP";
  }
  if (params.locale !== "vi") return "WHATSAPP";
  if (params.geoCountry && params.geoCountry !== "VN") return "WHATSAPP";
  return "ZALO";
}

export function normalizeWhatsAppDigits(
  raw: string,
  fallbackVnPhone = ""
): string {
  const trimmed = (raw || fallbackVnPhone || "").trim();
  if (!trimmed) return "";
  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return "";
  if (hasPlus) return digits;
  // Convert local VN 0xxxxxxxxx -> 84xxxxxxxxx for wa.me
  if (digits.startsWith("0") && digits.length >= 9 && digits.length <= 11) {
    return `84${digits.slice(1)}`;
  }
  return digits;
}

export function buildZaloUrl(phone: string): string {
  const digits = (phone || "").replace(/\D/g, "");
  return `https://zalo.me/${digits}`;
}

export function buildWhatsAppUrl(phone: string, prefillText?: string): string {
  const digits = normalizeWhatsAppDigits(phone);
  const base = `https://wa.me/${digits}`;
  if (!prefillText?.trim()) return base;
  return `${base}?text=${encodeURIComponent(prefillText.trim())}`;
}

export function buildOrderContactMessage(params: {
  orderCode: string;
  orderLocale?: string;
  totalFormatted?: string;
  shopName?: string;
  isAdminSending?: boolean;
}): string {
  const isVi = !params.orderLocale || params.orderLocale === "vi";
  if (params.isAdminSending) {
    if (isVi) {
      return `Chào ${params.shopName || "anh/chị"}, LyePet WholeSale xác nhận đơn hàng sỉ ${params.orderCode}${params.totalFormatted ? ` (Tổng tạm tính: ${params.totalFormatted})` : ""}. Kho xin xác nhận tồn kho, phí vận chuyển và hướng dẫn thanh toán cho đơn này ạ!`;
    }
    return `Hello ${params.shopName || "Partner"}, this is LyePet WholeSale confirming your wholesale order ${params.orderCode}${params.totalFormatted ? ` (Estimated total: ${params.totalFormatted})` : ""}. Please let us confirm stock availability, shipping options, and payment details with you.`;
  }

  if (isVi) {
    return `Chào Admin LyePet WholeSale, mình cần chốt đơn hàng ${params.orderCode}${params.totalFormatted ? ` (${params.totalFormatted})` : ""}.`;
  }
  return `Hello LyePet WholeSale, I would like to confirm & arrange payment for wholesale order ${params.orderCode}${params.totalFormatted ? ` (${params.totalFormatted})` : ""}.`;
}

export function buildOrderContactUrl(params: {
  channel: ContactChannel;
  phone: string;
  orderCode: string;
  orderLocale?: string;
  totalFormatted?: string;
  shopName?: string;
  isAdminSending?: boolean;
}): string {
  if (params.channel === "WHATSAPP") {
    const msg = buildOrderContactMessage(params);
    return buildWhatsAppUrl(params.phone, msg);
  }
  return buildZaloUrl(params.phone);
}

export const COUNTRY_META: Record<string, { flag: string; name: string }> = {
  VN: { flag: "🇻🇳", name: "Việt Nam" },
  TH: { flag: "🇹🇭", name: "Thái Lan" },
  ID: { flag: "🇮🇩", name: "Indonesia" },
  MY: { flag: "🇲🇾", name: "Malaysia" },
  SG: { flag: "🇸🇬", name: "Singapore" },
  KH: { flag: "🇰🇭", name: "Campuchia" },
  LA: { flag: "🇱🇦", name: "Lào" },
  PH: { flag: "🇵🇭", name: "Philippines" },
  US: { flag: "🇺🇸", name: "Hoa Kỳ" },
  AU: { flag: "🇦🇺", name: "Úc" },
  JP: { flag: "🇯🇵", name: "Nhật Bản" },
  KR: { flag: "🇰🇷", name: "Hàn Quốc" },
  CN: { flag: "🇨🇳", name: "Trung Quốc" },
  TW: { flag: "🇹🇼", name: "Đài Loan" },
  GB: { flag: "🇬🇧", name: "Anh" },
  FR: { flag: "🇫🇷", name: "Pháp" },
  DE: { flag: "🇩🇪", name: "Đức" },
  CA: { flag: "🇨🇦", name: "Canada" },
};

export function formatCountryBadge(code: string | null | undefined): string {
  const c = normalizeGeoCountry(code);
  const meta = COUNTRY_META[c];
  return meta ? `${meta.flag} ${meta.name} (${c})` : `🌍 ${c}`;
}

export function suggestLocaleFromCountry(countryCode: string): Locale {
  switch (countryCode.toUpperCase()) {
    case "VN":
      return "vi";
    case "TH":
      return "th";
    case "ID":
      return "id";
    case "MY":
      return "ms";
    case "KH":
      return "km";
    case "LA":
      return "lo";
    default:
      return "en";
  }
}
