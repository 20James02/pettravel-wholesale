// Standardized Vietnamese human-readable labels & geographic coordinates for Behavior Analytics

export interface CountryMeta {
  code: string;
  flag: string;
  nameVi: string;
  lat: number;
  lng: number;
}

export const COUNTRY_META: Record<string, CountryMeta> = {
  VN: { code: "VN", flag: "🇻🇳", nameVi: "Việt Nam", lat: 16.05, lng: 108.2 },
  TH: { code: "TH", flag: "🇹🇭", nameVi: "Thái Lan", lat: 13.75, lng: 100.5 },
  MY: { code: "MY", flag: "🇲🇾", nameVi: "Malaysia", lat: 3.14, lng: 101.69 },
  SG: { code: "SG", flag: "🇸🇬", nameVi: "Singapore", lat: 1.35, lng: 103.82 },
  ID: { code: "ID", flag: "🇮🇩", nameVi: "Indonesia", lat: -6.21, lng: 106.85 },
  KH: { code: "KH", flag: "🇰🇭", nameVi: "Campuchia", lat: 11.56, lng: 104.92 },
  LA: { code: "LA", flag: "🇱🇦", nameVi: "Lào", lat: 17.97, lng: 102.63 },
  PH: { code: "PH", flag: "🇵🇭", nameVi: "Philippines", lat: 14.6, lng: 120.98 },
  MM: { code: "MM", flag: "🇲🇲", nameVi: "Myanmar", lat: 16.87, lng: 96.2 },
  BN: { code: "BN", flag: "🇧🇳", nameVi: "Brunei", lat: 4.54, lng: 114.73 },
  US: { code: "US", flag: "🇺🇸", nameVi: "Hoa Kỳ", lat: 37.09, lng: -95.71 },
  JP: { code: "JP", flag: "🇯🇵", nameVi: "Nhật Bản", lat: 35.68, lng: 139.69 },
  KR: { code: "KR", flag: "🇰🇷", nameVi: "Hàn Quốc", lat: 37.57, lng: 126.98 },
  AU: { code: "AU", flag: "🇦🇺", nameVi: "Úc", lat: -33.87, lng: 151.21 },
  CN: { code: "CN", flag: "🇨🇳", nameVi: "Trung Quốc", lat: 31.23, lng: 121.47 },
  TW: { code: "TW", flag: "🇹🇼", nameVi: "Đài Loan", lat: 25.03, lng: 121.57 },
  HK: { code: "HK", flag: "🇭🇰", nameVi: "Hồng Kông", lat: 22.32, lng: 114.17 },
  GB: { code: "GB", flag: "🇬🇧", nameVi: "Vương quốc Anh", lat: 51.51, lng: -0.13 },
  DE: { code: "DE", flag: "🇩🇪", nameVi: "Đức", lat: 52.52, lng: 13.4 },
  FR: { code: "FR", flag: "🇫🇷", nameVi: "Pháp", lat: 48.86, lng: 2.35 },
  CA: { code: "CA", flag: "🇨🇦", nameVi: "Canada", lat: 43.65, lng: -79.38 },
  NL: { code: "NL", flag: "🇳🇱", nameVi: "Hà Lan", lat: 52.37, lng: 4.9 },
  IN: { code: "IN", flag: "🇮🇳", nameVi: "Ấn Độ", lat: 28.61, lng: 77.21 },
};

export function getCountryMeta(code?: string | null): CountryMeta {
  const c = (code || "").trim().toUpperCase();
  if (c && COUNTRY_META[c]) return COUNTRY_META[c];
  if (c && c.length === 2) {
    return { code: c, flag: "🌍", nameVi: c, lat: 20, lng: 0 };
  }
  return { code: "VN", flag: "🇻🇳", nameVi: "Việt Nam (Mặc định)", lat: 10.82, lng: 106.63 };
}

export function translatePathVi(path?: string | null): string {
  const p = (path || "/").split("?")[0].trim();
  if (!p || p === "/") return "Trang chủ bảng giá sỉ";
  if (p === "/quick-order") return "Trang đặt hàng nhanh SKU";
  if (p === "/checkout") return "Trang thanh toán & xác nhận đơn";
  if (p === "/orders") return "Danh sách đơn hàng";
  if (p.startsWith("/orders/") && p.endsWith("/bill")) return "Phiếu đối chiếu / Hóa đơn";
  if (p.startsWith("/orders/")) return "Chi tiết đơn hàng";
  if (p === "/dropship") return "Cổng đối tác Dropship";
  if (p === "/account") return "Hồ sơ tài khoản đại lý";
  if (p === "/login") return "Trang đăng nhập";
  if (p === "/chinh-sach-si") return "Chính sách giá sỉ";
  if (p === "/kien-thuc") return "Cẩm nang kinh doanh thú cưng";
  if (p.startsWith("/kien-thuc/")) return "Bài viết cẩm nang";
  if (p.startsWith("/danh-muc/")) {
    const slug = decodeURIComponent(p.slice("/danh-muc/".length)).replace(/-/g, " ");
    return `Danh mục "${slug}"`;
  }
  if (p.startsWith("/san-pham/")) {
    const slug = decodeURIComponent(p.slice("/san-pham/".length)).replace(/-/g, " ");
    return `Sản phẩm "${slug}"`;
  }
  if (p.startsWith("/r/")) return "Link giới thiệu nhánh Admin";
  return p;
}

export interface EventLabelSpec {
  shortLabel: string;
  badgeCls: string;
  dotCls: string;
}

export const EVENT_LABELS: Record<string, EventLabelSpec> = {
  PAGE_VIEW: {
    shortLabel: "Truy cập web",
    badgeCls: "bg-slate-100 text-slate-700 border-slate-200",
    dotCls: "bg-slate-400",
  },
  LOGIN: {
    shortLabel: "Đăng nhập",
    badgeCls: "bg-sky-50 text-sky-700 border-sky-200",
    dotCls: "bg-sky-500",
  },
  VIEW_PRODUCT: {
    shortLabel: "Xem sản phẩm",
    badgeCls: "bg-teal-50 text-teal-800 border-teal-200",
    dotCls: "bg-teal-500",
  },
  ADD_TO_CART: {
    shortLabel: "Thêm giỏ hàng",
    badgeCls: "bg-amber-50 text-amber-800 border-amber-200",
    dotCls: "bg-amber-500",
  },
  BEGIN_CHECKOUT: {
    shortLabel: "Bấm thanh toán",
    badgeCls: "bg-violet-50 text-violet-800 border-violet-200",
    dotCls: "bg-violet-500",
  },
  PURCHASE: {
    shortLabel: "Đặt đơn sỉ",
    badgeCls: "bg-emerald-50 text-emerald-800 border-emerald-200",
    dotCls: "bg-emerald-500",
  },
  DROPSHIP_ORDER: {
    shortLabel: "Lên đơn Dropship",
    badgeCls: "bg-indigo-50 text-indigo-800 border-indigo-200",
    dotCls: "bg-indigo-500",
  },
  SEARCH: {
    shortLabel: "Tìm kiếm",
    badgeCls: "bg-cyan-50 text-cyan-800 border-cyan-200",
    dotCls: "bg-cyan-500",
  },
};

export function describeEventVi(ev: {
  eventType: string;
  path?: string | null;
  targetName?: string | null;
  productCode?: string | null;
  sku?: string | null;
  searchQuery?: string | null;
  value?: number | null;
}): string {
  const target =
    ev.targetName?.trim() ||
    (ev.productCode ? `mã ${ev.productCode}` : "") ||
    (ev.sku ? `SKU ${ev.sku}` : "");
  const vnd =
    ev.value && ev.value > 0 ? ` (${ev.value.toLocaleString("vi-VN")} đ)` : "";

  switch (ev.eventType) {
    case "LOGIN":
      return "Vừa đăng nhập vào hệ thống";
    case "VIEW_PRODUCT":
      return target
        ? `Đang xem sản phẩm ${target}`
        : `Đang xem ${translatePathVi(ev.path)}`;
    case "ADD_TO_CART":
      return target
        ? `Đã thêm ${target} vào giỏ hàng${vnd}`
        : `Đã thêm sản phẩm vào giỏ hàng${vnd}`;
    case "BEGIN_CHECKOUT":
      return `Đã bấm thanh toán / vào trang đặt hàng${vnd}`;
    case "PURCHASE":
      return target
        ? `Đã hoàn tất đặt đơn sỉ ${target}${vnd}`
        : `Đã đặt đơn hàng sỉ thành công${vnd}`;
    case "DROPSHIP_ORDER":
      return target
        ? `Đã lên đơn Dropship ${target}${vnd}`
        : `Đã lên đơn Dropship thành công${vnd}`;
    case "SEARCH":
      return ev.searchQuery
        ? `Đang tìm kiếm từ khóa "${ev.searchQuery}"`
        : "Đang tìm kiếm sản phẩm";
    case "PAGE_VIEW":
    default:
      return `Đang xem ${translatePathVi(ev.path)}`;
  }
}

export function formatDeviceShortVi(
  deviceType?: string | null,
  os?: string | null,
  browser?: string | null
): string {
  const dev = deviceType === "MOBILE" ? "Điện thoại" : "Máy tính";
  const parts = [dev, os || "", browser || ""].filter(Boolean);
  return parts.join(" · ");
}

export function formatRelativeVi(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 45) return "Vừa xong";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins} phút trước`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} giờ trước`;
  const days = Math.floor(hours / 24);
  return `${days} ngày trước`;
}

export type IntentTagKey =
  | "HOT_CHECKOUT"
  | "ABANDONED_CART"
  | "LOYAL_ACTIVE"
  | "NEW_VISITOR";

export function classifyAccountIntent(stats: {
  visits: number;
  activeDays: number;
  addToCart: number;
  beginCheckout: number;
  orders: number;
}): { key: IntentTagKey; label: string; badgeCls: string } {
  if (stats.beginCheckout > 0 && stats.orders === 0) {
    return {
      key: "HOT_CHECKOUT",
      label: "Sắp chốt đơn",
      badgeCls: "bg-rose-50 text-rose-700 border-rose-200",
    };
  }
  if (stats.addToCart > 0 && stats.orders === 0) {
    return {
      key: "ABANDONED_CART",
      label: "Bỏ giỏ chưa đặt",
      badgeCls: "bg-amber-50 text-amber-800 border-amber-200",
    };
  }
  if (stats.orders > 0 || (stats.activeDays >= 3 && stats.visits >= 8)) {
    return {
      key: "LOYAL_ACTIVE",
      label: "Khách quen tích cực",
      badgeCls: "bg-emerald-50 text-emerald-800 border-emerald-200",
    };
  }
  return {
    key: "NEW_VISITOR",
    label: "Mới ghé thăm",
    badgeCls: "bg-slate-100 text-slate-600 border-slate-200",
  };
}
