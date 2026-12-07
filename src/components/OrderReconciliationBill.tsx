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
import { useI18n } from "@/components/I18nProvider";
import { useContactChannel } from "@/components/ContactChannelProvider";
import { getExtendedStrings } from "@/lib/i18n/extended-strings";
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
  const contact = useContactChannel();
  const { locale, usdRate, formatPrice, formatUsd } = useI18n();
  const ext = getExtendedStrings(locale);
  const b = ext.bill;

  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const [showImages, setShowImages] = useState(true);

  const isWhatsAppBill =
    locale !== "vi" || order.contactChannel === "WHATSAPP" || contact.isWhatsApp;
  const adminContactLabel = isWhatsAppBill ? "WhatsApp" : "Zalo / Hotline";
  const adminContactPhone = isWhatsAppBill
    ? contact.adminPhone
    : settings.zaloPhone || settings.supportHotline || "0868247625";

  const totalUnits = order.items.reduce((sum, it) => sum + it.quantity, 0);
  const { paidAmount, remainingAmount, statusLabel } = getBillPaymentInfo(
    order,
    locale
  );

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
      ? `${b.shipCargo}${order.trackingNote ? ` (${order.trackingNote})` : ""}`
      : `${b.shipDelivery}${order.trackingNote ? ` (${order.trackingNote})` : ""}`;

  const handleDownloadPng = async () => {
    setDownloading(true);
    setDownloadError("");
    try {
      await exportOrderBillPng(
        order,
        {
          zaloPhone: settings.zaloPhone || "0868247625",
          hotline: settings.supportHotline || "0868247625",
          whatsappPhone: contact.adminPhone,
          isWhatsApp: isWhatsAppBill,
        },
        {
          showImages,
          locale,
          usdRate,
        }
      );
    } catch (err) {
      console.error("Export PNG bill failed:", err);
      setDownloadError(
        err instanceof Error ? err.message : "Failed to export PNG"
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
          {b.backToOrder}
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
          >
            {showImages ? (
              <ImageIcon className="h-3.5 w-3.5" />
            ) : (
              <ImageOff className="h-3.5 w-3.5" />
            )}
            {showImages ? b.showThumbnails : b.compactNoPhoto}
          </button>

          <button
            type="button"
            disabled={downloading}
            onClick={handleDownloadPng}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-teal-800 disabled:opacity-60"
          >
            <Download className="h-3.5 w-3.5" />
            {downloading ? b.exportingPng : b.downloadPng}
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
          >
            <Printer className="h-3.5 w-3.5" />
            {b.printPdf}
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
                    {b.brandSubtitle}
                  </div>
                  <div className="text-[10.5px] text-slate-500">
                    {adminContactLabel}: {adminContactPhone}
                  </div>
                </div>
              </div>

              <div className="text-right">
                <div className="text-sm font-extrabold uppercase tracking-wide text-teal-700">
                  {b.billTitle}
                </div>
                <div className="mt-0.5 font-mono text-xs font-bold text-slate-900">
                  {b.orderCodeLabel}: {order.orderCode}
                </div>
                <div className="mt-0.5 flex items-center justify-end gap-1.5 text-[10.5px] text-slate-600">
                  <span>
                    {b.issuedAtLabel}: {billDateStr}
                  </span>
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
                  <span className="text-slate-500">{b.customerLabel}: </span>
                  <strong className="text-slate-900">{customerName}</strong>
                </div>
                <div className="truncate">
                  <span className="text-slate-500">{b.contactLabel}: </span>
                  <strong className="text-slate-900">
                    {order.zaloPhone || order.shippingPhone}
                  </strong>
                </div>
                <div className="truncate">
                  <span className="text-slate-500">{b.addressLabel}: </span>
                  <strong className="text-slate-900">
                    {order.shippingAddress || "—"}
                  </strong>
                </div>
              </div>
              <div className="col-span-5 space-y-0.5">
                <div className="truncate">
                  <span className="text-slate-500">{b.orderDateLabel}: </span>
                  <strong className="text-slate-900">{orderDateStr}</strong>
                </div>
                <div className="truncate">
                  <span className="text-slate-500">{b.shippingLabel}: </span>
                  <strong className="text-slate-900">{shipLabel}</strong>
                </div>
                <div className="truncate">
                  <span className="text-slate-500">{b.totalItemsLabel}: </span>
                  <strong className="text-teal-800">
                    {order.items.length} {b.skusUnit} · {totalUnits} {b.pcsUnit}
                  </strong>
                </div>
              </div>
            </div>

            {/* High-Density Product Table (includes SKU + Product Name + Variant + ~USD) */}
            <div className="mt-3 overflow-hidden rounded-lg border border-slate-300 print:rounded-lg">
              <table className="bill-pdf-table w-full border-collapse text-[11px]">
                <thead>
                  <tr className="border-b border-teal-200 bg-teal-50/90 text-[10px] font-extrabold uppercase tracking-wide text-teal-900">
                    <th className="w-9 px-2 py-1.5 text-center">{b.colNo}</th>
                    {showImages && (
                      <th className="w-10 px-1.5 py-1.5 text-center">
                        {b.colPhoto}
                      </th>
                    )}
                    <th className="px-2.5 py-1.5 text-left">
                      {b.colProductSku}
                    </th>
                    <th className="w-36 px-2.5 py-1.5 text-left">
                      {b.colVariant}
                    </th>
                    <th className="w-14 px-2 py-1.5 text-center">{b.colQty}</th>
                    <th className="w-28 px-2.5 py-1.5 text-right">
                      {b.colUnitPrice}
                    </th>
                    <th className="w-32 px-2.5 py-1.5 text-right">
                      {b.colLineTotal}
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
                        <span className="font-mono text-[10.5px] font-bold text-teal-800">
                          {item.sku}
                        </span>
                        {item.productName && (
                          <div className="line-clamp-1 text-[10.5px] font-medium text-slate-800">
                            {item.productName}
                          </div>
                        )}
                      </td>
                      <td className="px-2.5 py-1 font-medium text-slate-700">
                        {item.variantName}
                      </td>
                      <td className="px-2 py-1 text-center font-extrabold tabular-nums text-slate-900">
                        {item.quantity}
                      </td>
                      <td className="px-2.5 py-1 text-right tabular-nums text-slate-600">
                        <div>{formatVnd(item.unitPrice)}</div>
                        {formatUsd(item.unitPrice) && (
                          <div className="text-[9.5px] text-slate-400">
                            {formatUsd(item.unitPrice)}
                          </div>
                        )}
                      </td>
                      <td className="px-2.5 py-1 text-right font-bold tabular-nums text-slate-900">
                        <div>{formatVnd(item.lineTotal)}</div>
                        {formatUsd(item.lineTotal) && (
                          <div className="text-[9.5px] font-semibold text-slate-500">
                            {formatUsd(item.lineTotal)}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Compact Summary & Notes */}
            <div className="bill-keep-together mt-3 grid grid-cols-12 items-start gap-3">
              <div className="col-span-6 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-[10.5px] leading-snug text-slate-600">
                <div className="mb-0.5 font-bold text-slate-900">
                  {b.notesTitle}
                </div>
                <p>{b.note1}</p>
                <p>
                  {b.note2Prefix}:{" "}
                  <strong className="text-slate-900">
                    {totalUnits} {b.pcsUnit}
                  </strong>{" "}
                  ({order.items.length} {b.skusUnit}).
                </p>
                <p>
                  {b.note3Prefix}: {adminContactLabel}{" "}
                  <strong>{adminContactPhone}</strong> ({b.orderCodeLabel}{" "}
                  <strong className="font-mono text-slate-900">
                    {order.orderCode}
                  </strong>
                  ).
                </p>
                {locale !== "vi" && (
                  <p className="mt-0.5 text-[10px] text-slate-500">
                    • {b.usdApproxNote}
                  </p>
                )}
              </div>

              <div className="col-span-6 rounded-lg border border-slate-300 bg-white px-3 py-2">
                <div className="space-y-1 text-[11px] text-slate-600">
                  <div className="flex justify-between">
                    <span>{b.totalQtyLabel}</span>
                    <strong className="tabular-nums text-slate-900">
                      {totalUnits} {b.pcsUnit}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span>{b.subtotalLabel}</span>
                    <strong className="tabular-nums text-slate-900">
                      {formatPrice(order.subtotal)}
                    </strong>
                  </div>
                  {order.discountAmount > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>
                        {b.discountLabel}
                        {order.voucherCode ? ` (${order.voucherCode})` : ""}
                      </span>
                      <strong className="tabular-nums">
                        -{formatPrice(order.discountAmount)}
                      </strong>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>{b.shippingFeeLabel}</span>
                    <strong className="tabular-nums text-slate-900">
                      {order.shippingFee > 0
                        ? formatPrice(order.shippingFee)
                        : isWhatsAppBill
                          ? b.shippingQuotedWa
                          : b.shippingQuotedZalo}
                    </strong>
                  </div>
                  {paidAmount > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>{b.depositPaidLabel}</span>
                      <strong className="tabular-nums">
                        {formatPrice(paidAmount)}
                      </strong>
                    </div>
                  )}
                </div>

                <div className="mt-1.5 flex items-baseline justify-between border-t-2 border-teal-700 pt-1.5">
                  <span className="text-[11px] font-extrabold uppercase text-slate-900">
                    {b.grandTotalLabel}
                  </span>
                  <div className="text-right">
                    <div className="text-base font-black tabular-nums text-teal-700">
                      {formatVnd(order.totalAmount)}
                    </div>
                    {formatUsd(order.totalAmount) && (
                      <div className="text-[11px] font-bold tabular-nums text-slate-500">
                        {formatUsd(order.totalAmount)}
                      </div>
                    )}
                  </div>
                </div>

                {paidAmount > 0 && remainingAmount > 0 && (
                  <div className="mt-1 flex justify-between border-t border-slate-100 pt-1 text-[11px] font-bold text-amber-800">
                    <span>{b.remainingCodLabel}</span>
                    <span className="tabular-nums">
                      {formatPrice(remainingAmount)}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Compact Footer */}
            <div className="bill-keep-together mt-3.5 flex items-end justify-between border-t border-slate-200 pt-2.5 text-[10.5px] text-slate-500">
              <div>
                <div className="font-bold text-slate-900">
                  {b.thankYouLine}
                </div>
                <div>{b.autoGeneratedLine}</div>
              </div>
              <div className="min-w-[170px] text-center">
                <div className="mb-6 font-bold text-slate-700">
                  {b.receiverSignTitle}
                </div>
                <div className="border-t border-dashed border-slate-400 pt-0.5 text-[9.5px] text-slate-500">
                  {b.receiverSignSub}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
