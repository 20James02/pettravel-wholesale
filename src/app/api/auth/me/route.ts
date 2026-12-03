import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ user: null, isFirstOrder: true, orderCount: 0 });
  }

  const orderCount = await prisma.order.count({
    where: {
      userId: user.id,
      status: { not: "CANCELLED" },
    },
  });

  return NextResponse.json({
    user,
    orderCount,
    isFirstOrder: orderCount === 0,
  });
}
