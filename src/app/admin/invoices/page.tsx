import { prisma } from "@/lib/prisma";
import { requireAdminPagePermission } from "@/lib/auth";
import { AdminInvoicesClient } from "@/components/admin/AdminInvoicesClient";

export const dynamic = "force-dynamic";

export default async function AdminInvoicesPage() {
  await requireAdminPagePermission("invoices:manage");
  const orders = await prisma.order.findMany({
    where: {
      invoiceStatus: {
        in: [
          "REQUESTED",
          "DRAFT_SENT",
          "CUSTOMER_CONFIRMED",
          "CUSTOMER_REJECTED",
          "ISSUED",
        ],
      },
    },
    include: {
      user: { select: { shopName: true, phone: true, zaloPhone: true } },
      items: {
        include: {
          variant: {
            select: {
              imageUrl: true,
              product: { select: { imageUrl: true } },
            },
          },
        },
      },
    },
    orderBy: [{ updatedAt: "desc" }],
    take: 200,
  });

  return (
    <AdminInvoicesClient
      initialRows={orders.map((o) => ({
        id: o.id,
        orderCode: o.orderCode,
        shopName: o.user?.shopName || `${o.shippingName} (Chưa có TK)`,
        customerPhone:
          o.zaloPhone ||
          o.shippingPhone ||
          o.user?.zaloPhone ||
          o.user?.phone ||
          o.assignedPhone,
        subtotal: o.subtotal,
        discountAmount: o.discountAmount,
        shippingFee: o.shippingFee,
        totalAmount: o.totalAmount,
        invoiceStatus: o.invoiceStatus,
        invoiceRequestedAt: o.invoiceRequestedAt?.toISOString() || null,
        invoiceBusinessName: o.invoiceBusinessName,
        invoiceTaxCode: o.invoiceTaxCode,
        invoiceTaxAddress: o.invoiceTaxAddress,
        invoiceEmail: o.invoiceEmail,
        invoiceDraftFileName: o.invoiceDraftFileName,
        invoiceDraftNote: o.invoiceDraftNote,
        invoiceDraftSentAt: o.invoiceDraftSentAt?.toISOString() || null,
        invoiceConfirmedAt: o.invoiceConfirmedAt?.toISOString() || null,
        invoiceRejectReason: o.invoiceRejectReason,
        invoiceRejectedAt: o.invoiceRejectedAt?.toISOString() || null,
        invoiceNumber: o.invoiceNumber,
        invoiceFileName: o.invoiceFileName,
        invoiceIssuedAt: o.invoiceIssuedAt?.toISOString() || null,
        items: o.items.map((it) => ({
          id: it.id,
          sku: it.sku,
          productName: it.productName,
          variantName: it.variantName,
          imageUrl:
            it.imageUrl ||
            it.variant?.imageUrl ||
            it.variant?.product?.imageUrl ||
            "",
          packUnit: it.packUnit,
          quantity: it.quantity,
          unitPrice: it.unitPrice,
          lineTotal: it.lineTotal,
        })),
      }))}
    />
  );
}
