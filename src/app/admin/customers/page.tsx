import { prisma } from "@/lib/prisma";
import { requireAdminPagePermission } from "@/lib/auth";
import { AdminCustomersClient } from "@/components/admin/AdminCustomersClient";

export const dynamic = "force-dynamic";

export default async function AdminCustomersPage() {
  await requireAdminPagePermission("customers:manage");
  const [customers, spendAgg] = await Promise.all([
    prisma.user.findMany({
      where: { role: "CUSTOMER" },
      include: { _count: { select: { orders: true } } },
      orderBy: { createdAt: "desc" },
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

  return (
    <AdminCustomersClient
      initialCustomers={customers.map((c) => ({
        id: c.id,
        email: c.email || "",
        phone: c.phone,
        zaloPhone: c.zaloPhone || c.phone,
        fullName: c.fullName,
        shopName: c.shopName,
        address: c.address,
        businessType: c.businessType,
        businessName: c.businessName,
        taxCode: c.taxCode,
        taxAddress: c.taxAddress,
        invoiceEmail: c.invoiceEmail,
        internalNote: c.internalNote,
        loyaltyTier: c.loyaltyTier || "AUTO",
        allowBelowMinOrder: Boolean(c.allowBelowMinOrder),
        status: c.status,
        mustChangePassword: c.mustChangePassword,
        lastLoginAt: c.lastLoginAt?.toISOString() || null,
        createdAt: c.createdAt.toISOString(),
        orderCount: c._count.orders,
        totalSpent: spendMap.get(c.id) || 0,
      }))}
    />
  );
}
