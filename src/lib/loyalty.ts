export type LoyaltyTierKey = "STANDARD" | "SILVER" | "GOLD" | "DIAMOND" | "VIP";
export type LoyaltyTierSetting = "AUTO" | LoyaltyTierKey;

export interface LoyaltyTierMeta {
  key: LoyaltyTierKey;
  label: string;
  minSpent: number;
  discountPercent: number;
  perkSummary: string;
  badgeClass: string;
  barColor: string;
}

export const LOYALTY_TIERS: LoyaltyTierMeta[] = [
  {
    key: "STANDARD",
    label: "Thành viên",
    minSpent: 0,
    discountPercent: 0,
    perkSummary: "Giá sỉ tận kho từ đơn 2 triệu",
    badgeClass: "border-slate-200 bg-slate-100 text-slate-700",
    barColor: "#64748b",
  },
  {
    key: "SILVER",
    label: "Hạng Bạc",
    minSpent: 10_000_000,
    discountPercent: 1,
    perkSummary: "Chiết khấu tự động 1% mọi đơn sỉ",
    badgeClass: "border-sky-200 bg-sky-50 text-sky-800",
    barColor: "#0284c7",
  },
  {
    key: "GOLD",
    label: "Hạng Vàng",
    minSpent: 30_000_000,
    discountPercent: 2,
    perkSummary: "Chiết khấu tự động 2% mọi đơn sỉ",
    badgeClass: "border-amber-300 bg-amber-50 text-amber-800",
    barColor: "#d97706",
  },
  {
    key: "DIAMOND",
    label: "Kim cương",
    minSpent: 80_000_000,
    discountPercent: 3.5,
    perkSummary: "Chiết khấu tự động 3.5% + ưu tiên giữ kho",
    badgeClass: "border-teal-300 bg-teal-50 text-teal-800",
    barColor: "#0f766e",
  },
  {
    key: "VIP",
    label: "Đối tác VIP",
    minSpent: 200_000_000,
    discountPercent: 5,
    perkSummary: "Chiết khấu tự động 5% + ưu tiên hàng mới",
    badgeClass: "border-violet-300 bg-violet-100 text-violet-900",
    barColor: "#7c3aed",
  },
];

export const LOYALTY_TIER_MAP: Record<LoyaltyTierKey, LoyaltyTierMeta> = {
  STANDARD: LOYALTY_TIERS[0],
  SILVER: LOYALTY_TIERS[1],
  GOLD: LOYALTY_TIERS[2],
  DIAMOND: LOYALTY_TIERS[3],
  VIP: LOYALTY_TIERS[4],
};

export function resolveCustomerTier(
  configuredTier: string | null | undefined,
  totalSpent: number
): { meta: LoyaltyTierMeta; isManual: boolean } {
  const clean = (configuredTier || "AUTO").toUpperCase();
  if (clean !== "AUTO" && clean in LOYALTY_TIER_MAP) {
    return {
      meta: LOYALTY_TIER_MAP[clean as LoyaltyTierKey],
      isManual: true,
    };
  }
  let matched = LOYALTY_TIERS[0];
  for (const t of LOYALTY_TIERS) {
    if (totalSpent >= t.minSpent) matched = t;
  }
  return { meta: matched, isManual: false };
}
