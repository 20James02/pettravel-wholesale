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

  const [allVouchers, userTierKey] = await Promise.all([
    prisma.voucher.findMany({
      where: {
        isActive: true,
        expiresAt: { gt: new Date() },
      },
      orderBy: { minOrderValue: "asc" },
      take: 100,
    }),
    getResolvedUserTier(user.id),
  ]);

  const vouchers = allVouchers.filter((v) =>
    isVoucherEligibleForUser(v, user.id, userTierKey)
  );

  return NextResponse.json({ vouchers });
}
