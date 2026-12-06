import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getResolvedUserTier } from "@/lib/voucher-eligibility";
import { LOYALTY_TIER_MAP } from "@/lib/loyalty";

export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      {
        user: null,
        isFirstOrder: true,
        requiresDeposit: true,
        orderCount: 0,
        confirmedDepositCount: 0,
        loyaltyTier: null,
      },
      { headers }
    );
  }

  const [orderCount, confirmedDepositCount, tierKey] = await Promise.all([
    prisma.order.count({
      where: {
        userId: user.id,
        status: { not: "CANCELLED" },
      },
    }),
    prisma.order.count({
      where: {
        userId: user.id,
        status: { not: "CANCELLED" },
        paymentStatus: { in: ["DEPOSIT_PAID", "PAID"] },
      },
    }),
    getResolvedUserTier(user.id),
  ]);

  const requiresDeposit = confirmedDepositCount === 0;
  const tierDef = LOYALTY_TIER_MAP[tierKey] || LOYALTY_TIER_MAP.STANDARD;

  return NextResponse.json(
    {
      user,
      orderCount,
      confirmedDepositCount,
      requiresDeposit,
      isFirstOrder: requiresDeposit,
      loyaltyTier: {
        key: tierDef.key,
        name: tierDef.label,
        discountPercent: tierDef.discountPercent,
      },
    },
    { headers }
  );
}
