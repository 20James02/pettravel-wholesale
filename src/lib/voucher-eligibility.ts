import { prisma } from "@/lib/prisma";
import { resolveCustomerTier, type LoyaltyTierKey } from "@/lib/loyalty";

export interface VoucherTargetFields {
  targetScope?: string | null;
  targetTiers?: string | null;
  targetUserIds?: string | null;
}

export function isVoucherEligibleForUser(
  voucher: VoucherTargetFields,
  userId: string,
  userTierKey: LoyaltyTierKey
): boolean {
  const scope = (voucher.targetScope || "ALL").toUpperCase();
  if (scope === "ALL") return true;

  if (scope === "SPECIFIC_USERS") {
    const allowedIds = (voucher.targetUserIds || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    return allowedIds.includes(userId);
  }

  if (scope === "TIER") {
    const allowedTiers = (voucher.targetTiers || "")
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    return allowedTiers.includes(userTierKey);
  }

  return true;
}

export async function getResolvedUserTier(userId: string): Promise<LoyaltyTierKey> {
  const [user, spend] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { loyaltyTier: true },
    }),
    prisma.order.aggregate({
      where: { userId, status: { not: "CANCELLED" } },
      _sum: { totalAmount: true },
    }),
  ]);

  const { meta } = resolveCustomerTier(
    user?.loyaltyTier,
    spend._sum.totalAmount || 0
  );
  return meta.key;
}
