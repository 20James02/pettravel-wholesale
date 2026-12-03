"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Search,
  ExternalLink,
  CreditCard,
  ArrowRight,
  FileText,
  Printer,
  Download,
  Truck,
} from "lucide-react";
import { formatDateTimeVN, formatVnd } from "@/lib/text";
import {
  NEXT_ORDER_ACTION,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
  type OrderStatus,
  type PaymentStatus,
} from "@/lib/order-workflow";

export interface AdminOrderListRow {
  id: string;
  orderCode: string;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  paymentReference: string;
  shippingMethod: string;
  shippingConfirmedByAdmin: boolean;
  invoiceStatus: string;
  trackingNote: string;
  shippingName: string;
  shippingPhone: string;
  zaloPhone: string;
  totalAmount: number;
  depositAmount: number;
  createdAt: string;
  shopName: string;
  itemCount: number;
}

export function AdminOrdersClient({
  initialOrders,
  initialStatus = "",
  initialPayment = "",
}: {
  initialOrders: AdminOrderListRow[];
  initialStatus?: string;
  initialPayment?: string;
}) {
  const [orders, setOrders] = useState(initialOrders);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [paymentFilter, setPaymentFilter] = useState(initialPayment);
  const [shippingFilter, setShippingFilter] = useState("");
  const [invoiceFilter, setInvoiceFilter] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter && o.status !== statusFilter) return false;
      if (paymentFilter && o.paymentStatus !== paymentFilter) return false;
      if (shippingFilter && o.shippingMethod !== shippingFilter) return false;
      if (invoiceFilter && o.invoiceStatus !== invoiceFilter) return false;
      if (q) {
        const hit =
          o.orderCode.toLowerCase().includes(q) ||
          o.shopName.toLowerCase().includes(q) ||
          o.shippingName.toLowerCase().includes(q) ||
          o.shippingPhone.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [orders, search, statusFilter, paymentFilter, shippingFilter, invoiceFilter]);

  const handleUpdateOrder = async (
    orderId: string,
    payload: {
      status?: string;
      paymentStatus?: string;
      trackingNote?: string;
    }
  ) => {
    const res = await fetch(`/api/admin/orders/${orderId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, ...payload } : o))
      );
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Quản lý Đơn hàng B2B ({filtered.length}/{orders.length})
          </h1>
          <p className="text-xs text-slate-500">
            Liên hệ Zalo xác nhận cọc, hình thức vận chuyển, tổng tiền & in phiếu soạn/giao hàng
          </p>
        </div>
        <a
          href="/api/admin/reports/export?days=90"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-teal-600 hover:text-teal-700"
        >
          <Download className="h-3.5 w-3.5 text-teal-700" />
          Xuất CSV
        </a>
      </div>

      {/* Multi-Filter Bar */}
      <div className="grid grid-cols-1 gap-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm mã đơn, SĐT, tên đại lý..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs focus:border-teal-600 focus:bg-white focus:outline-none"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
        >
          <option value="">Tất cả trạng thái đơn</option>
          <option value="PENDING">Chờ xác nhận</option>
          <option value="CONFIRMED">Đã xác nhận</option>
          <option value="PACKING">Đang đóng gói</option>
          <option value="SHIPPED">Đang giao hàng</option>
          <option value="COMPLETED">Hoàn thành</option>
          <option value="CANCELLED">Đã hủy</option>
        </select>

        <select
          value={paymentFilter}
          onChange={(e) => setPaymentFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
        >
          <option value="">Tất cả thanh toán</option>
          <option value="UNPAID">Chưa cọc / Chưa TT</option>
          <option value="AWAITING_CONFIRMATION">Khách báo đã CK</option>
          <option value="DEPOSIT_PAID">Đã nhận cọc</option>
          <option value="PAID">Đã TT 100%</option>
        </select>

        <select
          value={shippingFilter}
          onChange={(e) => setShippingFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
        >
          <option value="">Tất cả vận chuyển</option>
          <option value="DELIVERY">Giao tận nơi</option>
          <option value="BUS_CARGO">Gửi chành xe</option>
        </select>

        <select
          value={invoiceFilter}
          onChange={(e) => setInvoiceFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
        >
          <option value="">Tất cả HĐĐT</option>
          <option value="REQUESTED">Đang yêu cầu HĐĐT</option>
          <option value="ISSUED">Đã phát hành PDF</option>
          <option value="NONE">Chưa yêu cầu</option>
        </select>
      </div>

      {/* Orders List */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
            Không có đơn hàng nào khớp bộ lọc hiện tại.
          </div>
        ) : (
          filtered.map((o) => {
            const st =
              ORDER_STATUS_META[o.status as OrderStatus] ||
              ORDER_STATUS_META.PENDING;
            const pm =
              PAYMENT_STATUS_META[o.paymentStatus as PaymentStatus] ||
              PAYMENT_STATUS_META.UNPAID;
            const nextAction = NEXT_ORDER_ACTION[o.status as OrderStatus];
            const confirmPayTarget =
              o.paymentMethod === "BANK_TRANSFER" ? "PAID" : "DEPOSIT_PAID";

            return (
              <div
                key={o.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/admin/orders/${o.id}`}
                        className="inline-flex items-center gap-1 font-mono text-sm font-bold text-teal-800 hover:underline"
                      >
                        {o.orderCode}
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${st.badgeClass}`}
                      >
                        {st.label}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${pm.badgeClass}`}
                      >
                        {pm.label}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                        <Truck className="h-3 w-3" />
                        {o.shippingMethod === "BUS_CARGO"
                          ? "Chành xe"
                          : "Giao tận nơi"}
                      </span>
                      {o.invoiceStatus === "REQUESTED" && (
                        <Link
                          href={`/admin/orders/${o.id}`}
                          className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900"
                        >
                          <FileText className="h-3 w-3" />
                          Yêu cầu HĐĐT
                        </Link>
                      )}
                      {o.invoiceStatus === "ISSUED" && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                          <FileText className="h-3 w-3" />
                          Đã xuất PDF
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-slate-600">
                      <strong className="text-slate-900">{o.shopName}</strong> ·{" "}
                      {o.shippingName} ({o.shippingPhone}) · {o.itemCount} SKU ·{" "}
                      {formatDateTimeVN(o.createdAt)}
                    </div>
                    {o.paymentReference && (
                      <div className="mt-1 text-[11px] font-medium text-amber-800">
                        Khách báo mã GD: {o.paymentReference}
                      </div>
                    )}
                  </div>

                  <div className="text-right">
                    <div className="text-sm font-bold tabular-nums text-teal-700">
                      {formatVnd(o.totalAmount)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Cọc {formatVnd(o.depositAmount)}
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-3">
                  <div className="flex min-w-[220px] flex-1 items-center gap-2">
                    <input
                      type="text"
                      value={o.trackingNote}
                      onChange={(e) =>
                        setOrders((prev) =>
                          prev.map((item) =>
                            item.id === o.id
                              ? { ...item, trackingNote: e.target.value }
                              : item
                          )
                        )
                      }
                      placeholder="Nhập mã vận đơn / tên nhà xe..."
                      className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-teal-600 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateOrder(o.id, { trackingNote: o.trackingNote })
                      }
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Lưu
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <a
                      href={`https://zalo.me/${(o.zaloPhone || o.shippingPhone).replace(/\D/g, "")}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-bold text-blue-800 hover:bg-blue-100"
                    >
                      Zalo khách
                    </a>
                    <Link
                      href={`/admin/orders/${o.id}/print`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      In phiếu
                    </Link>
                    <Link
                      href={`/admin/orders/${o.id}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-800 hover:border-teal-600 hover:text-teal-700"
                    >
                      Chi tiết / Sửa
                    </Link>
                    {o.status !== "CANCELLED" &&
                      o.paymentStatus !== "PAID" &&
                      o.paymentStatus !== "DEPOSIT_PAID" && (
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateOrder(o.id, {
                              paymentStatus: confirmPayTarget,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                        >
                          <CreditCard className="h-3.5 w-3.5" />
                          Xác nhận cọc
                        </button>
                      )}
                    {nextAction && (
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateOrder(o.id, {
                            status: nextAction.nextStatus,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-800"
                      >
                        {nextAction.buttonLabel}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
