export interface TierPrice {
  minQty: number;
  price: number;
}

export function normalizeVietnamese(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export const DEFAULT_USD_RATE = 25500;

export function formatVnd(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(safe);
}

export function formatUsdApprox(
  vndAmount: number,
  usdRate: number = DEFAULT_USD_RATE
): string {
  const safeVnd = Number.isFinite(vndAmount) ? vndAmount : 0;
  const safeRate =
    Number.isFinite(usdRate) && usdRate >= 1000 ? usdRate : DEFAULT_USD_RATE;
  if (safeVnd === 0) return "~$0";
  const sign = safeVnd < 0 ? "-" : "";
  const absUsd = Math.abs(safeVnd) / safeRate;
  if (absUsd < 0.005) return `~${sign}<$0.01`;
  const decimals = Math.round(absUsd * 100) < 10_000 ? 2 : 0;
  const formatted = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(absUsd);
  return `~${sign}${formatted}`;
}

export function formatPriceByLocale(
  vndAmount: number,
  locale: string | undefined | null,
  usdRate: number = DEFAULT_USD_RATE
): string {
  const vnd = formatVnd(vndAmount);
  if (!locale || locale === "vi") return vnd;
  return `${vnd} (${formatUsdApprox(vndAmount, usdRate)})`;
}

const DEFAULT_VARIANT_LABELS = new Set([
  "",
  "mac dinh",
  "tieu chuan",
  "standard",
  "มาตรฐาน",
  "standar",
  "piawai",
  "ស្តង់ដារ",
  "ມາດຕະຖານ",
]);

export function isDefaultVariantLabel(raw: string | null | undefined): boolean {
  if (!raw) return true;
  const trimmed = raw.trim().toLowerCase();
  if (DEFAULT_VARIANT_LABELS.has(trimmed)) return true;
  return DEFAULT_VARIANT_LABELS.has(normalizeVietnamese(trimmed));
}

export function parseTierPrices(raw: string | null | undefined): TierPrice[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (t): t is TierPrice =>
          typeof t === "object" &&
          t !== null &&
          typeof t.minQty === "number" &&
          typeof t.price === "number" &&
          t.minQty > 0 &&
          t.price > 0
      )
      .sort((a, b) => a.minQty - b.minQty);
  } catch {
    return [];
  }
}

export function getEffectiveUnitPrice(
  basePrice: number,
  tierPrices: TierPrice[],
  qty: number
): number {
  let effective = basePrice;
  for (const tier of tierPrices) {
    if (qty >= tier.minQty && tier.price < effective) {
      effective = tier.price;
    }
  }
  return effective;
}

export function normalizeOrderQuantity(
  qty: number,
  moq: number,
  packSize: number
): number {
  if (qty <= 0) return 0;
  const step = Math.max(1, packSize);
  const minQty = Math.max(1, moq);
  if (qty < minQty) return minQty;
  const remainder = qty % step;
  if (remainder === 0) return qty;
  return qty + (step - remainder);
}

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

/**
 * Timezone-locked Vietnamese datetime formatter (Asia/Ho_Chi_Minh).
 * Prevents React Hydration #418 mismatches between UTC servers (Vercel) and UTC+7 browsers.
 */
export function formatDateTimeVN(input: string | Date | null | undefined): string {
  if (!input) return "—";
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

export function formatDateVN(input: string | Date | null | undefined): string {
  if (!input) return "—";
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

/**
 * Clean stray leading colons / whitespace from imported catalog dimensions (e.g. ": 42x25x30cm" -> "42x25x30cm").
 */
export function cleanDimensionText(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw.replace(/^[:\s-]+/, "").trim();
}
