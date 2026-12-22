"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  Search,
  ExternalLink,
  CreditCard,
  ArrowRight,
  FileText,
  Printer,
  Download,
  Truck,
  Copy,
  Check,
  AlertTriangle,
  X,
  Plus,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import {
  DeleteOrderOtpModal,
  type DeleteOrderTarget,
} from "@/components/admin/DeleteOrderOtpModal";
import { formatDateTimeVN, formatVnd } from "@/lib/text";
import {
  NEXT_ORDER_ACTION,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
  type OrderStatus,
  type PaymentStatus,
} from "@/lib/order-workflow";
import {
  buildOrderContactMessage,
  buildOrderContactUrl,
  formatCountryBadge,
} from "@/lib/contact-channel";
import { getAdminTagStyle } from "@/lib/admin-scope";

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
  isUnlinkedPhone?: boolean;
  assignedPhone?: string;
  countryCode?: string;
  contactChannel?: string;
  orderLocale?: string;
  ownerAdminId?: string;
  ownerAdminTag?: string;
  ownerAdminColor?: string;
  canMutate?: boolean;
  itemCount: number;
}

interface PendingConfirmState {
  orderId: string;
  orderCode: string;
  shopName: string;
  title: string;
  description: string;
  warning?: string;
  confirmLabel: string;
  confirmClass: string;
  payload: {
    status?: string;
    paymentStatus?: string;
  };
}

export function AdminOrdersClient({
  initialOrders,
  initialStatus = "",
  initialPayment = "",
  currentScopeAdminId = "",
  canDeleteOrders = false,
}: {
  initialOrders: AdminOrderListRow[];
  initialStatus?: string;
  initialPayment?: string;
  currentScopeAdminId?: string;
  canDeleteOrders?: boolean;
}) {
  const [orders, setOrders] = useState(initialOrders);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [paymentFilter, setPaymentFilter] = useState(initialPayment);
  const [shippingFilter, setShippingFilter] = useState("");
  const [invoiceFilter, setInvoiceFilter] = useState("");
  const [countryFilter, setCountryFilter] = useState("");
  const [adminBranchFilter, setAdminBranchFilter] = useState("");
  const [showMobileFilters, setShowMobileFilters] = useState(false);

  const activeFilterCount = [
    statusFilter,
    paymentFilter,
    shippingFilter,
    invoiceFilter,
    countryFilter,
    adminBranchFilter,
  ].filter(Boolean).length;
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmState | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [selectedOrderIds, setSelectedOrderIds] = useState<Set<string>>(() => new Set());
  const [bulkStatus, setBulkStatus] = useState<"CONFIRMED" | "PACKING" | "SHIPPED" | "COMPLETED">("CONFIRMED");
  const [bulkUpdating, setBulkUpdating] = useState(false);
  const [bulkFeedback, setBulkFeedback] = useState("");
  const [deleteTargets, setDeleteTargets] = useState<DeleteOrderTarget[]>([]);

  const toggleSelectOrder = (id: string) => {
    setSelectedOrderIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkOrderUpdate = async () => {
    if (selectedOrderIds.size === 0) return;
    setBulkUpdating(true);
    setBulkFeedback("");
    try {
      const ids = Array.from(selectedOrderIds);
      const res = await fetch("/api/admin/orders/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderIds: ids, status: bulkStatus }),
      });
      const json = await res.json();
      if (!res.ok) {
        setBulkFeedback(json.error || "Cập nhật hàng loạt thất bại");
        return;
      }
      setOrders((prev) =>
        prev.map((o) =>
          selectedOrderIds.has(o.id) && o.status !== "CANCELLED"
            ? { ...o, status: bulkStatus }
            : o
        )
      );
      setSelectedOrderIds(new Set());
      setBulkFeedback(`Đã chuyển ${json.updatedCount} đơn sang trạng thái mới!`);
    } finally {
      setBulkUpdating(false);
    }
  };

  const triageCounts = useMemo(() => {
    let pending = 0;
    let awaitingPay = 0;
    let packing = 0;
    let busCargo = 0;
    let invoiceReq = 0;
    let intlCount = 0;
    const countrySet = new Set<string>();
    for (const o of orders) {
      const cc = (o.countryCode || "VN").toUpperCase();
      countrySet.add(cc);
      if (cc !== "VN" || o.contactChannel === "WHATSAPP") intlCount++;
      if (o.status === "PENDING") pending++;
      if (o.paymentStatus === "AWAITING_CONFIRMATION") awaitingPay++;
      if (o.status === "PACKING") packing++;
      if (o.shippingMethod === "BUS_CARGO" && o.status !== "CANCELLED") busCargo++;
      if (o.invoiceStatus === "REQUESTED") invoiceReq++;
    }
    return {
      pending,
      awaitingPay,
      packing,
      busCargo,
      invoiceReq,
      intlCount,
      countries: Array.from(countrySet).sort(),
    };
  }, [orders]);

  const applyTriagePreset = (preset: string) => {
    setStatusFilter("");
    setPaymentFilter("");
    setShippingFilter("");
    setInvoiceFilter("");
    setCountryFilter("");
    if (preset === "INTL") setCountryFilter("INTL");
    if (preset === "PENDING") setStatusFilter("PENDING");
    if (preset === "AWAITING_CONFIRMATION") setPaymentFilter("AWAITING_CONFIRMATION");
    if (preset === "PACKING") setStatusFilter("PACKING");
    if (preset === "BUS_CARGO") setShippingFilter("BUS_CARGO");
    if (preset === "INVOICE_REQUESTED") setInvoiceFilter("REQUESTED");
  };

  const handleCopyZaloOrder = (o: AdminOrderListRow) => {
    const isWhatsApp = o.contactChannel === "WHATSAPP" || (o.orderLocale && o.orderLocale !== "vi");
    const text = isWhatsApp
      ? buildOrderContactMessage({
          orderCode: o.orderCode,
          orderLocale: o.orderLocale || "en",
          totalFormatted: formatVnd(o.totalAmount),
          shopName: o.shopName,
          isAdminSending: true,
        })
      : [
          `LYEPET WHOLESALE XÁC NHẬN ĐƠN HÀNG ${o.orderCode}`,
          `Đại lý: ${o.shopName} (${o.shippingPhone})`,
          `Số lượng: ${o.itemCount} SKU · Tổng tiền: ${formatVnd(o.totalAmount)}`,
          `Vận chuyển: ${o.shippingMethod === "BUS_CARGO" ? "Gửi chành xe" : "Giao tận nơi"}`,
          o.trackingNote ? `Ghi chú VC: ${o.trackingNote}` : "",
          `Shop kiểm tra giúp em thông tin trên để kho chốt đơn & đóng gói ạ!`,
        ]
          .filter(Boolean)
          .join("\n");
    navigator.clipboard.writeText(text);
    setCopiedOrderId(o.id);
    setTimeout(() => setCopiedOrderId(null), 1800);
  };

  const branchSummary = useMemo(() => {
    const map = new Map<
      string,
      { key: string; tag: string; color: string; count: number; revenue: number; isMine: boolean }
    >();
    for (const o of orders) {
      const key = o.ownerAdminId || "__ORGANIC__";
      const existing = map.get(key);
      const rev = o.status !== "CANCELLED" ? o.totalAmount : 0;
      if (existing) {
        existing.count += 1;
        existing.revenue += rev;
      } else {
        map.set(key, {
          key,
          tag: o.ownerAdminTag || "Kho Tổng / Tự nhiên",
          color: o.ownerAdminTag ? o.ownerAdminColor || "teal" : "slate",
          count: 1,
          revenue: rev,
          isMine: Boolean(currentScopeAdminId && o.ownerAdminId === currentScopeAdminId),
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [orders, currentScopeAdminId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter && o.status !== statusFilter) return false;
      if (paymentFilter && o.paymentStatus !== paymentFilter) return false;
      if (shippingFilter && o.shippingMethod !== shippingFilter) return false;
      if (invoiceFilter && o.invoiceStatus !== invoiceFilter) return false;
      if (adminBranchFilter) {
        if (adminBranchFilter === "MINE") {
          if (!currentScopeAdminId || o.ownerAdminId !== currentScopeAdminId) return false;
        } else if (adminBranchFilter === "__ORGANIC__") {
          if (o.ownerAdminId) return false;
        } else if (o.ownerAdminId !== adminBranchFilter) {
          return false;
        }
      }
      if (countryFilter) {
        const cc = (o.countryCode || "VN").toUpperCase();
        if (countryFilter === "INTL") {
          if (cc === "VN" && o.contactChannel !== "WHATSAPP") return false;
        } else if (cc !== countryFilter) {
          return false;
        }
      }
      if (q) {
        const hit =
          o.orderCode.toLowerCase().includes(q) ||
          o.shopName.toLowerCase().includes(q) ||
          o.shippingName.toLowerCase().includes(q) ||
          o.shippingPhone.toLowerCase().includes(q) ||
          (o.ownerAdminTag || "").toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [orders, search, statusFilter, paymentFilter, shippingFilter, invoiceFilter, countryFilter, adminBranchFilter, currentScopeAdminId]);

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
    <div className="space-y-2.5 sm:space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="truncate text-base font-bold text-slate-900 sm:text-xl">
            Đơn hàng B2B ({filtered.length}/{orders.length})
          </h1>
          <p className="hidden text-xs text-slate-500 sm:block">
            Liên hệ Zalo xác nhận cọc, hình thức vận chuyển, tổng tiền &amp; in phiếu soạn/giao hàng
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Link
            href="/admin/orders/new"
            className="inline-flex items-center gap-1 rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-teal-800 sm:px-3.5 sm:py-2"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tạo đơn</span>
          </Link>
          <a
            href="/api/admin/reports/export?days=90"
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:border-teal-600 hover:text-teal-700 sm:px-3.5 sm:py-2"
          >
            <Download className="h-3.5 w-3.5 text-teal-700" />
            <span>CSV</span>
          </a>
        </div>
      </div>

      {/* 1-Click Triage Pill Tabs — single horizontal strip on mobile */}
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible">
        {[
          {
            key: "ALL",
            label: `Tất cả (${orders.length})`,
            active: !statusFilter && !paymentFilter && !shippingFilter && !invoiceFilter && !countryFilter,
            badgeClass: "bg-slate-900 text-white",
          },
          {
            key: "PENDING",
            label: `Chờ chốt (${triageCounts.pending})`,
            active: statusFilter === "PENDING",
            badgeClass: "bg-amber-600 text-white",
          },
          {
            key: "AWAITING_CONFIRMATION",
            label: `Báo đã CK (${triageCounts.awaitingPay})`,
            active: paymentFilter === "AWAITING_CONFIRMATION",
            badgeClass: "bg-blue-600 text-white",
          },
          {
            key: "PACKING",
            label: `Đóng gói (${triageCounts.packing})`,
            active: statusFilter === "PACKING",
            badgeClass: "bg-teal-700 text-white",
          },
          {
            key: "BUS_CARGO",
            label: `Chành xe (${triageCounts.busCargo})`,
            active: shippingFilter === "BUS_CARGO",
            badgeClass: "bg-indigo-600 text-white",
          },
          {
            key: "INVOICE_REQUESTED",
            label: `HĐĐT (${triageCounts.invoiceReq})`,
            active: invoiceFilter === "REQUESTED",
            badgeClass: "bg-rose-600 text-white",
          },
          {
            key: "INTL",
            label: `🌍 Quốc tế (${triageCounts.intlCount})`,
            active: countryFilter === "INTL",
            badgeClass: "bg-emerald-700 text-white",
          },
        ].map((pill) => (
          <button
            key={pill.key}
            type="button"
            onClick={() => applyTriagePreset(pill.key)}
            className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors sm:px-3 sm:py-1.5 sm:text-xs ${
              pill.active
                ? pill.badgeClass
                : "border border-slate-200 bg-white text-slate-700 hover:border-teal-600 hover:text-teal-700"
            }`}
          >
            {pill.label}
          </button>
        ))}
      </div>

      {/* Compact Multi-Filter Bar (collapsible on mobile) */}
      <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-2.5 sm:p-3.5">
        <div className="flex items-center gap-2 lg:hidden">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm mã đơn, SĐT, đại lý..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs focus:border-teal-600 focus:bg-white focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setShowMobileFilters((v) => !v)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
              showMobileFilters || activeFilterCount > 0
                ? "border-teal-600 bg-teal-50 text-teal-800"
                : "border-slate-200 bg-slate-50 text-slate-700"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Lọc</span>
            {activeFilterCount > 0 && (
              <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-teal-700 px-1 text-[10px] text-white">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        <div
          className={`${
            showMobileFilters ? "grid" : "hidden"
          } grid-cols-2 gap-2 lg:grid lg:grid-cols-8 lg:gap-2.5`}
        >
          <div className="relative hidden lg:col-span-2 lg:block">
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
            className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 sm:px-3 sm:py-2 sm:text-xs"
          >
            <option value="">Trạng thái đơn</option>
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
            className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 sm:px-3 sm:py-2 sm:text-xs"
          >
            <option value="">Thanh toán</option>
            <option value="UNPAID">Chưa cọc / Chưa TT</option>
            <option value="AWAITING_CONFIRMATION">Khách báo đã CK</option>
            <option value="DEPOSIT_PAID">Đã nhận cọc</option>
            <option value="PAID">Đã TT 100%</option>
          </select>

          <select
            value={shippingFilter}
            onChange={(e) => setShippingFilter(e.target.value)}
            className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 sm:px-3 sm:py-2 sm:text-xs"
          >
            <option value="">Vận chuyển</option>
            <option value="DELIVERY">Giao tận nơi</option>
            <option value="BUS_CARGO">Gửi chành xe</option>
          </select>

          <select
            value={invoiceFilter}
            onChange={(e) => setInvoiceFilter(e.target.value)}
            className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 sm:px-3 sm:py-2 sm:text-xs"
          >
            <option value="">Hóa đơn ĐT</option>
            <option value="REQUESTED">Đang yêu cầu</option>
            <option value="ISSUED">Đã phát hành</option>
            <option value="NONE">Chưa yêu cầu</option>
          </select>

          <select
            aria-label="Lọc theo quốc gia"
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value)}
            className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 sm:px-3 sm:py-2 sm:text-xs"
          >
            <option value="">Quốc gia</option>
            <option value="VN">🇻🇳 Việt Nam</option>
            <option value="INTL">🌍 Quốc tế</option>
            {triageCounts.countries
              .filter((c) => c !== "VN")
              .map((c) => (
                <option key={c} value={c}>
                  {formatCountryBadge(c)}
                </option>
              ))}
          </select>

          <select
            aria-label="Lọc theo nhánh Admin"
            value={adminBranchFilter}
            onChange={(e) => setAdminBranchFilter(e.target.value)}
            className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 sm:px-3 sm:py-2 sm:text-xs"
          >
            <option value="">Nhánh Admin</option>
            {currentScopeAdminId && (
              <option value="MINE">★ Nhánh của tôi</option>
            )}
            {branchSummary.map((b) => (
              <option key={b.key} value={b.key}>
                {b.tag} ({b.count})
              </option>
            ))}
          </select>

          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setStatusFilter("");
                setPaymentFilter("");
                setShippingFilter("");
                setInvoiceFilter("");
                setCountryFilter("");
                setAdminBranchFilter("");
              }}
              className="col-span-2 rounded-xl border border-rose-200 bg-rose-50 py-1.5 text-[11px] font-bold text-rose-700 lg:hidden"
            >
              Xóa toàn bộ bộ lọc ({activeFilterCount})
            </button>
          )}
        </div>
      </div>

      {/* Multi-Admin Transparency Summary Strip — single horizontal scroll row on mobile */}
      {branchSummary.length > 0 && (
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-slate-200 bg-white px-3 py-2 shadow-xs sm:flex-wrap sm:overflow-visible">
          <span className="shrink-0 text-[10px] font-bold uppercase tracking-wide text-slate-500 sm:text-[11px]">
            Admin:
          </span>
          <button
            type="button"
            onClick={() => setAdminBranchFilter("")}
            className={`shrink-0 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition sm:py-1 ${
              !adminBranchFilter
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
            }`}
          >
            Tất cả ({orders.length})
          </button>
          {branchSummary.map((b) => {
            const style = getAdminTagStyle(b.color);
            const active = adminBranchFilter === b.key;
            return (
              <button
                key={b.key}
                type="button"
                onClick={() =>
                  setAdminBranchFilter(active ? "" : b.key)
                }
                className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition sm:py-1 ${
                  active
                    ? "ring-2 ring-teal-500 ring-offset-1 " + style.badgeClass
                    : style.badgeClass + " opacity-90 hover:opacity-100"
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${style.dotClass}`} />
                <span>{b.tag}</span>
                <span className="opacity-75">
                  ({b.count} · {formatVnd(b.revenue)})
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Bulk Order Action Bar */}
      {(selectedOrderIds.size > 0 || bulkFeedback) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs">
          <div className="font-bold text-teal-900">
            {selectedOrderIds.size > 0
              ? `Đang chọn ${selectedOrderIds.size} đơn hàng`
              : bulkFeedback}
          </div>
          {selectedOrderIds.size > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={bulkStatus}
                onChange={(e) =>
                  setBulkStatus(e.target.value as typeof bulkStatus)
                }
                className="rounded-lg border border-teal-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-800"
              >
                <option value="CONFIRMED">Chuyển: Đã xác nhận</option>
                <option value="PACKING">Chuyển: Đang đóng gói</option>
                <option value="SHIPPED">Chuyển: Đang giao hàng</option>
                <option value="COMPLETED">Chuyển: Hoàn thành</option>
              </select>
              <button
                type="button"
                disabled={bulkUpdating}
                onClick={handleBulkOrderUpdate}
                className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                {bulkUpdating ? "Đang xử lý..." : "Áp dụng hàng loạt"}
              </button>
              {canDeleteOrders && (
                <button
                  type="button"
                  onClick={() => {
                    const targets = orders
                      .filter((o) => selectedOrderIds.has(o.id) && o.canMutate !== false)
                      .map((o) => ({
                        id: o.id,
                        orderCode: o.orderCode,
                        shopName: o.shopName,
                        totalAmount: o.totalAmount,
                      }));
                    if (targets.length > 0) setDeleteTargets(targets);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Xóa đã chọn ({selectedOrderIds.size})
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedOrderIds(new Set())}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600"
              >
                Bỏ chọn
              </button>
            </div>
          )}
        </div>
      )}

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
                      {(o.status !== "CANCELLED" || canDeleteOrders) &&
                        o.canMutate !== false && (
                        <input
                          type="checkbox"
                          aria-label={`Chọn đơn ${o.orderCode}`}
                          checked={selectedOrderIds.has(o.id)}
                          onChange={() => toggleSelectOrder(o.id)}
                          className="h-4 w-4 rounded accent-teal-700"
                        />
                      )}
                      <Link
                        href={`/admin/orders/${o.id}`}
                        className="inline-flex items-center gap-1 font-mono text-sm font-bold text-teal-800 hover:underline"
                      >
                        {o.orderCode}
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                      {(() => {
                        const tagStyle = getAdminTagStyle(
                          o.ownerAdminTag ? o.ownerAdminColor : "slate"
                        );
                        return (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${tagStyle.badgeClass}`}
                            title="Tag cố định của Admin quản lý đại lý này"
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${tagStyle.dotClass}`}
                            />
                            {o.ownerAdminTag || "Kho Tổng"}
                          </span>
                        );
                      })()}
                      {o.canMutate === false && (
                        <span className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
                          Chỉ xem
                        </span>
                      )}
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
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                          o.contactChannel === "WHATSAPP" || (o.countryCode && o.countryCode !== "VN")
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                            : "border-sky-200 bg-sky-50 text-sky-800"
                        }`}
                      >
                        {formatCountryBadge(o.countryCode)} ·{" "}
                        {o.contactChannel === "WHATSAPP" ? "WhatsApp" : "Zalo"}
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
                  {o.canMutate !== false ? (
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
                  ) : (
                    <div className="text-xs text-slate-500">
                      {o.trackingNote ? `Vận đơn: ${o.trackingNote}` : "Đơn thuộc nhánh khác — chế độ xem đối soát minh bạch"}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleCopyZaloOrder(o)}
                      className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-xs font-bold text-teal-800 hover:bg-teal-100"
                    >
                      {copiedOrderId === o.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          Đã copy
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          {o.contactChannel === "WHATSAPP"
                            ? "Copy WhatsApp"
                            : "Copy Zalo"}
                        </>
                      )}
                    </button>
                    <a
                      href={buildOrderContactUrl({
                        channel:
                          o.contactChannel === "WHATSAPP" ? "WHATSAPP" : "ZALO",
                        phone: o.zaloPhone || o.shippingPhone,
                        orderCode: o.orderCode,
                        orderLocale: o.orderLocale || "vi",
                        totalFormatted: formatVnd(o.totalAmount),
                        shopName: o.shopName,
                        isAdminSending: true,
                      })}
                      target="_blank"
                      rel="noreferrer"
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold ${
                        o.contactChannel === "WHATSAPP"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                          : "border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100"
                      }`}
                    >
                      {o.contactChannel === "WHATSAPP"
                        ? "WhatsApp khách"
                        : "Zalo khách"}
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
                      {o.canMutate === false ? "Xem chi tiết" : "Chi tiết / Sửa"}
                    </Link>
                    {canDeleteOrders && o.canMutate !== false && (
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteTargets([
                            {
                              id: o.id,
                              orderCode: o.orderCode,
                              shopName: o.shopName,
                              totalAmount: o.totalAmount,
                            },
                          ])
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                        title="Xóa vĩnh viễn đơn này (cần OTP Telegram)"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Xóa
                      </button>
                    )}
                    {o.canMutate !== false &&
                      o.status !== "CANCELLED" &&
                      o.paymentStatus !== "PAID" &&
                      o.paymentStatus !== "DEPOSIT_PAID" && (
                        <button
                          type="button"
                          onClick={() =>
                            setPendingConfirm({
                              orderId: o.id,
                              orderCode: o.orderCode,
                              shopName: o.shopName,
                              title:
                                o.paymentMethod === "BANK_TRANSFER"
                                  ? "Xác nhận đã nhận thanh toán 100%?"
                                  : "Xác nhận đã nhận tiền cọc?",
                              description:
                                o.paymentMethod === "BANK_TRANSFER"
                                  ? `Xác nhận đại lý ${o.shopName} đã chuyển đủ ${formatVnd(o.totalAmount)} cho đơn ${o.orderCode}.`
                                  : `Xác nhận đại lý ${o.shopName} đã thanh toán cọc ${formatVnd(o.depositAmount)} cho đơn ${o.orderCode}.`,
                              warning:
                                "Lưu ý quan trọng: Sau khi Admin xác nhận cọc/thanh toán, đại lý này sẽ được tự động miễn yêu cầu đặt cọc cho tất cả các đơn hàng sau.",
                              confirmLabel:
                                o.paymentMethod === "BANK_TRANSFER"
                                  ? "Chắc chắn, đã nhận đủ tiền"
                                  : "Chắc chắn, đã nhận cọc",
                              confirmClass:
                                "bg-emerald-700 hover:bg-emerald-800 text-white",
                              payload: { paymentStatus: confirmPayTarget },
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                        >
                          <CreditCard className="h-3.5 w-3.5" />
                          {o.paymentMethod === "BANK_TRANSFER"
                            ? "Xác nhận đã TT"
                            : "Xác nhận cọc"}
                        </button>
                      )}
                    {o.canMutate !== false && nextAction && (
                      <button
                        type="button"
                        onClick={() =>
                          setPendingConfirm({
                            orderId: o.id,
                            orderCode: o.orderCode,
                            shopName: o.shopName,
                            title: `Chuyển trạng thái đơn ${o.orderCode}?`,
                            description: `Bạn muốn chuyển đơn hàng của ${o.shopName} sang bước "${nextAction.buttonLabel}"? Khách hàng sẽ thấy trạng thái mới ngay trên hệ thống.`,
                            confirmLabel: `Xác nhận: ${nextAction.buttonLabel}`,
                            confirmClass:
                              "bg-teal-700 hover:bg-teal-800 text-white",
                            payload: { status: nextAction.nextStatus },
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

      {/* Confirmation Popup for Payment & Status Changes */}
      <AnimatePresence>
        {pendingConfirm && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
            onClick={() => {
              if (!confirmLoading) setPendingConfirm(null);
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 8 }}
              transition={{ type: "spring", stiffness: 420, damping: 30 }}
              className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {pendingConfirm.title}
                  </h3>
                  <p className="font-mono text-[11px] font-semibold text-teal-700">
                    {pendingConfirm.orderCode} · {pendingConfirm.shopName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={confirmLoading}
                onClick={() => setPendingConfirm(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Đóng"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-slate-700">
              {pendingConfirm.description}
            </p>

            {pendingConfirm.warning && (
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] leading-relaxed font-medium text-amber-900">
                {pendingConfirm.warning}
              </div>
            )}

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={confirmLoading}
                onClick={() => setPendingConfirm(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                disabled={confirmLoading}
                onClick={async () => {
                  setConfirmLoading(true);
                  try {
                    await handleUpdateOrder(
                      pendingConfirm.orderId,
                      pendingConfirm.payload
                    );
                    setPendingConfirm(null);
                  } finally {
                    setConfirmLoading(false);
                  }
                }}
                className={`rounded-xl px-4 py-2.5 text-xs font-bold shadow-xs disabled:opacity-60 ${pendingConfirm.confirmClass}`}
              >
                {confirmLoading ? "Đang xử lý..." : pendingConfirm.confirmLabel}
              </button>
            </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <DeleteOrderOtpModal
        open={deleteTargets.length > 0}
        targets={deleteTargets}
        onClose={() => setDeleteTargets([])}
        onDeleted={(deletedIds, message) => {
          const delSet = new Set(deletedIds);
          setOrders((prev) => prev.filter((o) => !delSet.has(o.id)));
          setSelectedOrderIds((prev) => {
            const next = new Set(prev);
            deletedIds.forEach((id) => next.delete(id));
            return next;
          });
          setBulkFeedback(message);
          setTimeout(() => setBulkFeedback(""), 5000);
        }}
      />
    </div>
  );
}
