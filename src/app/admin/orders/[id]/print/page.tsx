"use client";

import React, { use, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Printer, Package, Truck } from "lucide-react";
import { formatDateTimeVN, formatVnd } from "@/lib/text";
import { groupOrderItems } from "@/lib/order-grouping";

interface PrintOrder {
  id: string;
  orderCode: string;
  shippingMethod: string;
  shippingName: string;
  shippingPhone: string;
  zaloPhone: string;
  shippingAddress: string;
  trackingNote: string;
  note: string;
  subtotal: number;
  discountAmount: number;
  shippingFee: number;
  depositAmount: number;
  codAmount: number;
  totalAmount: number;
  createdAt: string;
  user?: { shopName: string };
  items: Array<{
    id: string;
    sku: string;
    productId?: string | null;
    productCode?: string;
    productName: string;
    productImageUrl?: string;
    categoryId?: string | null;
    categoryName?: string;
    categorySortOrder?: number;
    variantSortOrder?: number;
    variantName: string;
    imageUrl?: string;
    packUnit: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    note: string;
  }>;
}

export default function AdminOrderPrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [order, setOrder] = useState<PrintOrder | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [mode, setMode] = useState<"PICKING" | "SHIPPING">("PICKING");

  useEffect(() => {
    setLoadErr("");
    fetch(`/api/orders/${id}?raw=1`, { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok || !d?.order) {
          setLoadErr(d?.error || "Không tìm thấy đơn hàng hoặc không thể tải phiếu in.");
          return;
        }
        setOrder(d.order);
      })
      .catch(() => {
        setLoadErr("Lỗi kết nối máy chủ khi tải phiếu in.");
      });
  }, [id]);

  if (loadErr) {
    return (
      <div className="mx-auto max-w-md space-y-3 rounded-2xl border border-rose-200 bg-white p-8 text-center">
        <div className="text-sm font-bold text-rose-700">{loadErr}</div>
        <Link
          href="/admin/orders"
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Quay lại danh sách đơn
        </Link>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        Đang tải phiếu in...
      </div>
    );
  }

  const totalQty = order.items.reduce((s, i) => s + i.quantity, 0);

  return (
    <div className="mx-auto max-w-3xl space-y-4 print:max-w-none print:space-y-0">
      <style jsx global>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 10mm;
          }
          body {
            background: #ffffff !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          aside,
          header,
          nav {
            display: none !important;
          }
          tr {
            break-inside: avoid;
            page-break-inside: avoid;
          }
        }
      `}</style>
      {/* Controls (hidden when printing) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3.5 print:hidden">
        <div className="flex items-center gap-2">
          <Link
            href={`/admin/orders/${order.id}`}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Quay lại đơn
          </Link>
          <div className="flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setMode("PICKING")}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 font-bold ${
                mode === "PICKING"
                  ? "bg-teal-700 text-white"
                  : "text-slate-600"
              }`}
            >
              <Package className="h-3.5 w-3.5" />
              Phiếu soạn kho (Không giá)
            </button>
            <button
              type="button"
              onClick={() => setMode("SHIPPING")}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 font-bold ${
                mode === "SHIPPING"
                  ? "bg-teal-700 text-white"
                  : "text-slate-600"
              }`}
            >
              <Truck className="h-3.5 w-3.5" />
              Phiếu giao hàng / Chành xe
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
        >
          <Printer className="h-4 w-4" />
          In phiếu ngay
        </button>
      </div>

      {/* Printable Sheet */}
      <div className="rounded-2xl border border-slate-300 bg-white p-6 text-slate-900 shadow-xs print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4">
          <div>
            <div className="text-lg font-extrabold tracking-tight">
              LYEPET WHOLESALE — KHO SỈ THÚ CƯNG
            </div>
            <div className="text-xs text-slate-600">
              {mode === "PICKING"
                ? "PHIẾU SOẠN HÀNG KHO (PICKING LIST)"
                : "PHIẾU GIAO HÀNG / DÁN KIỆN CHÀNH XE"}
            </div>
          </div>
          <div className="text-right">
            <div className="font-mono text-lg font-extrabold">
              {order.orderCode}
            </div>
            <div className="text-[11px] text-slate-500">
              Ngày lập: {formatDateTimeVN(order.createdAt)}
            </div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-4 rounded-xl border border-slate-200 p-3.5 text-xs">
          <div>
            <div className="text-[10px] font-bold uppercase text-slate-500">
              Người nhận / Đại lý
            </div>
            <div className="mt-0.5 text-sm font-bold">
              {order.user?.shopName || order.shippingName}
            </div>
            <div>
              {order.shippingName} · SĐT nhận:{" "}
              <strong className="font-mono">{order.shippingPhone}</strong>
              {order.zaloPhone && order.zaloPhone !== order.shippingPhone && (
                <span>
                  {" "}· Zalo: <strong className="font-mono">{order.zaloPhone}</strong>
                </span>
              )}
            </div>
            <div className="mt-0.5 text-slate-700">{order.shippingAddress}</div>
          </div>
          <div className="border-l border-slate-200 pl-4">
            <div className="text-[10px] font-bold uppercase text-slate-500">
              Vận chuyển & Thu hộ
            </div>
            <div className="mt-0.5 text-sm font-bold">
              {order.shippingMethod === "BUS_CARGO"
                ? "GỬI CHÀNH XE / NHÀ XE"
                : "GIAO HÀNG TẬN NƠI"}
            </div>
            {order.trackingNote && (
              <div className="mt-0.5 font-semibold text-slate-800">
                Nhà xe / Vận đơn: {order.trackingNote}
              </div>
            )}
            {mode === "SHIPPING" && (
              <div className="mt-1.5 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-extrabold">
                THU HỘ (COD): {formatVnd(order.codAmount)}
              </div>
            )}
          </div>
        </div>

        {order.note && (
          <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
            <strong>Ghi chú đơn:</strong> {order.note}
          </div>
        )}

        <table className="mt-4 w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-y-2 border-slate-900 bg-slate-50 text-[11px] font-bold uppercase">
              <th className="py-2 pl-2">STT</th>
              <th className="py-2">Ảnh</th>
              <th className="py-2">Mã SKU</th>
              <th className="py-2">Tên sản phẩm & Phân loại</th>
              <th className="py-2 text-right">SL</th>
              {mode === "PICKING" ? (
                <th className="py-2 pr-2 text-center">Đã soạn</th>
              ) : (
                <>
                  <th className="py-2 text-right">Đơn giá</th>
                  <th className="py-2 pr-2 text-right">Thành tiền</th>
                </>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {(() => {
              const grouped = groupOrderItems(order.items);
              let prodNo = 0;
              const fullCols = mode === "PICKING" ? 6 : 7;
              return grouped.map((catGroup) => (
                <React.Fragment key={catGroup.categoryKey}>
                  <tr className="bg-slate-100">
                    <td
                      colSpan={fullCols}
                      className="px-2 py-1.5 text-[11px] font-extrabold uppercase tracking-wide text-slate-800"
                    >
                      <div className="flex items-center justify-between">
                        <span>{catGroup.categoryName}</span>
                        <span className="tabular-nums">
                          {catGroup.productCount} mẫu · Tổng {catGroup.totalQty} SP
                        </span>
                      </div>
                    </td>
                  </tr>
                  {catGroup.products.map((prodGroup) => {
                    prodNo += 1;
                    const no = prodNo;
                    return (
                      <React.Fragment key={prodGroup.groupKey}>
                        <tr className="bg-slate-50/80">
                          <td className="py-2 pl-2 font-extrabold text-slate-900">
                            {no}
                          </td>
                          <td className="py-1.5 pr-2">
                            {prodGroup.productImageUrl ? (
                              <img
                                src={prodGroup.productImageUrl}
                                alt={prodGroup.productName}
                                className="h-10 w-10 rounded border border-slate-200 object-cover"
                              />
                            ) : (
                              <div className="h-10 w-10 rounded border border-slate-200 bg-slate-50" />
                            )}
                          </td>
                          <td className="py-2 font-mono font-extrabold text-teal-800">
                            {prodGroup.productCode || "—"}
                          </td>
                          <td className="py-2 font-bold text-slate-900">
                            {prodGroup.productName}{" "}
                            <span className="text-[10px] font-normal text-slate-500">
                              ({prodGroup.items.length} phân loại)
                            </span>
                          </td>
                          <td className="py-2 text-right font-extrabold tabular-nums text-teal-800">
                            {prodGroup.totalQty} {prodGroup.items[0]?.packUnit || "Cái"}
                          </td>
                          {mode === "PICKING" ? (
                            <td className="py-2 pr-2 text-center text-[10px] font-semibold text-slate-400">
                              Tổng SP
                            </td>
                          ) : (
                            <>
                              <td className="py-2 text-right text-[10px] text-slate-400">
                                —
                              </td>
                              <td className="py-2 pr-2 text-right font-extrabold tabular-nums text-slate-900">
                                {formatVnd(prodGroup.totalAmount)}
                              </td>
                            </>
                          )}
                        </tr>
                        {prodGroup.items.map((it) => (
                          <tr key={it.id} className="bg-white">
                            <td className="py-1.5 pl-2 text-center text-slate-300">
                              ↳
                            </td>
                            <td className="py-1.5 pr-2" />
                            <td className="py-1.5 font-mono text-[11px] text-slate-600">
                              {it.sku}
                            </td>
                            <td className="py-1.5">
                              <span className="font-semibold text-slate-800">
                                {it.variantName}
                              </span>
                              {it.note && (
                                <span className="ml-1.5 text-[11px] italic text-slate-600">
                                  · Ghi chú: {it.note}
                                </span>
                              )}
                            </td>
                            <td className="py-1.5 text-right font-bold tabular-nums">
                              {it.quantity} {it.packUnit}
                            </td>
                            {mode === "PICKING" ? (
                              <td className="py-1.5 pr-2 text-center">
                                <span className="inline-block h-4 w-4 rounded border border-slate-400" />
                              </td>
                            ) : (
                              <>
                                <td className="py-1.5 text-right tabular-nums">
                                  {formatVnd(it.unitPrice)}
                                </td>
                                <td className="py-1.5 pr-2 text-right font-bold tabular-nums">
                                  {formatVnd(it.lineTotal)}
                                </td>
                              </>
                            )}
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

        <div className="mt-4 flex items-start justify-between border-t-2 border-slate-900 pt-3 text-xs">
          <div>
            Tổng số dòng: <strong>{order.items.length}</strong> · Tổng số lượng:{" "}
            <strong>{totalQty}</strong>
          </div>
          {mode === "SHIPPING" && (
            <div className="w-64 space-y-1 text-right tabular-nums">
              <div className="flex justify-between">
                <span>Tiền hàng:</span>
                <span>{formatVnd(order.subtotal)}</span>
              </div>
              {order.discountAmount > 0 && (
                <div className="flex justify-between">
                  <span>Chiết khấu:</span>
                  <span>-{formatVnd(order.discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Phí vận chuyển:</span>
                <span>{formatVnd(order.shippingFee)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-300 pt-1 text-sm font-extrabold">
                <span>Tổng cộng:</span>
                <span>{formatVnd(order.totalAmount)}</span>
              </div>
              <div className="flex justify-between">
                <span>Đã cọc:</span>
                <span>{formatVnd(order.depositAmount)}</span>
              </div>
              <div className="flex justify-between font-bold">
                <span>Còn thu (COD):</span>
                <span>{formatVnd(order.codAmount)}</span>
              </div>
            </div>
          )}
        </div>

        <div className="mt-8 grid grid-cols-3 gap-4 text-center text-[11px] text-slate-600">
          <div>
            <div className="font-bold text-slate-800">Người soạn hàng</div>
            <div className="mt-10">(Ký, ghi rõ họ tên)</div>
          </div>
          <div>
            <div className="font-bold text-slate-800">Người kiểm / Đóng gói</div>
            <div className="mt-10">(Ký, ghi rõ họ tên)</div>
          </div>
          <div>
            <div className="font-bold text-slate-800">Người nhận / Nhà xe</div>
            <div className="mt-10">(Ký nhận đủ kiện)</div>
          </div>
        </div>
      </div>
    </div>
  );
}
