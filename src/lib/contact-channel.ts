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

export function buildLocalizedRegisterSample(locale: Locale): string {
  switch (locale) {
    case "th":
      return "[TH] สวัสดี LyePet WholeSale ต้องการสมัครบัญชีตัวแทนขายส่ง:\n- ชื่อร้าน / บริษัท: \n- เบอร์ WhatsApp: \n- ที่อยู่จัดส่ง: ";
    case "id":
      return "[ID] Halo LyePet WholeSale, saya ingin mendaftar akun agen grosir:\n- Nama Pet Shop / Perusahaan: \n- Nomor WhatsApp: \n- Negara & Alamat Pengiriman: ";
    case "ms":
      return "[MS] Helo LyePet WholeSale, saya ingin mendaftar akaun ejen borong:\n- Nama Pet Shop / Syarikat: \n- Nombor WhatsApp: \n- Negara & Alamat Penghantaran: ";
    case "km":
      return "[KM] សួស្តី LyePet WholeSale ខ្ញុំចង់ចុះឈ្មោះគណនីលក់ដុំ:\n- ឈ្មោះហាង Pet Shop: \n- លេខ WhatsApp: \n- អាសយដ្ឋានដឹកជញ្ជូន: ";
    case "lo":
      return "[LO] ສະບາຍດີ LyePet WholeSale ຂ້ອຍຕ້ອງການສະໝັກບັນຊີຂາຍສົ່ງ:\n- ຊື່ຮ້ານ Pet Shop: \n- ເບີ WhatsApp: \n- ທີ່ຢູ່ຈັດສົ່ງ: ";
    case "vi":
      return "Chào Admin LyePet WholeSale, tôi muốn đăng ký tài khoản đại lý sỉ.\n- Tên cửa hàng / Hộ kinh doanh: \n- Số điện thoại đăng nhập: \n- Địa chỉ giao hàng: ";
    default:
      return "Hello LyePet WholeSale, I would like to register a wholesale buyer account.\n- Shop / Company Name: \n- WhatsApp Number: \n- Country & Shipping Address: ";
  }
}

export function buildProductInquiryMessage(params: {
  locale: Locale;
  code: string;
  name: string;
}): string {
  const { locale, code, name } = params;
  switch (locale) {
    case "vi":
      return `Chào LyePet WholeSale, shop mình muốn hỏi giá sỉ / tồn kho mẫu ${code} - ${name}.`;
    case "th":
      return `[TH] สวัสดี LyePet WholeSale สนใจสอบถามราคาส่งรุ่น ${code} - ${name}`;
    case "id":
      return `[ID] Halo LyePet WholeSale, saya tertarik dengan harga grosir untuk ${code} - ${name}`;
    case "ms":
      return `[MS] Helo LyePet WholeSale, saya berminat dengan harga borong untuk ${code} - ${name}`;
    case "km":
      return `[KM] សួស្តី LyePet WholeSale ខ្ញុំចាប់អារម្មណ៍តម្លៃដុំសម្រាប់ ${code} - ${name}`;
    case "lo":
      return `[LO] ສະບາຍດີ LyePet WholeSale ຂ້ອຍສົນໃຈລາຄາສົ່ງສຳລັບ ${code} - ${name}`;
    default:
      return `Hello LyePet WholeSale, I'm interested in wholesale pricing for ${code} - ${name}`;
  }
}

export function buildOrderContactMessage(params: {
  orderCode: string;
  orderLocale?: string;
  totalFormatted?: string;
  shopName?: string;
  isAdminSending?: boolean;
}): string {
  const loc = (params.orderLocale || "vi").toLowerCase();
  const isVi = loc === "vi";
  const tot = params.totalFormatted ? ` (${params.totalFormatted})` : "";

  if (params.isAdminSending) {
    if (isVi) {
      return `Chào ${params.shopName || "anh/chị"}, LyePet WholeSale xác nhận đơn hàng sỉ ${params.orderCode}${params.totalFormatted ? ` (Tổng tạm tính: ${params.totalFormatted})` : ""}. Kho xin xác nhận tồn kho, phí vận chuyển và hướng dẫn thanh toán cho đơn này ạ!`;
    }
    return `Hello ${params.shopName || "Partner"}, this is LyePet WholeSale confirming your wholesale order ${params.orderCode}${params.totalFormatted ? ` (Estimated total: ${params.totalFormatted})` : ""}. Please let us confirm stock availability, shipping options, and payment details with you.`;
  }

  switch (loc) {
    case "vi":
      return `Chào Admin LyePet WholeSale, mình cần chốt đơn hàng ${params.orderCode}${tot}.`;
    case "th":
      return `[TH] สวัสดี LyePet WholeSale ต้องการยืนยันและชำระเงินสำหรับคำสั่งซื้อส่งรหัส ${params.orderCode}${tot}`;
    case "id":
      return `[ID] Halo LyePet WholeSale, saya ingin konfirmasi & pembayaran untuk pesanan grosir ${params.orderCode}${tot}.`;
    case "ms":
      return `[MS] Helo LyePet WholeSale, saya ingin mengesahkan & membuat bayaran untuk pesanan borong ${params.orderCode}${tot}.`;
    case "km":
      return `[KM] សួស្តី LyePet WholeSale ខ្ញុំចង់បញ្ជាក់ និងទូទាត់ប្រាក់សម្រាប់ការបញ្ជាទិញដុំ ${params.orderCode}${tot}។`;
    case "lo":
      return `[LO] ສະບາຍດີ LyePet WholeSale ຂ້ອຍຕ້ອງການຢືນຢັນ ແລະ ຊຳລະເງິນສຳລັບຄຳສັ່ງຊື້ສົ່ງ ${params.orderCode}${tot}.`;
    default:
      return `Hello LyePet WholeSale, I would like to confirm & arrange payment for wholesale order ${params.orderCode}${tot}.`;
  }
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
