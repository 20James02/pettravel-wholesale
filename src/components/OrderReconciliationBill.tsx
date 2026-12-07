"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Download,
  Printer,
  CheckCircle2,
  Image as ImageIcon,
  ImageOff,
} from "lucide-react";
import { formatDateTimeVN, formatDateVN, formatVnd } from "@/lib/text";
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
  const [downloadError, setDownloadError] = useState("");
  const [showImages, setShowImages] = useState(true);

  const totalUnits = order.items.reduce((sum, it) => sum + it.quantity, 0);
  const { statusLabel } = getBillPaymentInfo(order);

  const customerName = order.user?.shopName
    ? `${order.user.shopName} — ${order.shippingName}`
    : order.shippingName;

  const [billDateStr, setBillDateStr] = useState(() =>
    formatDateTimeVN(order.createdAt)
  );
  useEffect(() => {
    setBillDateStr(formatDateTimeVN(new Date()));
  }, []);
  const orderDateStr = formatDateVN(order.createdAt);
  const shipLabel =
    order.shippingMethod === "BUS_CARGO"
      ? `Chành xe${order.trackingNote ? ` (${order.trackingNote})` : ""}`
      : `Giao tận nơi${order.trackingNote ? ` (${order.trackingNote})` : ""}`;

  const handleDownloadPng = async () => {
    setDownloading(true);
    setDownloadError("");
    try {
      await exportOrderBillPng(
        order,
        {
          zaloPhone: settings.zaloPhone,
          hotline: settings.supportHotline,
        },
        { showImages }
      );
    } catch (err) {
      console.error("Export PNG bill failed:", err);
      setDownloadError(
        err instanceof Error
          ? err.message
          : "Không thể tải ảnh Bill PNG. Vui lòng thử lại hoặc dùng nút In / Lưu PDF."
      );
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="mx-auto max-w-[880px] space-y-3 pb-10 print:max-w-none print:space-y-0 print:p-0">
      <style>{`
        @media print {
          @page { size: A4 portrait; margin: 7mm; }
          body {
            background: #ffffff !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          header, nav { display: none !important; }
          table.bill-pdf-table thead { display: table-header-group; }
          table.bill-pdf-table tr { break-inside: avoid; page-break-inside: avoid; }
          .bill-keep-together { break-inside: avoid; page-break-inside: avoid; }
        }
      `}</style>

      {/* Top Action Bar (hidden when printing) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 shadow-xs print:hidden">
        <Link
          href={backHref}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-teal-600 hover:text-teal-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Quay lại đơn hàng
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowImages((v) => !v)}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              showImages
                ? "border-teal-200 bg-teal-50 text-teal-800"
                : "border-slate-200 bg-slate-50 text-slate-600"
            }`}
            title="Ẩn ảnh để in PDF siêu gọn cho đơn nhiều sản phẩm"
          >
            {showImages ? (
              <ImageIcon className="h-3.5 w-3.5" />
            ) : (
              <ImageOff className="h-3.5 w-3.5" />
            )}
            {showImages ? "Có ảnh nhỏ" : "Siêu gọn (không ảnh)"}
          </button>

          <button
            type="button"
            disabled={downloading}
            onClick={handleDownloadPng}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-teal-800 disabled:opacity-60"
          >
            <Download className="h-3.5 w-3.5" />
            {downloading ? "Đang xuất ảnh..." : "Tải ảnh Bill (PNG)"}
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
          >
            <Printer className="h-3.5 w-3.5" />
            In / Lưu PDF
          </button>
        </div>
      </div>

      {downloadError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700 print:hidden">
          {downloadError}
        </div>
      )}

      {/* Horizontal scroll wrapper on narrow phones so the compact A4 bill keeps exact format */}
      <div className="overflow-x-auto pb-2 print:overflow-visible print:pb-0">
        <div className="mx-auto min-w-[740px] max-w-[820px] overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-md print:min-w-0 print:max-w-none print:rounded-2xl print:border print:border-slate-300 print:shadow-none">
          {/* Top Teal Accent Bar */}
          <div className="h-1.5 bg-gradient-to-r from-teal-700 to-teal-500" />

          <div className="p-5 sm:p-6 print:p-5">
            {/* Compact PDF Header */}
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2.5">
                <img
                  src="/brand-logo.png"
                  alt="LyePet WholeSale"
                  className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 bg-white object-cover"
                />
                <div>
                  <div className="text-base font-extrabold leading-tight tracking-tight text-slate-900">
                    LyePet WholeSale
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Tổng kho Phụ Kiện Thú Cưng
                  </div>
                  <div className="text-[10.5px] text-slate-500">
                    Zalo / Hotline:{" "}
                    {settings.zaloPhone || settings.supportHotline}
                  </div>
                </div>
              </div>

              <div className="text-right">
                <div className="text-sm font-extrabold uppercase tracking-wide text-teal-700">
                  Bill Đối Chiếu Đơn Hàng
                </div>
                <div className="mt-0.5 font-mono text-xs font-bold text-slate-900">
                  Mã đơn: {order.orderCode}
                </div>
                <div className="mt-0.5 flex items-center justify-end gap-1.5 text-[10.5px] text-slate-600">
                  <span>Lập bill: {billDateStr}</span>
                  <span>·</span>
                  <span
                    className={`inline-flex items-center gap-0.5 font-bold ${
                      order.status === "COMPLETED"
                        ? "text-emerald-700"
                        : "text-teal-700"
                    }`}
                  >
                    {order.status === "COMPLETED" && (
                      <CheckCircle2 className="h-3 w-3" />
                    )}
                    {statusLabel.replace(/^✓\s*/, "")}
                  </span>
                </div>
              </div>
            </div>

            {/* Compact Customer & Order Info Strip */}
            <div className="mt-2.5 grid grid-cols-12 gap-x-4 gap-y-0.5 rounded-lg border border-slate-200 bg-slate-50/90 px-3 py-2 text-[11px] leading-snug">
              <div className="col-span-7 space-y-0.5">
                <div className="truncate">
                  <span className="text-slate-500">Khách hàng: </span>
                  <strong className="text-slate-900">{customerName}</strong>
                </div>
                <div className="truncate">
                  <span className="text-slate-500">SĐT / Zalo: </span>
                  <strong className="text-slate-900">
                    {order.zaloPhone || order.shippingPhone}
                  </strong>
                </div>
                <div className="truncate">
                  <span className="text-slate-500">Địa chỉ: </span>
                  <strong className="text-slate-900">
                    {order.shippingAddress || "—"}
                  </strong>
                </div>
              </div>
              <div className="col-span-5 space-y-0.5">
                <div className="truncate">
                  <span className="text-slate-500">Ngày đặt: </span>
                  <strong className="text-slate-900">{orderDateStr}</strong>
                </div>
                <div className="truncate">
                  <span className="text-slate-500">Vận chuyển: </span>
                  <strong className="text-slate-900">{shipLabel}</strong>
                </div>
                <div className="truncate">
                  <span className="text-slate-500">Tổng hàng: </span>
                  <strong className="text-teal-800">
                    {order.items.length} mã · {totalUnits} SP
                  </strong>
                </div>
              </div>
            </div>

            {/* High-Density Compact Product Table (Code instead of full product name) */}
            <div className="mt-3 overflow-hidden rounded-lg border border-slate-300 print:rounded-lg">
              <table className="bill-pdf-table w-full border-collapse text-[11px]">
                <thead>
                  <tr className="border-b border-teal-200 bg-teal-50/90 text-[10px] font-extrabold uppercase tracking-wide text-teal-900">
                    <th className="w-9 px-2 py-1.5 text-center">STT</th>
                    {showImages && (
                      <th className="w-10 px-1.5 py-1.5 text-center">Ảnh</th>
                    )}
                    <th className="w-44 px-2.5 py-1.5 text-left">Mã SP</th>
                    <th className="px-2.5 py-1.5 text-left">Phân loại</th>
                    <th className="w-14 px-2 py-1.5 text-center">SL</th>
                    <th className="w-24 px-2.5 py-1.5 text-right">Đơn giá</th>
                    <th className="w-28 px-2.5 py-1.5 text-right">
                      Thành tiền
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80">
                  {order.items.map((item, idx) => (
                    <tr
                      key={item.id}
                      className={idx % 2 === 1 ? "bg-slate-50/70" : "bg-white"}
                    >
                      <td className="px-2 py-1 text-center font-semibold text-slate-500">
                        {idx + 1}
                      </td>
                      {showImages && (
                        <td className="px-1.5 py-1 text-center">
                          {item.imageUrl ? (
                            <img
                              src={item.imageUrl}
                              alt={item.sku}
                              className="mx-auto h-6 w-6 rounded border border-slate-200 bg-white object-cover print:h-5 print:w-5"
                            />
                          ) : (
                            <div className="mx-auto flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-slate-50 text-[8px] font-bold text-slate-400 print:h-5 print:w-5">
                              LP
                            </div>
                          )}
                        </td>
                      )}
                      <td className="px-2.5 py-1">
                        <span className="font-mono text-[11px] font-bold text-teal-800">
                          {item.sku}
                        </span>
                      </td>
                      <td className="px-2.5 py-1 font-medium text-slate-700">
                        {item.variantName}
                      </td>
                      <td className="px-2 py-1 text-center font-extrabold tabular-nums text-slate-900">
                        {item.quantity}
                      </td>
                      <td className="px-2.5 py-1 text-right tabular-nums text-slate-600">
                        {formatVnd(item.unitPrice)}
                      </td>
                      <td className="px-2.5 py-1 text-right font-bold tabular-nums text-slate-900">
                        {formatVnd(item.lineTotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Compact Summary & Notes (never splits across PDF pages) */}
            <div className="bill-keep-together mt-3 grid grid-cols-12 items-start gap-3">
              <div className="col-span-6 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-[10.5px] leading-snug text-slate-600">
                <div className="mb-0.5 font-bold text-slate-900">
                  Ghi chú đối chiếu:
                </div>
                <p>• Phiếu dùng để đối chiếu mã hàng &amp; số lượng thực giao.</p>
                <p>
                  • Tổng thực giao:{" "}
                  <strong className="text-slate-900">
                    {totalUnits} sản phẩm
                  </strong>{" "}
                  ({order.items.length} phân loại).
                </p>
                <p>
                  • Hỗ trợ HĐĐT (VAT) / kiểm tra hàng: Zalo{" "}
                  <strong>{settings.zaloPhone}</strong> (mã đơn{" "}
                  <strong className="font-mono text-slate-900">
                    {order.orderCode}
                  </strong>
                  ).
                </p>
              </div>

              <div className="col-span-6 rounded-lg border border-slate-300 bg-white px-3 py-2">
                <div className="space-y-1 text-[11px] text-slate-600">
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
                        Giảm giá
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
                        : "Báo sau qua Zalo"}
                    </strong>
                  </div>
                </div>

                <div className="mt-1.5 flex items-baseline justify-between border-t-2 border-teal-700 pt-1.5">
                  <span className="text-[11px] font-extrabold uppercase text-slate-900">
                    Tổng tiền
                  </span>
                  <span className="text-base font-black tabular-nums text-teal-700">
                    {formatVnd(order.totalAmount)}
                  </span>
                </div>
              </div>
            </div>

            {/* Compact Footer */}
            <div className="bill-keep-together mt-3.5 flex items-end justify-between border-t border-slate-200 pt-2.5 text-[10.5px] text-slate-500">
              <div>
                <div className="font-bold text-slate-900">
                  Cảm ơn Quý Đại Lý đã tin tưởng nhập hàng tại LyePet WholeSale!
                </div>
                <div>
                  Chứng từ được xuất tự động từ hệ thống Kho Sỉ LyePet WholeSale.
                </div>
              </div>
              <div className="min-w-[170px] text-center">
                <div className="mb-6 font-bold text-slate-700">
                  Đại diện Đại lý / Người nhận
                </div>
                <div className="border-t border-dashed border-slate-400 pt-0.5 text-[9.5px] text-slate-500">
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
