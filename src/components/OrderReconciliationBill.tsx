"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Download, Printer, CheckCircle2 } from "lucide-react";
import { formatVnd } from "@/lib/text";
import { useSettings } from "@/components/SettingsProvider";
import {
  exportOrderBillPng,
  getBillPaymentInfo,
  type BillOrderData,
} from "@/lib/export-bill-png";

export function OrderReconciliationBill({
  order,
  backHref,
}: {
  order: BillOrderData;
  backHref: string;
}) {
  const settings = useSettings();
  const [downloading, setDownloading] = useState(false);

  const totalUnits = order.items.reduce((sum, it) => sum + it.quantity, 0);
  const { paidAmount, remainingAmount, paymentLabel, statusLabel } =
    getBillPaymentInfo(order);

  const customerName = order.user?.shopName
    ? `${order.user.shopName} — ${order.shippingName}`
    : order.shippingName;

  const billDateStr = new Date().toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const orderDateStr = new Date(order.createdAt).toLocaleDateString("vi-VN");
  const shipLabel =
    order.shippingMethod === "BUS_CARGO"
      ? `Gửi chành xe${order.trackingNote ? ` (${order.trackingNote})` : ""}`
      : `Giao tận nơi${order.trackingNote ? ` (${order.trackingNote})` : ""}`;

  const handleDownloadPng = async () => {
    setDownloading(true);
    try {
      await exportOrderBillPng(order, {
        zaloPhone: settings.zaloPhone,
        hotline: settings.supportHotline,
      });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="mx-auto max-w-[900px] space-y-4 pb-10 print:max-w-none print:p-0">
      <style>{`
        @media print {
          @page { size: A4 portrait; margin: 10mm; }
          body { background: #ffffff !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
        }
      `}</style>

      {/* Top Action Bar (hidden when printing) */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs print:hidden">
        <Link
          href={backHref}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-teal-600 hover:text-teal-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Quay lại đơn hàng
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={downloading}
            onClick={handleDownloadPng}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-teal-800 disabled:opacity-60"
          >
            <Download className="h-3.5 w-3.5" />
            {downloading ? "Đang xuất ảnh..." : "Tải ảnh Bill (PNG)"}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
          >
            <Printer className="h-3.5 w-3.5" />
            In / Lưu PDF
          </button>
        </div>
      </div>

      {/* Horizontal scroll wrapper on narrow phones so the A4 bill keeps exact format */}
      <div className="overflow-x-auto pb-2 print:overflow-visible print:pb-0">
        <div className="mx-auto min-w-[780px] max-w-[840px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg print:min-w-0 print:max-w-none print:rounded-none print:border-0 print:shadow-none">
          {/* Top Teal Accent Bar */}
          <div className="h-2 bg-gradient-to-r from-teal-700 to-teal-500" />

          <div className="p-7 sm:p-8 print:p-5">
            {/* Header */}
            <div className="flex items-start justify-between gap-5 border-b-2 border-slate-100 pb-5">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-base font-black tracking-tight text-white shadow-sm">
                  PT.P
                </div>
                <div>
                  <div className="text-xl font-extrabold tracking-tight text-slate-900">
                    PT.PET WHOLESALE
                  </div>
                  <div className="text-xs text-slate-600">
                    Kho Sỉ Phụ Kiện &amp; Đồ Dùng Thú Cưng
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    Zalo / Hotline: {settings.zaloPhone || settings.supportHotline}
                  </div>
                </div>
              </div>

              <div className="text-right">
                <div className="text-[17px] font-extrabold uppercase tracking-wide text-teal-700">
                  Bill Đối Chiếu Chi Tiết Đơn Hàng
                </div>
                <div className="mt-1 font-mono text-[13px] font-bold text-slate-900">
                  Mã đơn: {order.orderCode}
                </div>
                <div className="mt-0.5 text-xs text-slate-600">
                  Ngày lập bill: {billDateStr}
                </div>
                <div
                  className={`mt-2 inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                    order.status === "COMPLETED"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-teal-200 bg-teal-50 text-teal-800"
                  }`}
                >
                  {order.status === "COMPLETED" && (
                    <CheckCircle2 className="h-3 w-3" />
                  )}
                  {statusLabel.replace(/^✓\s*/, "")}
                </div>
              </div>
            </div>

            {/* Customer & Order Info Card */}
            <div className="mt-4 grid grid-cols-12 gap-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-xs leading-relaxed">
              <div className="col-span-7 space-y-1">
                <div>
                  <span className="text-slate-500">Khách hàng / Đại lý: </span>
                  <strong className="text-slate-900">{customerName}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Số điện thoại / Zalo: </span>
                  <strong className="text-slate-900">
                    {order.zaloPhone || order.shippingPhone}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Địa chỉ nhận hàng: </span>
                  <strong className="text-slate-900">
                    {order.shippingAddress || "—"}
                  </strong>
                </div>
              </div>
              <div className="col-span-5 space-y-1">
                <div>
                  <span className="text-slate-500">Ngày đặt hàng: </span>
                  <strong className="text-slate-900">{orderDateStr}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Vận chuyển: </span>
                  <strong className="text-slate-900">{shipLabel}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Thanh toán: </span>
                  <strong
                    className={
                      paidAmount >= order.totalAmount
                        ? "text-emerald-700"
                        : "text-slate-900"
                    }
                  >
                    {paymentLabel}
                  </strong>
                </div>
              </div>
            </div>

            {/* Product Table (7 Columns) */}
            <div className="mt-5 overflow-hidden rounded-xl border border-slate-200">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-teal-100 bg-teal-50/80 text-[10.5px] font-extrabold uppercase tracking-wide text-teal-900">
                    <th className="w-10 px-2.5 py-3 text-center">STT</th>
                    <th className="w-16 px-2 py-3 text-center">Ảnh</th>
                    <th className="px-3 py-3 text-left">Tên sản phẩm</th>
                    <th className="px-3 py-3 text-left">Phân loại</th>
                    <th className="w-20 px-2 py-3 text-center">Số lượng</th>
                    <th className="w-28 px-3 py-3 text-right">Đơn giá</th>
                    <th className="w-32 px-3 py-3 text-right">Thành tiền</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {order.items.map((item, idx) => (
                    <tr
                      key={item.id}
                      className={idx % 2 === 1 ? "bg-slate-50/50" : "bg-white"}
                    >
                      <td className="px-2.5 py-2.5 text-center font-bold text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="px-2 py-2.5 text-center">
                        {item.imageUrl ? (
                          <img
                            src={item.imageUrl}
                            alt={item.sku}
                            className="mx-auto h-12 w-12 rounded-lg border border-slate-200 bg-white object-cover"
                          />
                        ) : (
                          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-[10px] font-bold text-slate-400">
                            PT.P
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-bold text-slate-900">
                          {item.productName}
                        </div>
                        <span className="mt-0.5 inline-block rounded bg-teal-50 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-teal-800">
                          {item.sku}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="inline-block rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                          {item.variantName}
                        </span>
                      </td>
                      <td className="px-2 py-2.5 text-center text-[13px] font-extrabold tabular-nums text-slate-900">
                        {item.quantity}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-slate-600">
                        {formatVnd(item.unitPrice)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-[13px] font-extrabold tabular-nums text-slate-900">
                        {formatVnd(item.lineTotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Bottom Summary & Notes */}
            <div className="mt-5 grid grid-cols-12 items-start gap-5">
              <div className="col-span-6 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3.5 text-[11.5px] leading-relaxed text-slate-600">
                <div className="mb-1 font-bold text-slate-900">
                  Ghi chú đối chiếu &amp; hậu mãi:
                </div>
                <p>
                  • Phiếu này dùng làm chứng từ đối chiếu chi tiết hàng hóa sau
                  khi giao nhận hoàn tất.
                </p>
                <p>
                  • Tổng số lượng thực giao:{" "}
                  <strong className="text-slate-900">
                    {totalUnits} sản phẩm
                  </strong>{" "}
                  ({order.items.length} phân loại).
                </p>
                <p>
                  • Nếu cần hỗ trợ xuất Hóa đơn điện tử (VAT) hoặc kiểm tra hàng
                  lỗi, vui lòng nhắn Zalo PT.PET (
                  <strong>{settings.zaloPhone}</strong>) kèm mã đơn{" "}
                  <strong className="font-mono text-slate-900">
                    {order.orderCode}
                  </strong>
                  .
                </p>
              </div>

              <div className="col-span-6 rounded-xl border border-slate-200 bg-white p-4">
                <div className="space-y-1.5 text-xs text-slate-600">
                  <div className="flex justify-between">
                    <span>Tổng số lượng</span>
                    <strong className="tabular-nums text-slate-900">
                      {totalUnits} sản phẩm
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Tạm tính tiền hàng</span>
                    <strong className="tabular-nums text-slate-900">
                      {formatVnd(order.subtotal)}
                    </strong>
                  </div>
                  {order.discountAmount > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>
                        Giảm giá Voucher
                        {order.voucherCode ? ` (${order.voucherCode})` : ""}
                      </span>
                      <strong className="tabular-nums">
                        -{formatVnd(order.discountAmount)}
                      </strong>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>Phí vận chuyển</span>
                    <strong className="tabular-nums text-slate-900">
                      {order.shippingFee > 0
                        ? formatVnd(order.shippingFee)
                        : "Miễn phí"}
                    </strong>
                  </div>
                </div>

                <div className="mt-2.5 flex items-baseline justify-between border-t-2 border-teal-700 pt-2.5">
                  <span className="text-xs font-extrabold uppercase text-slate-900">
                    Tổng tiền
                  </span>
                  <span className="text-xl font-black tabular-nums text-teal-700">
                    {formatVnd(order.totalAmount)}
                  </span>
                </div>

                <div className="mt-2.5 flex items-center justify-between rounded-lg bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-800">
                  <span>Đã thanh toán: {formatVnd(paidAmount)}</span>
                  <span>Còn lại: {formatVnd(remainingAmount)}</span>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="mt-6 flex items-end justify-between border-t border-slate-200 pt-4 text-[11.5px] text-slate-500">
              <div>
                <div className="font-bold text-slate-900">
                  Cảm ơn Quý Đại Lý đã tin tưởng nhập hàng tại PT.PET!
                </div>
                <div>
                  Chứng từ được xuất tự động từ hệ thống Kho Sỉ PT.PET.
                </div>
              </div>
              <div className="min-w-[190px] text-center">
                <div className="mb-7 font-bold text-slate-700">
                  Đại diện Đại lý / Người nhận
                </div>
                <div className="border-t border-dashed border-slate-400 pt-1 text-[10.5px] text-slate-500">
                  Ký &amp; ghi rõ họ tên
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
