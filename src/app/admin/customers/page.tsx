import { prisma } from "@/lib/prisma";
import { requireAdminPagePermission } from "@/lib/auth";
import {
  buildOwnedScopeWhere,
  ensureAdminProfile,
  getEffectiveOwnerAdminId,
} from "@/lib/admin-scope";
import { AdminCustomersClient } from "@/components/admin/AdminCustomersClient";
import { AdminLeadsPanel } from "@/components/admin/AdminLeadsPanel";
import { AdminInviteBanner } from "@/components/admin/AdminInviteBanner";

export const dynamic = "force-dynamic";

export default async function AdminCustomersPage() {
  const user = await requireAdminPagePermission("customers:manage");
  const effectiveOwnerAdminId = getEffectiveOwnerAdminId(user);

  const [customers, spendAgg, staffList, ownerAdminRecord] = await Promise.all([
    prisma.user.findMany({
      where: {
        role: "CUSTOMER",
        ...buildOwnedScopeWhere(user),
      },
      include: { _count: { select: { orders: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.order.groupBy({
      by: ["userId"],
      where: { status: "COMPLETED" },
      _sum: { totalAmount: true },
    }),
    prisma.user.findMany({
      where: user.isSuperAdmin
        ? {
            isActive: true,
            isSuperAdmin: false,
            role: { in: ["ADMIN", "SALES_STAFF", "ACCOUNTANT", "WAREHOUSE_STAFF"] },
          }
        : effectiveOwnerAdminId
          ? {
              isActive: true,
              isSuperAdmin: false,
              OR: [
                { id: effectiveOwnerAdminId },
                {
                  ownerAdminId: effectiveOwnerAdminId,
                  role: { in: ["SALES_STAFF", "ACCOUNTANT", "WAREHOUSE_STAFF"] },
                },
              ],
            }
          : { id: user.id },
      select: { id: true, fullName: true, role: true },
      orderBy: { fullName: "asc" },
    }),
    !user.isSuperAdmin && effectiveOwnerAdminId
      ? prisma.user.findUnique({
          where: { id: effectiveOwnerAdminId },
          select: { id: true, fullName: true, phone: true, adminProfile: true },
        })
      : Promise.resolve(null),
  ]);

  let branchProfile = ownerAdminRecord?.adminProfile || null;
  if (!branchProfile && ownerAdminRecord) {
    branchProfile = await ensureAdminProfile({
      id: ownerAdminRecord.id,
      fullName: ownerAdminRecord.fullName,
      phone: ownerAdminRecord.phone,
    });
  }

  const spendMap = new Map(
    spendAgg.map((a) => [a.userId, a._sum.totalAmount || 0])
  );

  return (
    <div className="space-y-5">
      {user.isSuperAdmin ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900 px-4 py-3 text-xs text-white shadow-sm">
          <strong className="font-bold text-teal-300">Chế độ Super Admin (Ẩn danh):</strong>{" "}
          Bạn đang xem <strong>toàn bộ Khách đăng ký &amp; Đại lý của tất cả các nhánh Admin</strong> trong hệ thống không giới hạn.
        </div>
      ) : (
        branchProfile && (
          <AdminInviteBanner
            refSlug={branchProfile.refSlug}
            tagName={branchProfile.tagName}
            tagColor={branchProfile.tagColor}
            isLinkActive={branchProfile.isLinkActive}
            isSuperAdmin={false}
          />
        )
      )}
      <AdminLeadsPanel />
      <AdminCustomersClient
        staffList={staffList}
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
          assignedStaffId: c.assignedStaffId || "",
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
    </div>
  );
}
