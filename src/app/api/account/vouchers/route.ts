import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireActiveUser } from "@/lib/auth";
import {
  getResolvedUserTier,
  isVoucherEligibleForUser,
} from "@/lib/voucher-eligibility";

export async function GET() {
  const auth = await requireActiveUser();
  if (auth.response) return auth.response;
  const user = auth.user;

  const [allVouchers, userTierKey, userUsedOrders] = await Promise.all([
    prisma.voucher.findMany({
      where: {
        isActive: true,
        expiresAt: { gt: new Date() },
      },
      orderBy: { minOrderValue: "asc" },
      take: 100,
    }),
    getResolvedUserTier(user.id),
    prisma.order.groupBy({
      by: ["voucherCode"],
      where: {
        userId: user.id,
        status: { not: "CANCELLED" },
        voucherCode: { not: "" },
      },
      _count: { id: true },
    }),
  ]);

  const usedByMe = new Map(
    userUsedOrders.map((o) => [o.voucherCode.toUpperCase(), o._count.id])
  );

  const vouchers = allVouchers.filter((v) => {
    if (!isVoucherEligibleForUser(v, user.id, userTierKey)) return false;
    if (v.usageLimit !== null && v.usedCount >= v.usageLimit) return false;
    const myUses = usedByMe.get(v.code.toUpperCase()) || 0;
    if (v.perUserLimit > 0 && myUses >= v.perUserLimit) return false;
    return true;
  });

  return NextResponse.json({ vouchers });
}
