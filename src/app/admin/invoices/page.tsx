import { prisma } from "@/lib/prisma";
import { AdminInvoicesClient } from "@/components/admin/AdminInvoicesClient";

export const dynamic = "force-dynamic";

export default async function AdminInvoicesPage() {
  const orders = await prisma.order.findMany({
    where: { invoiceStatus: { in: ["REQUESTED", "ISSUED"] } },
    include: { user: { select: { shopName: true } } },
    orderBy: [{ invoiceStatus: "desc" }, { createdAt: "desc" }],
    take: 200,
  });

  return (
    <AdminInvoicesClient
      initialRows={orders.map((o) => ({
        id: o.id,
        orderCode: o.orderCode,
        shopName: o.user.shopName,
        totalAmount: o.totalAmount,
        invoiceStatus: o.invoiceStatus,
        invoiceRequestedAt: o.invoiceRequestedAt?.toISOString() || null,
        invoiceBusinessName: o.invoiceBusinessName,
        invoiceTaxCode: o.invoiceTaxCode,
        invoiceTaxAddress: o.invoiceTaxAddress,
        invoiceEmail: o.invoiceEmail,
        invoiceNumber: o.invoiceNumber,
        invoiceFileName: o.invoiceFileName,
        invoiceIssuedAt: o.invoiceIssuedAt?.toISOString() || null,
      }))}
    />
  );
}
