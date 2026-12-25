import { NextRequest, NextResponse } from "next/server";
import { requireAdminPermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canAccessDropshipPartner } from "@/lib/dropship";

function csvCell(v: string | number | null | undefined): string {
  const s = String(v ?? "");
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

const TYPE_LABEL: Record<string, string> = {
  ORDER_CHARGE: "Tiền hàng đơn",
  PACKING_FEE: "Phí đóng gói",
  ORDER_CANCEL_REFUND: "Hoàn hủy / Lỗi kho",
  PAYMENT_RECEIVED: "Thanh toán đối soát",
  MANUAL_ADJUSTMENT: "Điều chỉnh thủ công",
};

export async function GET(req: NextRequest) {
  const auth = await requireAdminPermission("orders:view");
  if (auth.response) return auth.response;

  const { searchParams } = new URL(req.url);
  const partnerId = String(searchParams.get("partnerId") || "").trim();
  const range = String(searchParams.get("range") || "30d").trim();

  if (!partnerId) {
    return NextResponse.json({ error: "Thiếu partnerId" }, { status: 400 });
  }

  const partner = await prisma.dropshipPartner.findUnique({
    where: { id: partnerId },
    select: {
      id: true,
      code: true,
      name: true,
      zaloPhone: true,
      ownerAdminId: true,
      debtBalance: true,
    },
  });

  if (!partner) {
    return NextResponse.json({ error: "Không tìm thấy đối tác" }, { status: 404 });
  }
  if (!canAccessDropshipPartner(auth.user, partner)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let since: Date | undefined;
  const now = new Date();
  if (range === "7d") {
    since = new Date(now.getTime() - 7 * 86400_000);
  } else if (range === "30d") {
    since = new Date(now.getTime() - 30 * 86400_000);
  } else if (range === "month") {
    since = new Date(now.getFullYear(), now.getMonth(), 1);
  }

  const entries = await prisma.dropshipDebtLedger.findMany({
    where: {
      partnerId: partner.id,
      ...(since ? { createdAt: { gte: since } } : {}),
    },
    include: {
      order: { select: { orderCode: true, externalOrderCode: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  let sumProduct = 0;
  let sumPacking = 0;
  let sumRefund = 0;
  let sumPaid = 0;

  const rows: string[] = [];
  rows.push(
    [
      "Ngày giờ",
      "Mã đơn / Tham chiếu",
      "Mã đơn sàn",
      "Loại bút toán",
      "Tiền hàng (VND)",
      "Phí đóng gói (VND)",
      "Hoàn lỗi kho / Hủy (VND)",
      "Đã thanh toán (VND)",
      "Điều chỉnh khác (VND)",
      "Dư nợ sau GD (VND)",
      "Ghi chú",
    ]
      .map(csvCell)
      .join(",")
  );

  for (const e of entries) {
    const prodCol = e.type === "ORDER_CHARGE" ? e.amount : 0;
    const packCol = e.type === "PACKING_FEE" ? e.amount : 0;
    const refundCol = e.type === "ORDER_CANCEL_REFUND" ? e.amount : 0;
    const paidCol = e.type === "PAYMENT_RECEIVED" ? Math.abs(e.amount) : 0;
    const adjCol = e.type === "MANUAL_ADJUSTMENT" ? e.amount : 0;

    sumProduct += prodCol;
    sumPacking += packCol;
    sumRefund += refundCol;
    sumPaid += paidCol;

    const dt = new Date(e.createdAt).toLocaleString("vi-VN", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });

    rows.push(
      [
        dt,
        e.order?.orderCode || e.referenceCode || "",
        e.order?.externalOrderCode || "",
        TYPE_LABEL[e.type] || e.type,
        prodCol || "",
        packCol || "",
        refundCol || "",
        paidCol || "",
        adjCol || "",
        e.balanceAfter,
        e.note,
      ]
        .map(csvCell)
        .join(",")
    );
  }

  // Summary row
  rows.push(
    [
      "TỔNG CỘNG KỲ NÀY",
      `${partner.name} (${partner.code})`,
      "",
      `${entries.length} giao dịch`,
      sumProduct,
      sumPacking,
      sumRefund,
      sumPaid,
      "",
      partner.debtBalance,
      `Dư nợ hiện tại: ${partner.debtBalance.toLocaleString("vi-VN")} đ`,
    ]
      .map(csvCell)
      .join(",")
  );

  // UTF-8 BOM for clean Vietnamese rendering in Microsoft Excel
  const csvBody = "\uFEFF" + rows.join("\r\n");
  const dateStamp = now.toISOString().slice(0, 10);
  const fileName = `cong-no-dropship-${partner.code.toLowerCase()}-${range}-${dateStamp}.csv`;

  return new NextResponse(csvBody, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}
