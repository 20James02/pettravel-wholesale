import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isAdminPortalRole } from "@/lib/rbac";
import { AdminSidebar } from "@/components/admin/AdminSidebar";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSessionUser();
  if (!user || user.mustChangePassword || !isAdminPortalRole(user.role)) {
    redirect("/login?next=/admin");
  }

  const [pendingOrdersCount, pendingInvoicesCount, lowStockCount] =
    await Promise.all([
      prisma.order.count({ where: { status: "PENDING" } }),
      prisma.order.count({
        where: {
          invoiceStatus: {
            in: ["REQUESTED", "CUSTOMER_CONFIRMED", "CUSTOMER_REJECTED"],
          },
        },
      }),
      prisma.productVariant.count({
        where: {
          isActive: true,
          stockStatus: { in: ["LOW_STOCK", "OUT_OF_STOCK"] },
        },
      }),
    ]);

  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
      <AdminSidebar
        userName={user.fullName}
        userRole={user.role}
        pendingOrdersCount={pendingOrdersCount}
        pendingInvoicesCount={pendingInvoicesCount}
        lowStockCount={lowStockCount}
      />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
