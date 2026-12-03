import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";

function csvCell(val: unknown): string {
  const s = String(val ?? "").replace(/"/g, '""');
  return `"${s}"`;
}

export async function GET(request: NextRequest) {
  const user = await getSessionUser();
  if (!user || !hasPermission(user.role, "dashboard:view")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const sp = request.nextUrl.searchParams;
  const days = Math.min(365, Math.max(1, Number(sp.get("days") || 30)));
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const orders = await prisma.order.findMany({
    where: { createdAt: { gte: since } },
    include: {
      user: { select: { shopName: true, phone: true, taxCode: true } },
      _count: { select: { items: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const headers = [
    "Mã đơn",
    "Ngày tạo",
    "Đại lý / Shop",
    "SĐT",
    "Trạng thái đơn",
    "Thanh toán",
    "Vận chuyển",
    "Số SKU",
    "Tạm tính",
    "Chiết khấu",
    "Phí ship",
    "Tổng cộng",
    "Tiền cọc",
    "Còn lại (COD)",
    "Hóa đơn điện tử",
    "Số HĐĐT",
    "MST",
  ];

  const rows = orders.map((o) =>
    [
      o.orderCode,
      o.createdAt.toISOString(),
      o.user.shopName,
      o.shippingPhone,
      o.status,
      o.paymentStatus,
      o.shippingMethod,
      o._count.items,
      o.subtotal,
      o.discountAmount,
      o.shippingFee,
      o.totalAmount,
      o.depositAmount,
      o.codAmount,
      o.invoiceStatus,
      o.invoiceNumber,
      o.invoiceTaxCode || o.user.taxCode || "",
    ]
      .map(csvCell)
      .join(",")
  );

  const csv = "\uFEFF" + [headers.map(csvCell).join(","), ...rows].join("\r\n");

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="PTPET-BaoCaoDonHang-${days}ngay.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
