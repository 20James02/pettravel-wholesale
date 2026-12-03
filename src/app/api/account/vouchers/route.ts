import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireActiveUser } from "@/lib/auth";

export async function GET() {
  const auth = await requireActiveUser();
  if (auth.response) return auth.response;

  const vouchers = await prisma.voucher.findMany({
    where: {
      isActive: true,
      expiresAt: { gt: new Date() },
    },
    orderBy: { minOrderValue: "asc" },
    take: 50,
  });

  return NextResponse.json({ vouchers });
}
