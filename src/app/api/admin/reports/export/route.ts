import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { escapeCsvCell } from "@/lib/security";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdminPermission("orders:view");
    if (auth.response) return auth.response;

  const sp = request.nextUrl.searchParams;
  const rawDays = Number(sp.get("days") || 30);
  const days = Number.isFinite(rawDays)
    ? Math.min(365, Math.max(1, Math.floor(rawDays)))
    : 30;
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const orders = await prisma.order.findMany({
    where: { createdAt: { gte: since } },
    include: {
      user: { select: { shopName: true, phone: true, taxCode: true } },
      _count: { select: { items: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 5000,
  });

  const headers = [
    "Mã đơn",
    "Nhánh Admin (Tag)",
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
      o.ownerAdminTag || "Kho Tổng",
      o.createdAt.toISOString(),
      o.user?.shopName || `${o.shippingName} (Chưa có TK)`,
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
      o.invoiceTaxCode || o.user?.taxCode || "",
    ]
      .map(escapeCsvCell)
      .join(",")
  );

  const csv = "\uFEFF" + [headers.map(escapeCsvCell).join(","), ...rows].join("\r\n");

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="lyepet-bao-cao-don-hang-${days}ngay.csv"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    console.error("GET /api/admin/reports/export error:", err);
    return NextResponse.json(
      { error: "Không thể xuất báo cáo đơn hàng" },
      { status: 500 }
    );
  }
}
