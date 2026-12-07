"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  RotateCcw,
  ClipboardList,
  Package,
  Calendar,
  FileSpreadsheet,
  Eye,
  X,
  Check,
  MapPin,
  Phone,
  Truck,
  User,
  Search,
  ExternalLink,
  XCircle,
  MessageSquare,
  Tag,
  ChevronRight,
} from "lucide-react";
import { useCartStore } from "@/store/cart-store";
import { useI18n } from "@/components/I18nProvider";
import { formatVnd } from "@/lib/text";
import {
  ORDER_STATUS_META,
  getStepIndex,
  parseTimeline,
  type OrderStatus,
} from "@/lib/order-workflow";

interface OrderItemRecord {
  id: string;
  sku: string;
  productName: string;
  variantName: string;
  packUnit: string;
  imageUrl?: string | null;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

interface OrderRecord {
  id: string;
  orderCode: string;
  status: OrderStatus;
  shippingName: string;
  shippingPhone: string;
  zaloPhone?: string | null;
  contactChannel?: string | null;
  orderLocale?: string | null;
  shippingAddress: string;
  shippingMethod: string;
  trackingNote?: string | null;
  note?: string | null;
  subtotal: number;
  discountAmount: number;
  voucherCode?: string | null;
  shippingFee: number;
  totalAmount: number;
  timelineJson?: string | null;
  createdAt: string;
  items: OrderItemRecord[];
}

const CUSTOMER_ORDER_STEPS: Array<{
  key: Exclude<OrderStatus, "CANCELLED">;
  label: string;
  shortDesc: string;
}> = [
  {
    key: "PENDING",
    label: "1. Đã gửi đơn",
    shortDesc: "Kho đã tiếp nhận, sẽ liên hệ Zalo xác nhận đơn",
  },
  {
    key: "CONFIRMED",
    label: "2. Đã chốt đơn",
    shortDesc: "Đã xác nhận đơn hàng qua Zalo",
  },
  {
    key: "PACKING",
    label: "3. Đang đóng gói",
    shortDesc: "Kho đang soạn đủ mẫu, màu & kiểm đếm",
  },
  {
    key: "SHIPPED",
    label: "4. Đang giao hàng",
    shortDesc: "Đã bàn giao vận chuyển / gửi chành xe",
  },
  {
    key: "COMPLETED",
    label: "5. Hoàn thành",
    shortDesc: "Khách đã nhận đủ hàng",
  },
];

const STATUS_FILTERS: Array<{ key: "ALL" | OrderStatus; label: string }> = [
  { key: "ALL", label: "Tất cả" },
  { key: "PENDING", label: "Chờ xác nhận" },
  { key: "CONFIRMED", label: "Đã chốt đơn" },
  { key: "PACKING", label: "Đang đóng gói" },
  { key: "SHIPPED", label: "Đang giao" },
  { key: "COMPLETED", label: "Hoàn thành" },
  { key: "CANCELLED", label: "Đã hủy" },
];

const STATUS_LABEL_EN: Record<OrderStatus, string> = {
  PENDING: "Awaiting WhatsApp Confirmation",
  CONFIRMED: "Confirmed",
  PACKING: "Packing",
  SHIPPED: "Shipped",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

function formatOrderDate(iso: string, locale: string): string {
  const d = new Date(iso);
  return d.toLocaleString(locale === "vi" ? "vi-VN" : "en-US", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getOrderDisplayTitle(order: OrderRecord, modelsLabel: string): string {
  const first = order.items[0];
  if (!first) return order.shippingName || order.orderCode;
  const extraCount = order.items.length - 1;
  return extraCount > 0
    ? `${first.productName} (+${extraCount} ${modelsLabel})`
    : first.productName;
}

function getTotalUnits(order: OrderRecord): number {
  return order.items.reduce((sum, item) => sum + item.quantity, 0);
}

function OrdersContent() {
  const { locale, dict, ui, formatPrice, formatUsd } = useI18n();
  const isVi = locale === "vi";
  const { addManyItems, openCart } = useCartStore();
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [reorderingId, setReorderingId] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | OrderStatus>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);

  useEffect(() => {
    setLoading(true);
    fetch("/api/orders")
      .then((res) => (res.ok ? res.json() : { orders: [] }))
      .then((data) => {
        const list: OrderRecord[] = data.orders || [];
        setOrders(list);
        setSelectedOrder((prev) =>
          prev ? list.find((o) => o.id === prev.id) || prev : null
        );
      })
      .finally(() => setLoading(false));
  }, [locale]);

  useEffect(() => {
    if (!selectedOrder) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedOrder(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedOrder]);

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: orders.length };
    for (const o of orders) {
      counts[o.status] = (counts[o.status] || 0) + 1;
    }
    return counts;
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((order) => {
      if (statusFilter !== "ALL" && order.status !== statusFilter) return false;
      if (!q) return true;
      if (order.orderCode.toLowerCase().includes(q)) return true;
      if ((order.shippingName || "").toLowerCase().includes(q)) return true;
      return order.items.some(
        (i) =>
          i.productName.toLowerCase().includes(q) ||
          i.sku.toLowerCase().includes(q) ||
          i.variantName.toLowerCase().includes(q)
      );
    });
  }, [orders, statusFilter, searchQuery]);

  const handleReorder = async (orderId: string) => {
    setReorderingId(orderId);
    setToast("");
    try {
      const res = await fetch(`/api/orders/${orderId}/reorder`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) return;

      if (data.items?.length > 0) {
        addManyItems(
          data.items.map(
            (i: {
              variantId: string;
              productId: string;
              productName: string;
              variantName: string;
              sku: string;
              imageUrl: string;
              packUnit: string;
              packSize: number;
              moq: number;
              basePrice: number;
              tierPrices: Array<{ minQty: number; price: number }>;
              stockQty: number;
              quantity: number;
            }) => ({
              item: {
                variantId: i.variantId,
                productId: i.productId,
                productName: i.productName,
                variantName: i.variantName,
                sku: i.sku,
                imageUrl: i.imageUrl,
                packUnit: i.packUnit,
                packSize: i.packSize,
                moq: i.moq,
                basePrice: i.basePrice,
                tierPrices: i.tierPrices,
                stockQty: i.stockQty,
              },
              qty: i.quantity,
            })
          )
        );
        setSelectedOrder(null);
        openCart();
      }
      if (data.skipped?.length > 0) {
        setSelectedOrder(null);
        setToast(
          locale === "vi"
            ? `Một số SKU tạm hết hàng nên được bỏ qua: ${data.skipped.join(", ")}`
            : `Skipped out-of-stock SKUs: ${data.skipped.join(", ")}`
        );
      }
    } finally {
      setReorderingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4 pb-8">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900">
            <ClipboardList className="h-5 w-5 text-teal-700" />
            {locale === "vi" ? "Danh sách đơn hàng" : "Wholesale Orders"}
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            {locale === "vi"
              ? "Bấm chọn từng đơn hàng để xem thông tin chi tiết, tiến trình xử lý và xuất bill"
              : "Click any order to view details, fulfillment progress, and reconciliation bill"}
          </p>
        </div>
        <Link
          href="/"
          className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-teal-800"
        >
          {locale === "vi" ? "+ Lên đơn mới" : "+ New Wholesale Order"}
        </Link>
      </div>

      {/* Filter & Search Bar */}
      {!loading && orders.length > 0 && (
        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs sm:flex-row sm:items-center sm:justify-between">
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
            {STATUS_FILTERS.map((f) => {
              const count = statusCounts[f.key] || 0;
              if (f.key !== "ALL" && count === 0) return null;
              const active = statusFilter === f.key;
              const filterLabel = isVi
                ? f.label
                : f.key === "ALL"
                  ? dict.catalog.all
                  : STATUS_LABEL_EN[f.key];
              return (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setStatusFilter(f.key)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-teal-700 text-white shadow-xs"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {filterLabel}
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-white text-slate-500"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                locale === "vi"
                  ? "Tìm mã đơn, tên sản phẩm, SKU..."
                  : "Search order code, product, SKU..."
              }
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs text-slate-800 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
            />
          </div>
        </div>
      )}

      {toast && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-800">
          {toast}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
          {ui.searchingStatus}
        </div>
      ) : orders.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
          <Package className="mx-auto mb-3 h-10 w-10 text-slate-300" />
          <p className="text-sm font-bold text-slate-800">
            {ui.emptyCartTitle}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {ui.emptyCartSub}
          </p>
          <Link
            href="/"
            className="mt-4 inline-block rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800"
          >
            {dict.catalog.viewFullCatalog}
          </Link>
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <p className="text-sm font-semibold text-slate-700">
            {dict.catalog.emptyTitle}
          </p>
          <button
            type="button"
            onClick={() => {
              setStatusFilter("ALL");
              setSearchQuery("");
            }}
            className="mt-3 rounded-xl border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {ui.clearFiltersBtn}
          </button>
        </div>
      ) : (
        <>
          {/* Desktop Table View */}
          <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs md:block">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold tracking-wide text-slate-500 uppercase">
                  <th className="px-4 py-3">
                    {locale === "vi" ? "Tên đơn / Sản phẩm" : "Order / Products"}
                  </th>
                  <th className="px-4 py-3">
                    {locale === "vi" ? "Mã đơn & Ngày" : "Order Code & Date"}
                  </th>
                  <th className="px-4 py-3 text-right">
                    {locale === "vi" ? "Tổng tiền" : "Total"}
                  </th>
                  <th className="px-4 py-3">
                    {locale === "vi" ? "Trạng thái" : "Status"}
                  </th>
                  <th className="px-4 py-3 text-right">
                    {locale === "vi" ? "Thao tác" : "Actions"}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredOrders.map((order) => {
                  const st =
                    ORDER_STATUS_META[order.status] || ORDER_STATUS_META.PENDING;
                  const firstImg = order.items[0]?.imageUrl;
                  const totalUnits = getTotalUnits(order);
                  const isSelected = selectedOrder?.id === order.id;

                  return (
                    <tr
                      key={order.id}
                      onClick={() => setSelectedOrder(order)}
                      className={`group cursor-pointer transition-colors ${
                        isSelected
                          ? "bg-teal-50/70"
                          : "hover:bg-slate-50/90"
                      }`}
                    >
                      {/* Tên */}
                      <td className="max-w-xs px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                            {firstImg ? (
                              <img
                                src={firstImg}
                                alt={order.items[0]?.productName || order.orderCode}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <Package className="h-4 w-4 text-slate-400" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="truncate text-xs font-bold text-slate-900 group-hover:text-teal-800">
                              {getOrderDisplayTitle(order, dict.catalog.modelsCount)}
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-slate-500">
                              <span className="truncate font-medium text-slate-600">
                                {order.shippingName}
                              </span>
                              <span>·</span>
                              <span>
                                {order.items.length} {ui.variantsUnit} ({totalUnits} {ui.pcsUnit})
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Mã & Ngày */}
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <div className="font-mono text-xs font-bold text-teal-800">
                          {order.orderCode}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500">
                          <Calendar className="h-3 w-3 text-slate-400" />
                          {formatOrderDate(order.createdAt, locale)}
                        </div>
                      </td>

                      {/* Tổng tiền */}
                      <td className="whitespace-nowrap px-4 py-3.5 text-right">
                        <div className="text-sm font-bold tabular-nums text-slate-900">
                          {formatVnd(order.totalAmount)}
                        </div>
                        {formatUsd(order.totalAmount) && (
                          <div className="text-[10px] font-semibold tabular-nums text-slate-500">
                            {formatUsd(order.totalAmount)}
                          </div>
                        )}
                        {order.voucherCode && order.discountAmount > 0 && (
                          <div className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                            <Tag className="h-2.5 w-2.5" />
                            {order.voucherCode} (-{formatPrice(order.discountAmount)})
                          </div>
                        )}
                      </td>

                      {/* Trạng thái */}
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-bold ${st.badgeClass}`}
                        >
                          {isVi
                            ? order.status === "PENDING" && order.contactChannel === "WHATSAPP"
                              ? "Chờ WhatsApp chốt đơn"
                              : st.label
                            : STATUS_LABEL_EN[order.status] || st.label}
                        </span>
                      </td>

                      {/* Nút thao tác */}
                      <td
                        className="whitespace-nowrap px-4 py-3.5 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedOrder(order)}
                            className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-teal-800"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            {locale === "vi" ? "Chi tiết" : "Details"}
                          </button>
                          <Link
                            href={`/orders/${order.id}/bill`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:border-teal-600 hover:text-teal-700"
                            title={locale === "vi" ? "Xuất bill đối chiếu" : "Export Reconciliation Bill"}
                          >
                            <FileSpreadsheet className="h-3.5 w-3.5" />
                            Bill
                          </Link>
                          <button
                            type="button"
                            disabled={reorderingId === order.id}
                            onClick={() => handleReorder(order.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:border-teal-600 hover:text-teal-700 disabled:opacity-50"
                            title={locale === "vi" ? "Đặt lại 1-Click" : "1-Click Reorder"}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            {reorderingId === order.id
                              ? "..."
                              : locale === "vi"
                                ? "Đặt lại"
                                : "Reorder"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Compact Card List */}
          <div className="space-y-2.5 md:hidden">
            {filteredOrders.map((order) => {
              const st =
                ORDER_STATUS_META[order.status] || ORDER_STATUS_META.PENDING;
              const firstImg = order.items[0]?.imageUrl;
              const totalUnits = getTotalUnits(order);

              return (
                <div
                  key={order.id}
                  onClick={() => setSelectedOrder(order)}
                  className="cursor-pointer rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs transition active:scale-[0.99]"
                >
                  {/* Top Row: Order code, Date & Status */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-mono text-xs font-bold text-teal-800">
                        {order.orderCode}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        {formatOrderDate(order.createdAt, locale)}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${st.badgeClass}`}
                    >
                      {isVi ? st.label : STATUS_LABEL_EN[order.status] || st.label}
                    </span>
                  </div>

                  {/* Middle Row: Thumbnail + Name + Total */}
                  <div className="mt-2.5 flex items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                      {firstImg ? (
                        <img
                          src={firstImg}
                          alt={order.items[0]?.productName || order.orderCode}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Package className="h-4 w-4 text-slate-400" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-bold text-slate-900">
                        {getOrderDisplayTitle(order, dict.catalog.modelsCount)}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {order.shippingName} · {order.items.length} {ui.variantsUnit} ({totalUnits} {ui.pcsUnit})
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-sm font-bold tabular-nums text-teal-700">
                        {formatVnd(order.totalAmount)}
                      </div>
                      {formatUsd(order.totalAmount) && (
                        <div className="text-[10px] font-semibold tabular-nums text-slate-500">
                          {formatUsd(order.totalAmount)}
                        </div>
                      )}
                      <div className="mt-0.5 inline-flex items-center text-[10px] font-medium text-slate-400">
                        {dict.account.details} <ChevronRight className="h-3 w-3" />
                      </div>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div
                    className="mt-3 flex items-center gap-2 border-t border-slate-100 pt-2.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedOrder(order)}
                      className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-teal-700 py-1.5 text-[11px] font-bold text-white"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      {dict.account.details}
                    </button>
                    <Link
                      href={`/orders/${order.id}/bill`}
                      className="flex items-center justify-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-[11px] font-semibold text-slate-700"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5" />
                      Bill
                    </Link>
                    <button
                      type="button"
                      disabled={reorderingId === order.id}
                      onClick={() => handleReorder(order.id)}
                      className="flex items-center justify-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-[11px] font-semibold text-slate-700 disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      {dict.account.reorder}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Order Detail Slide-Over Drawer */}
      <AnimatePresence>
        {selectedOrder && (
          <OrderDetailDrawer
            order={selectedOrder}
            reordering={reorderingId === selectedOrder.id}
            onClose={() => setSelectedOrder(null)}
            onReorder={() => handleReorder(selectedOrder.id)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

function OrderDetailDrawer({
  order,
  reordering,
  onClose,
  onReorder,
}: {
  order: OrderRecord;
  reordering: boolean;
  onClose: () => void;
  onReorder: () => void;
}) {
  const { locale, dict, ui, formatPrice, formatUsd } = useI18n();
  const isVi = locale === "vi";
  const st = ORDER_STATUS_META[order.status] || ORDER_STATUS_META.PENDING;
  const currentStep = getStepIndex(order.status);
  const timeline = parseTimeline(order.timelineJson);
  const totalUnits = getTotalUnits(order);
  const EN_DRAWER_STEPS: Record<string, { label: string; shortDesc: string }> = {
    PENDING: {
      label: "1. Order Submitted",
      shortDesc: "Admin will contact you via WhatsApp to confirm",
    },
    CONFIRMED: {
      label: "2. Confirmed",
      shortDesc: "Order confirmed via WhatsApp",
    },
    PACKING: {
      label: "3. Packing",
      shortDesc: "Warehouse is preparing models, colors & sizes",
    },
    SHIPPED: {
      label: "4. Shipped",
      shortDesc: "Handed over to carrier / forwarder",
    },
    COMPLETED: {
      label: "5. Completed",
      shortDesc: "Shipment delivered",
    },
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        onClick={onClose}
        className="fixed inset-0 bg-slate-900/45 backdrop-blur-[2px]"
      />

      {/* Slide-over Panel */}
      <motion.aside
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
        transition={{ type: "spring", stiffness: 360, damping: 34 }}
        className="relative z-10 flex h-full w-full max-w-xl flex-col bg-white shadow-2xl"
      >
        {/* Drawer Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-50/90 px-5 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-base font-bold text-teal-800">
                {order.orderCode}
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${st.badgeClass}`}
              >
                {isVi ? st.label : STATUS_LABEL_EN[order.status] || st.label}
              </span>
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
              <Calendar className="h-3.5 w-3.5" />
              {formatOrderDate(order.createdAt, locale)}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={dict.catalog.cancel}
            className="rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Drawer Scrollable Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* 1. Order Status Progress */}
          <section className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
            <h2 className="text-xs font-bold tracking-wide text-slate-700 uppercase">
              {isVi ? "Trạng thái xử lý đơn hàng" : "Order Fulfillment Progress"}
            </h2>

            {order.status === "CANCELLED" ? (
              <div className="mt-3 flex items-center gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs font-medium text-rose-700">
                <XCircle className="h-4 w-4 shrink-0" />
                {isVi
                  ? "Đơn hàng này đã bị hủy. Bạn có thể bấm Đặt lại để lên đơn mới nhanh."
                  : "This order was cancelled. Click Reorder to place a new order."}
              </div>
            ) : (
              <div className="mt-3.5 space-y-2.5">
                {CUSTOMER_ORDER_STEPS.map((step, idx) => {
                  const isDone = idx < currentStep;
                  const isCurrent = idx === currentStep;
                  return (
                    <div key={step.key} className="flex items-start gap-3">
                      <div className="flex flex-col items-center">
                        <div
                          className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold transition ${
                            isDone
                              ? "bg-teal-600 text-white"
                              : isCurrent
                              ? "border-2 border-teal-600 bg-teal-50 text-teal-800 ring-4 ring-teal-100"
                              : "border border-slate-300 bg-white text-slate-400"
                          }`}
                        >
                          {isDone ? <Check className="h-3.5 w-3.5" /> : idx + 1}
                        </div>
                        {idx < CUSTOMER_ORDER_STEPS.length - 1 && (
                          <div
                            className={`mt-1 h-4 w-0.5 ${
                              isDone ? "bg-teal-500" : "bg-slate-200"
                            }`}
                          />
                        )}
                      </div>
                      <div className="pt-0.5">
                        <div
                          className={`text-xs font-bold ${
                            isCurrent
                              ? "text-teal-800"
                              : isDone
                              ? "text-slate-800"
                              : "text-slate-400"
                          }`}
                        >
                          {isVi ? step.label : EN_DRAWER_STEPS[step.key]?.label || step.label}
                        </div>
                        <div
                          className={`text-[11px] ${
                            isCurrent ? "text-slate-600" : "text-slate-400"
                          }`}
                        >
                          {isVi ? step.shortDesc : EN_DRAWER_STEPS[step.key]?.shortDesc || step.shortDesc}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {timeline.length > 0 && (
              <div className="mt-3.5 border-t border-slate-200/80 pt-3">
                <div className="mb-1.5 text-[11px] font-semibold text-slate-500">
                  {isVi ? "Cập nhật gần nhất" : "Recent Updates"}
                </div>
                <div className="space-y-1.5">
                  {timeline
                    .slice()
                    .reverse()
                    .slice(0, 3)
                    .map((ev, i) => (
                      <div
                        key={`${ev.at}-${i}`}
                        className="flex items-start justify-between gap-2 text-[11px]"
                      >
                        <span className="font-medium text-slate-700">
                          {ev.label}
                          {ev.note ? ` — ${ev.note}` : ""}
                        </span>
                        <span className="shrink-0 text-slate-400">
                          {formatOrderDate(ev.at, locale)}
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </section>

          {/* 2. Shipping & Recipient Info */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="text-xs font-bold tracking-wide text-slate-700 uppercase">
              {isVi
                ? dict.cart.step1Contact.replace(/^\d+\.\s*/, "")
                : "WhatsApp Contact & Shipping Details"}
            </h2>
            <div className="mt-3 space-y-2 text-xs text-slate-700">
              <div className="flex items-start gap-2.5">
                <User className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                <div>
                  <span className="font-semibold text-slate-900">
                    {order.shippingName}
                  </span>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Phone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                <div>
                  <span>{order.shippingPhone}</span>
                  {order.zaloPhone && order.zaloPhone !== order.shippingPhone && (
                    <span className="ml-2 text-slate-500">
                      ({isVi ? "Zalo" : "WhatsApp"}: {order.zaloPhone})
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span>{order.shippingAddress}</span>
              </div>
              <div className="flex items-start gap-2.5">
                <Truck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span>
                  {order.shippingMethod === "BUS_CARGO"
                    ? dict.cart.busCargo
                    : dict.cart.delivery}
                  {order.trackingNote && (
                    <span className="ml-1.5 rounded bg-teal-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-teal-800">
                      {order.trackingNote}
                    </span>
                  )}
                </span>
              </div>
              {order.note && (
                <div className="flex items-start gap-2.5 rounded-xl bg-amber-50/70 px-3 py-2 text-amber-900">
                  <MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <span>{order.note}</span>
                </div>
              )}
            </div>
          </section>

          {/* 3. Order Items */}
          <section className="rounded-2xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <h2 className="text-xs font-bold tracking-wide text-slate-700 uppercase">
                {dict.cart.step3Items.replace(/^\d+\.\s*/, "")}
              </h2>
              <span className="text-[11px] font-semibold text-slate-500">
                {order.items.length} {ui.variantsUnit} · {totalUnits} {ui.pcsUnit}
              </span>
            </div>
            <div className="divide-y divide-slate-100">
              {order.items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-3 px-4 py-3 text-xs"
                >
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.productName}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Package className="h-4 w-4 text-slate-400" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                        {item.sku}
                      </span>
                      <span className="truncate font-semibold text-slate-900">
                        {item.productName}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      {item.variantName} · {item.quantity} {item.packUnit} ×{" "}
                      {formatPrice(item.unitPrice)}
                    </div>
                  </div>
                  <div className="shrink-0 text-right font-bold tabular-nums text-slate-900">
                    <div>{formatVnd(item.lineTotal)}</div>
                    {formatUsd(item.lineTotal) && (
                      <div className="text-[10px] font-semibold text-slate-500">
                        {formatUsd(item.lineTotal)}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 4. Totals Summary */}
          <section className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-slate-600">
                <span>
                  {dict.cart.subtotal} ({totalUnits} {ui.pcsUnit})
                </span>
                <span className="tabular-nums">{formatPrice(order.subtotal)}</span>
              </div>
              {order.discountAmount > 0 && (
                <div className="flex items-center justify-between text-emerald-700">
                  <span>
                    {dict.cart.voucherDiscount}{" "}
                    {order.voucherCode ? `(${order.voucherCode})` : ""}
                  </span>
                  <span className="font-semibold tabular-nums">
                    -{formatPrice(order.discountAmount)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between text-slate-600">
                <span>{dict.cart.shipping}</span>
                <span className="tabular-nums">
                  {order.shippingFee > 0
                    ? formatPrice(order.shippingFee)
                    : isVi
                      ? "Báo sau qua Zalo"
                      : "Quoted via WhatsApp"}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-slate-200 pt-2.5 text-sm font-bold text-slate-900">
                <span>{dict.cart.estimatedTotal}</span>
                <span className="tabular-nums text-teal-700">
                  {formatPrice(order.totalAmount)}
                </span>
              </div>
            </div>
          </section>
        </div>

        {/* Drawer Sticky Footer */}
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 bg-white px-5 py-3.5">
          <button
            type="button"
            disabled={reordering}
            onClick={onReorder}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:border-teal-600 hover:text-teal-700 disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {reordering ? "..." : dict.account.reorder}
          </button>
          <Link
            href={`/orders/${order.id}/bill`}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs font-bold text-teal-800 transition hover:bg-teal-100"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Bill
          </Link>
          <Link
            href={`/orders/${order.id}`}
            className="ml-auto inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white transition hover:bg-teal-800"
          >
            {ui.viewDetailPage.replace(/\s*→$/, "")}
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </div>
      </motion.aside>
    </div>
  );
}

export default function OrdersPage() {
  return (
    <Suspense
      fallback={
        <div className="p-10 text-center text-sm text-slate-500">
          ...
        </div>
      }
    >
      <OrdersContent />
    </Suspense>
  );
}
