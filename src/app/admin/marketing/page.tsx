import { prisma } from "@/lib/prisma";
import { requireAdminPagePermission } from "@/lib/auth";
import { buildOwnedScopeWhere } from "@/lib/admin-scope";
import { AdminMarketingClient } from "@/components/admin/AdminMarketingClient";
import { resolveCustomerTier } from "@/lib/loyalty";

export const dynamic = "force-dynamic";

export default async function AdminMarketingPage() {
  const user = await requireAdminPagePermission("marketing:manage");
  const [vouchers, dealers, spendAgg] = await Promise.all([
    prisma.voucher.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.user.findMany({
      where: {
        role: "CUSTOMER",
        isActive: true,
        status: "ACTIVE",
        ...buildOwnedScopeWhere(user),
      },
      select: {
        id: true,
        shopName: true,
        fullName: true,
        phone: true,
        loyaltyTier: true,
      },
      orderBy: { shopName: "asc" },
    }),
    prisma.order.groupBy({
      by: ["userId"],
      where: { status: "COMPLETED" },
      _sum: { totalAmount: true },
    }),
  ]);

  const spendMap = new Map(
    spendAgg.map((a) => [a.userId, a._sum.totalAmount || 0])
  );

  const dealerOptions = dealers.map((d) => {
    const spent = spendMap.get(d.id) || 0;
    const { meta } = resolveCustomerTier(d.loyaltyTier, spent);
    return {
      id: d.id,
      shopName: d.shopName,
      fullName: d.fullName,
      phone: d.phone,
      tierKey: meta.key,
      tierLabel: meta.label,
    };
  });

  return (
    <AdminMarketingClient
      activeDealerCount={dealerOptions.length}
      dealers={dealerOptions}
      initialVouchers={vouchers.map((v) => ({
        id: v.id,
        code: v.code,
        title: v.title,
        description: v.description,
        discountType: v.discountType,
        discountValue: v.discountValue,
        minOrderValue: v.minOrderValue,
        maxDiscount: v.maxDiscount,
        usageLimit: v.usageLimit ?? null,
        perUserLimit: v.perUserLimit ?? 1,
        usedCount: v.usedCount ?? 0,
        targetScope: v.targetScope || "ALL",
        targetTiers: v.targetTiers || "",
        targetUserIds: v.targetUserIds || "",
        expiresAt: v.expiresAt.toISOString(),
        isActive: v.isActive,
      }))}
    />
  );
}
