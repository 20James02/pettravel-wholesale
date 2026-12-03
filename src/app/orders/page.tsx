"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import {
  RotateCcw,
  ClipboardList,
  Package,
  Calendar,
  ArrowRight,
} from "lucide-react";
import { useCartStore } from "@/store/cart-store";
import { formatVnd } from "@/lib/text";
import {
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
  type OrderStatus,
  type PaymentStatus,
} from "@/lib/order-workflow";

interface OrderRecord {
  id: string;
  orderCode: string;
  status: OrderStatus;
  paymentMethod: string;
  paymentStatus: PaymentStatus;
  totalAmount: number;
  createdAt: string;
  items: Array<{
    id: string;
    sku: string;
    productName: string;
    variantName: string;
    packUnit: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }>;
}

function OrdersContent() {
  const { addManyItems, openCart } = useCartStore();
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [reorderingId, setReorderingId] = useState<string | null>(null);
  const [toast, setToast] = useState("");

  useEffect(() => {
    fetch("/api/orders")
      .then((res) => (res.ok ? res.json() : { orders: [] }))
      .then((data) => setOrders(data.orders || []))
      .finally(() => setLoading(false));
  }, []);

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
        openCart();
      }
      if (data.skipped?.length > 0) {
        setToast(
          `Một số SKU tạm hết hàng nên được bỏ qua: ${data.skipped.join(", ")}`
        );
      }
    } finally {
      setReorderingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900">
            <ClipboardList className="h-5 w-5 text-teal-700" />
            Quản lý đơn hàng & Đặt lại 1-Click
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Bấm vào từng đơn để xem tiến trình 5 bước, mã QR thanh toán cọc và
            vận đơn
          </p>
        </div>
        <Link
          href="/"
          className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800"
        >
          + Lên đơn mới
        </Link>
      </div>

      {toast && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-800">
          {toast}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
          Đang tải danh sách đơn hàng...
        </div>
      ) : orders.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
          <Package className="mx-auto mb-3 h-10 w-10 text-slate-300" />
          <p className="text-sm font-bold text-slate-800">
            Chưa có đơn hàng nào
          </p>
          <Link
            href="/"
            className="mt-4 inline-block rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white"
          >
            Xem bảng giá sỉ ngay
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const st =
              ORDER_STATUS_META[order.status] || ORDER_STATUS_META.PENDING;
            const pm =
              PAYMENT_STATUS_META[order.paymentStatus] ||
              PAYMENT_STATUS_META.UNPAID;

            return (
              <div
                key={order.id}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-5 py-3.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Link
                      href={`/orders/${order.id}`}
                      className="font-mono text-sm font-bold text-teal-800 hover:underline"
                    >
                      {order.orderCode}
                    </Link>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${st.badgeClass}`}
                    >
                      {st.label}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${pm.badgeClass}`}
                    >
                      {pm.label}
                    </span>
                    <span className="flex items-center gap-1 text-xs text-slate-500">
                      <Calendar className="h-3.5 w-3.5" />
                      {new Date(order.createdAt).toLocaleString("vi-VN")}
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <div className="text-right">
                      <div className="text-[10px] text-slate-500">Tổng đơn</div>
                      <div className="text-sm font-bold tabular-nums text-teal-700">
                        {formatVnd(order.totalAmount)}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={reorderingId === order.id}
                      onClick={() => handleReorder(order.id)}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:border-teal-600 hover:text-teal-700 disabled:opacity-60"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Đặt lại
                    </button>
                    <Link
                      href={`/orders/${order.id}`}
                      className="inline-flex items-center gap-1 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-800"
                    >
                      Theo dõi đơn
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>

                <div className="divide-y divide-slate-100 px-5">
                  {order.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-4 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="mr-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                          {item.sku}
                        </span>
                        <span className="font-semibold text-slate-900">
                          {item.productName}
                        </span>{" "}
                        <span className="text-slate-500">
                          ({item.variantName})
                        </span>
                      </div>
                      <div className="shrink-0 tabular-nums text-slate-700">
                        <strong>{item.quantity}</strong> {item.packUnit} ×{" "}
                        {formatVnd(item.unitPrice)} ={" "}
                        <strong className="text-slate-900">
                          {formatVnd(item.lineTotal)}
                        </strong>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function OrdersPage() {
  return (
    <Suspense
      fallback={
        <div className="p-10 text-center text-sm text-slate-500">
          Đang tải đơn hàng...
        </div>
      }
    >
      <OrdersContent />
    </Suspense>
  );
}
