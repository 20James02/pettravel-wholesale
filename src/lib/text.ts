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

export function formatVnd(amount: number): string {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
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
