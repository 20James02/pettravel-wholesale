import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const vouchers = await prisma.voucher.findMany({
    where: {
      isActive: true,
      expiresAt: { gt: new Date() },
    },
    orderBy: { minOrderValue: "asc" },
  });

  return NextResponse.json({ vouchers });
}
