import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({
      user: null,
      isFirstOrder: true,
      requiresDeposit: true,
      orderCount: 0,
      confirmedDepositCount: 0,
    });
  }

  const [orderCount, confirmedDepositCount] = await Promise.all([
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
  ]);

  const requiresDeposit = confirmedDepositCount === 0;

  return NextResponse.json({
    user,
    orderCount,
    confirmedDepositCount,
    requiresDeposit,
    isFirstOrder: requiresDeposit,
  });
}
