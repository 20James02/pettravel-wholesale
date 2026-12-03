import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";

function csvCell(val: unknown): string {
  return `"${String(val ?? "").replace(/"/g, '""')}"`;
}

export async function GET() {
  const user = await getSessionUser();
  if (!user || !hasPermission(user.role, "invoices:manage")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const orders = await prisma.order.findMany({
    where: { invoiceStatus: { in: ["REQUESTED", "ISSUED"] } },
    orderBy: [{ invoiceStatus: "desc" }, { invoiceRequestedAt: "desc" }],
  });

  const headers = [
    "Mã đơn",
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
      o.invoiceStatus === "ISSUED" ? "Đã phát hành" : "Chờ xuất",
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
      .map(csvCell)
      .join(",")
  );

  const csv = "\uFEFF" + [headers.map(csvCell).join(","), ...rows].join("\r\n");

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="PTPET-BangKeHoaDonDienTu.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
