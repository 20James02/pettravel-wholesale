import { prisma } from "@/lib/prisma";
import { requireAdminPagePermission } from "@/lib/auth";
import { canMutateOrder, getEffectiveOwnerAdminId } from "@/lib/admin-scope";
import { AdminOrdersClient } from "@/components/admin/AdminOrdersClient";

export const dynamic = "force-dynamic";

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; payment?: string }>;
}) {
  const user = await requireAdminPagePermission("orders:view");
  const sp = await searchParams;
  const orders = await prisma.order.findMany({
    include: {
      user: { select: { shopName: true } },
      _count: { select: { items: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  return (
    <AdminOrdersClient
      initialStatus={sp.status || ""}
      initialPayment={sp.payment || ""}
      currentScopeAdminId={getEffectiveOwnerAdminId(user) || ""}
      canDeleteOrders={user.role === "ADMIN"}
      initialOrders={orders.map((o) => ({
        id: o.id,
        orderCode: o.orderCode,
        status: o.status,
        paymentMethod: o.paymentMethod,
        paymentStatus: o.paymentStatus,
        paymentReference: o.paymentReference,
        shippingMethod: o.shippingMethod,
        shippingConfirmedByAdmin: o.shippingConfirmedByAdmin,
        invoiceStatus: o.invoiceStatus,
        trackingNote: o.trackingNote,
        shippingName: o.shippingName,
        shippingPhone: o.shippingPhone,
        zaloPhone: o.zaloPhone || o.shippingPhone,
        totalAmount: o.totalAmount,
        depositAmount: o.depositAmount,
        createdAt: o.createdAt.toISOString(),
        shopName: o.user?.shopName || `${o.shippingName} (SĐT chưa có TK)`,
        isUnlinkedPhone: !o.userId,
        assignedPhone: o.assignedPhone || o.shippingPhone,
        countryCode: o.countryCode || "VN",
        contactChannel: o.contactChannel || "ZALO",
        orderLocale: o.orderLocale || "vi",
        ownerAdminId: o.ownerAdminId || "",
        ownerAdminTag: o.ownerAdminTag || "",
        ownerAdminColor: o.ownerAdminColor || "slate",
        canMutate: canMutateOrder(user, o),
        itemCount: o._count.items,
      }))}
    />
  );
}
