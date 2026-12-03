import { prisma } from "@/lib/prisma";
import { AdminMarketingClient } from "@/components/admin/AdminMarketingClient";

export const dynamic = "force-dynamic";

export default async function AdminMarketingPage() {
  const [vouchers, activeDealerCount] = await Promise.all([
    prisma.voucher.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.user.count({
      where: { role: "CUSTOMER", isActive: true, status: "ACTIVE" },
    }),
  ]);

  return (
    <AdminMarketingClient
      activeDealerCount={activeDealerCount}
      initialVouchers={vouchers.map((v) => ({
        id: v.id,
        code: v.code,
        title: v.title,
        description: v.description,
        discountType: v.discountType,
        discountValue: v.discountValue,
        minOrderValue: v.minOrderValue,
        maxDiscount: v.maxDiscount,
        expiresAt: v.expiresAt.toISOString(),
        isActive: v.isActive,
      }))}
    />
  );
}
