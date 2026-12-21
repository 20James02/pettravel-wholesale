"use client";

import React, { useEffect, useState } from "react";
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
import { groupOrderItems } from "@/lib/order-grouping";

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
  const groupedCategories = groupOrderItems(order.items);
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

      {/* Responsive Bill Sheet: fluid mobile fit (< md) + exact A4 format on Desktop (>= md) & Print */}
      <div className="pb-2 md:overflow-x-auto print:overflow-visible print:pb-0">
        <div className="mx-auto w-full max-w-[820px] overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-md md:min-w-[740px] print:min-w-0 print:max-w-none print:rounded-2xl print:border print:border-slate-300 print:shadow-none">
          {/* Top Teal Accent Bar */}
          <div className="h-1.5 bg-gradient-to-r from-teal-700 to-teal-500" />

          <div className="p-3.5 sm:p-6 print:p-5">
            {/* Compact PDF Header */}
            <div className="flex flex-col gap-2.5 border-b border-slate-200 pb-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4 print:flex-row print:items-start print:justify-between">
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

              <div className="text-left sm:text-right print:text-right">
                <div className="text-sm font-extrabold uppercase tracking-wide text-teal-700">
                  {b.billTitle}
                </div>
                <div className="mt-0.5 font-mono text-xs font-bold text-slate-900">
                  {b.orderCodeLabel}: {order.orderCode}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10.5px] text-slate-600 sm:justify-end print:justify-end">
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
            <div className="mt-2.5 grid grid-cols-1 gap-1.5 rounded-lg border border-slate-200 bg-slate-50/90 px-3 py-2 text-[11px] leading-snug sm:grid-cols-12 sm:gap-x-4 sm:gap-y-0.5 print:grid-cols-12">
              <div className="space-y-0.5 sm:col-span-7 print:col-span-7">
                <div className="break-words sm:truncate">
                  <span className="text-slate-500">{b.customerLabel}: </span>
                  <strong className="text-slate-900">{customerName}</strong>
                </div>
                <div className="truncate">
                  <span className="text-slate-500">{b.contactLabel}: </span>
                  <strong className="text-slate-900">
                    {order.zaloPhone || order.shippingPhone}
                  </strong>
                </div>
                <div className="break-words sm:truncate">
                  <span className="text-slate-500">{b.addressLabel}: </span>
                  <strong className="text-slate-900">
                    {order.shippingAddress || "—"}
                  </strong>
                </div>
              </div>
              <div className="space-y-0.5 border-t border-slate-200/70 pt-1.5 sm:col-span-5 sm:border-t-0 sm:pt-0 print:col-span-5 print:border-t-0 print:pt-0">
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

            {/* Mobile Fluid Item List (< md, hidden in print) — fits 360px–390px screens with zero horizontal overflow */}
            <div className="mt-3 overflow-hidden rounded-lg border border-slate-300 md:hidden print:hidden">
              <div className="flex items-center justify-between border-b border-teal-200 bg-teal-50/90 px-2.5 py-1.5 text-[10px] font-extrabold uppercase tracking-wide text-teal-900">
                <span>{b.colProductSku}</span>
                <span>{b.colQty} · {b.colLineTotal}</span>
              </div>
              <div className="divide-y divide-slate-200">
                {groupedCategories.map((catGroup) => (
                  <div key={catGroup.categoryKey}>
                    <div className="flex items-center justify-between bg-slate-100 px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-wide text-slate-700">
                      <span>{catGroup.categoryName}</span>
                      <span className="tabular-nums text-teal-800">
                        {catGroup.totalQty} {b.pcsUnit}
                      </span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {catGroup.products.map((prodGroup) => (
                        <div key={prodGroup.groupKey} className="px-2.5 py-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex min-w-0 items-start gap-2">
                              {showImages &&
                                (prodGroup.productImageUrl ? (
                                  <img
                                    src={prodGroup.productImageUrl}
                                    alt={prodGroup.productName}
                                    className="h-9 w-9 shrink-0 rounded border border-slate-200 bg-white object-cover"
                                  />
                                ) : (
                                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-slate-200 bg-slate-50 text-[8px] font-bold text-slate-400">
                                    LP
                                  </div>
                                ))}
                              <div className="min-w-0">
                                <div className="text-[11px] font-bold leading-snug text-slate-900">
                                  {prodGroup.productCode && (
                                    <span className="mr-1 font-mono text-[10px] text-teal-800">
                                      [{prodGroup.productCode}]
                                    </span>
                                  )}
                                  {prodGroup.productName}
                                </div>
                                <div className="mt-0.5 text-[10px] font-bold text-teal-700">
                                  {locale === "vi" ? "Tổng SL" : "Total"}:{" "}
                                  {prodGroup.totalQty} {b.pcsUnit}
                                </div>
                              </div>
                            </div>
                            <div className="shrink-0 text-right tabular-nums">
                              <div className="text-xs font-extrabold text-slate-900">
                                {formatVnd(prodGroup.totalAmount)}
                              </div>
                              {formatUsd(prodGroup.totalAmount) && (
                                <div className="text-[9.5px] font-semibold text-slate-500">
                                  {formatUsd(prodGroup.totalAmount)}
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="mt-1.5 space-y-1 rounded-lg bg-slate-50 p-1.5">
                            {prodGroup.items.map((item) => (
                              <div
                                key={item.id}
                                className="flex items-center justify-between gap-2 text-[10.5px]"
                              >
                                <div className="min-w-0 flex-1 truncate text-slate-700">
                                  <span className="mr-1 font-mono text-[9.5px] font-bold text-slate-500">
                                    {item.sku}
                                  </span>
                                  <span className="font-semibold">
                                    {item.variantName}
                                  </span>
                                </div>
                                <div className="shrink-0 tabular-nums text-slate-700">
                                  <strong className="font-extrabold text-teal-800">
                                    ×{item.quantity}
                                  </strong>{" "}
                                  · {formatVnd(item.unitPrice)} ={" "}
                                  <strong className="text-slate-900">
                                    {formatVnd(item.lineTotal)}
                                  </strong>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Desktop & Print High-Density A4 Product Table (>= md & print) — Grouped by Category -> Product -> Variant */}
            <div className="mt-3 hidden overflow-hidden rounded-lg border border-slate-300 md:block print:block print:rounded-lg">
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
                    <th className="w-40 px-2.5 py-1.5 text-left">
                      {b.colVariant}
                    </th>
                    <th className="w-16 px-2 py-1.5 text-center">{b.colQty}</th>
                    <th className="w-28 px-2.5 py-1.5 text-right">
                      {b.colUnitPrice}
                    </th>
                    <th className="w-32 px-2.5 py-1.5 text-right">
                      {b.colLineTotal}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80">
                  {(() => {
                    let prodIdx = 0;
                    const colSpanFull = showImages ? 7 : 6;
                    return groupedCategories.map((catGroup) => (
                      <React.Fragment key={catGroup.categoryKey}>
                        <tr className="bg-slate-100/90">
                          <td
                            colSpan={colSpanFull}
                            className="px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide text-slate-700"
                          >
                            <div className="flex items-center justify-between">
                              <span>{catGroup.categoryName}</span>
                              <span className="tabular-nums text-teal-800">
                                {catGroup.productCount}{" "}
                                {locale === "vi" ? "mẫu" : "styles"} ·{" "}
                                {catGroup.totalQty} {b.pcsUnit}
                              </span>
                            </div>
                          </td>
                        </tr>
                        {catGroup.products.map((prodGroup) => {
                          prodIdx += 1;
                          const currentNo = prodIdx;
                          return (
                            <React.Fragment key={prodGroup.groupKey}>
                              <tr className="bg-teal-50/40">
                                <td className="px-2 py-1.5 text-center font-extrabold text-teal-800">
                                  {currentNo}
                                </td>
                                {showImages && (
                                  <td className="px-1.5 py-1 text-center">
                                    {prodGroup.productImageUrl ? (
                                      <img
                                        src={prodGroup.productImageUrl}
                                        alt={prodGroup.productName}
                                        className="mx-auto h-7 w-7 rounded border border-slate-200 bg-white object-cover print:h-6 print:w-6"
                                      />
                                    ) : (
                                      <div className="mx-auto flex h-7 w-7 items-center justify-center rounded border border-slate-200 bg-slate-50 text-[8px] font-bold text-slate-400">
                                        LP
                                      </div>
                                    )}
                                  </td>
                                )}
                                <td colSpan={2} className="px-2.5 py-1.5">
                                  <div className="font-bold text-slate-900">
                                    {prodGroup.productCode && (
                                      <span className="mr-1.5 font-mono text-[10.5px] font-extrabold text-teal-800">
                                        [{prodGroup.productCode}]
                                      </span>
                                    )}
                                    {prodGroup.productName}
                                  </div>
                                </td>
                                <td className="px-2 py-1.5 text-center font-extrabold tabular-nums text-teal-800">
                                  {prodGroup.totalQty}
                                </td>
                                <td className="px-2.5 py-1.5 text-right text-[10px] font-semibold text-slate-500">
                                  {prodGroup.items.length}{" "}
                                  {locale === "vi" ? "phân loại" : "var"}
                                </td>
                                <td className="px-2.5 py-1.5 text-right font-extrabold tabular-nums text-teal-900">
                                  {formatVnd(prodGroup.totalAmount)}
                                </td>
                              </tr>
                              {prodGroup.items.map((item) => (
                                <tr key={item.id} className="bg-white">
                                  <td className="px-2 py-1 text-center text-[10px] text-slate-300">
                                    ↳
                                  </td>
                                  {showImages && <td className="px-1.5 py-1" />}
                                  <td className="px-2.5 py-1 pl-4 font-mono text-[10px] font-semibold text-slate-500">
                                    {item.sku}
                                  </td>
                                  <td className="px-2.5 py-1 font-semibold text-slate-800">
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
                            </React.Fragment>
                          );
                        })}
                      </React.Fragment>
                    ));
                  })()}
                </tbody>
              </table>
            </div>

            {/* Compact Summary & Notes */}
            <div className="bill-keep-together mt-3 grid grid-cols-1 items-start gap-3 sm:grid-cols-12 print:grid-cols-12">
              <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-[10.5px] leading-snug text-slate-600 sm:col-span-6 print:col-span-6">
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

              <div className="rounded-lg border border-slate-300 bg-white px-3 py-2 sm:col-span-6 print:col-span-6">
                <div className="space-y-1 text-[11px] text-slate-600">
                  <div className="flex justify-between gap-2">
                    <span>{b.totalQtyLabel}</span>
                    <strong className="tabular-nums text-slate-900">
                      {totalUnits} {b.pcsUnit}
                    </strong>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span>{b.subtotalLabel}</span>
                    <strong className="text-right tabular-nums text-slate-900">
                      {formatPrice(order.subtotal)}
                    </strong>
                  </div>
                  {order.discountAmount > 0 && (
                    <div className="flex justify-between gap-2 text-emerald-700">
                      <span>
                        {b.discountLabel}
                        {order.voucherCode ? ` (${order.voucherCode})` : ""}
                      </span>
                      <strong className="text-right tabular-nums">
                        -{formatPrice(order.discountAmount)}
                      </strong>
                    </div>
                  )}
                  <div className="flex justify-between gap-2">
                    <span>{b.shippingFeeLabel}</span>
                    <strong className="text-right tabular-nums text-slate-900">
                      {order.shippingFee > 0
                        ? formatPrice(order.shippingFee)
                        : isWhatsAppBill
                          ? b.shippingQuotedWa
                          : b.shippingQuotedZalo}
                    </strong>
                  </div>
                  {paidAmount > 0 && (
                    <div className="flex justify-between gap-2 text-emerald-700">
                      <span>{b.depositPaidLabel}</span>
                      <strong className="text-right tabular-nums">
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
                  <div className="mt-1 flex justify-between gap-2 border-t border-slate-100 pt-1 text-[11px] font-bold text-amber-800">
                    <span>{b.remainingCodLabel}</span>
                    <span className="text-right tabular-nums">
                      {formatPrice(remainingAmount)}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Compact Footer */}
            <div className="bill-keep-together mt-3.5 flex flex-col gap-3 border-t border-slate-200 pt-2.5 text-[10.5px] text-slate-500 sm:flex-row sm:items-end sm:justify-between print:flex-row print:items-end print:justify-between">
              <div>
                <div className="font-bold text-slate-900">
                  {b.thankYouLine}
                </div>
                <div>{b.autoGeneratedLine}</div>
              </div>
              <div className="min-w-[170px] self-end text-center sm:self-auto">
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
