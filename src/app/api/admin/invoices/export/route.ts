import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { escapeCsvCell } from "@/lib/security";

export async function GET() {
  const auth = await requireAdminPermission("invoices:manage");
  if (auth.response) return auth.response;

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
    orderBy: [{ invoiceStatus: "desc" }, { invoiceRequestedAt: "desc" }],
    take: 5000,
  });

  const INVOICE_STATUS_LABEL: Record<string, string> = {
    REQUESTED: "Chờ gửi nháp",
    DRAFT_SENT: "Đã gửi nháp (chờ khách)",
    CUSTOMER_CONFIRMED: "Khách đã xác nhận nháp",
    CUSTOMER_REJECTED: "Khách yêu cầu sửa nháp",
    ISSUED: "Đã phát hành",
  };

  const headers = [
    "Mã đơn",
    "Nhánh Admin (Tag)",
    "Trạng thái HĐĐT",
    "Số hóa đơn",
    "Tên Hộ KD / Công ty",
    "Mã số thuế",
    "Địa chỉ xuất hóa đơn",
    "Email nhận HĐ",
    "Tổng tiền đơn (VND)",
    "Ngày yêu cầu",
    "Ngày phát hành",
    "Tên file PDF",
  ];

  const rows = orders.map((o) =>
    [
      o.orderCode,
      o.ownerAdminTag || "Kho Tổng",
      INVOICE_STATUS_LABEL[o.invoiceStatus] || o.invoiceStatus,
      o.invoiceNumber,
      o.invoiceBusinessName,
      o.invoiceTaxCode,
      o.invoiceTaxAddress,
      o.invoiceEmail,
      o.totalAmount,
      o.invoiceRequestedAt?.toISOString() || "",
      o.invoiceIssuedAt?.toISOString() || "",
      o.invoiceFileName,
    ]
      .map(escapeCsvCell)
      .join(",")
  );

  const csv = "\uFEFF" + [headers.map(escapeCsvCell).join(","), ...rows].join("\r\n");

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="lyepet-bang-ke-hoa-don-dien-tu.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
