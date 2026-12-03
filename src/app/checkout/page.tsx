"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  Truck,
  CreditCard,
  ShoppingCart,
  ArrowLeft,
  Building2,
  Minus,
  Plus,
  Trash2,
  MessageCircle,
  ShieldAlert,
  Ticket,
  StickyNote,
} from "lucide-react";
import { computeCartSummary, useCartStore } from "@/store/cart-store";
import { formatVnd, getEffectiveUnitPrice } from "@/lib/text";
import {
  BANK_INFO,
  FIRST_ORDER_DEPOSIT_VND,
  computeDepositAndCod,
  type PaymentMethod,
} from "@/lib/order-workflow";
import { useI18n } from "@/components/I18nProvider";
import { useSettings } from "@/components/SettingsProvider";
import { subscribeInventoryUpdates } from "@/lib/inventory-sync";

interface VoucherDTO {
  id: string;
  code: string;
  title: string;
  discountType: string;
  discountValue: number;
  minOrderValue: number;
  maxDiscount: number | null;
}

function CheckoutContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { dict } = useI18n();
  const settings = useSettings();
  const voucherFromUrl = searchParams.get("voucher") || "";
  const { items, updateQuantity, updateNote, removeItem, clearCart } =
    useCartStore();
  const summary = computeCartSummary(items);

  const [isFirstOrder, setIsFirstOrder] = useState(true);
  const [shippingMethod, setShippingMethod] = useState<
    "DELIVERY" | "BUS_CARGO"
  >("DELIVERY");
  const [shippingName, setShippingName] = useState("");
  const [shippingPhone, setShippingPhone] = useState("");
  const [zaloPhone, setZaloPhone] = useState("");
  const [shippingAddress, setShippingAddress] = useState("");
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>("DEPOSIT_300K");
  const [note, setNote] = useState("");
  const [vouchers, setVouchers] = useState<VoucherDTO[]>([]);
  const [voucherCode, setVoucherCode] = useState(voucherFromUrl.toUpperCase());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [expandedNoteIds, setExpandedNoteIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((data) => {
        if (data.user) {
          setShippingName(data.user.fullName || "");
          setShippingPhone(data.user.phone || "");
          setZaloPhone(data.user.zaloPhone || data.user.phone || "");
          setShippingAddress(data.user.address || "");
          if (data.user.defaultShippingMethod === "BUS_CARGO") {
            setShippingMethod("BUS_CARGO");
          }
          if (data.user.busCargoNote) {
            setNote(data.user.busCargoNote);
          }
        }
        const first = Boolean(data.isFirstOrder);
        setIsFirstOrder(first);
        setPaymentMethod(first ? "DEPOSIT_300K" : "COD");
      })
      .catch(() => {});

    fetch("/api/account/vouchers")
      .then((r) => (r.ok ? r.json() : { vouchers: [] }))
      .then((data) => setVouchers(data.vouchers || []))
      .catch(() => {});

    // Sync cart stock & wholesale prices with live inventory
    const pullStock = () => {
      fetch("/api/products/live-stock", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d?.variants) useCartStore.getState().syncLiveStock(d.variants);
        })
        .catch(() => {});
    };
    pullStock();
    const unsub = subscribeInventoryUpdates((variants) => {
      if (variants) useCartStore.getState().syncLiveStock(variants);
      else pullStock();
    });
    return unsub;
  }, []);

  // Compute preview voucher discount
  const matchedVoucher = vouchers.find(
    (v) => v.code.toUpperCase() === voucherCode.trim().toUpperCase()
  );
  let voucherDiscount = 0;
  let voucherWarning = "";
  if (voucherCode.trim()) {
    if (!matchedVoucher) {
      voucherWarning = "Mã voucher không tồn tại hoặc đã hết hạn";
    } else if (summary.subtotal < matchedVoucher.minOrderValue) {
      voucherWarning = `Cần đơn tối thiểu ${formatVnd(matchedVoucher.minOrderValue)} để áp dụng mã ${matchedVoucher.code}`;
    } else if (matchedVoucher.discountType === "PERCENT") {
      const pct = Math.round(
        (summary.subtotal * matchedVoucher.discountValue) / 100
      );
      voucherDiscount = matchedVoucher.maxDiscount
        ? Math.min(pct, matchedVoucher.maxDiscount)
        : pct;
    } else {
      voucherDiscount = Math.min(
        summary.subtotal,
        matchedVoucher.discountValue
      );
    }
  }

  const totalAmount = Math.max(0, summary.subtotal - voucherDiscount);
  const { depositAmount, codAmount } = computeDepositAndCod(
    totalAmount,
    paymentMethod,
    isFirstOrder,
    settings.firstOrderDepositAmount
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) return;

    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shippingMethod,
          shippingName: shippingName.trim(),
          shippingPhone: shippingPhone.trim(),
          zaloPhone: (zaloPhone || shippingPhone).trim(),
          shippingAddress: shippingAddress.trim(),
          paymentMethod,
          voucherCode: voucherDiscount > 0 ? voucherCode.trim().toUpperCase() : "",
          note: note.trim(),
          items: items.map((i) => ({
            variantId: i.variantId,
            quantity: i.quantity,
            note: i.note || "",
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không thể gửi đơn hàng");
        return;
      }

      clearCart();
      router.push(`/orders/${data.order.id}?created=1`);
      router.refresh();
    } catch {
      setError("Lỗi kết nối máy chủ khi gửi đơn");
    } finally {
      setSubmitting(false);
    }
  };

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-10 text-center">
        <ShoppingCart className="mx-auto mb-3 h-10 w-10 text-slate-300" />
        <h1 className="text-lg font-bold text-slate-900">Giỏ hàng đang trống</h1>
        <p className="mt-1 text-xs text-slate-500">
          Hãy chọn sản phẩm từ bảng giá sỉ hoặc Đặt nhanh theo mã SKU.
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-teal-800"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Quay lại Bảng giá sỉ
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {dict.cart.checkoutTitle}
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Thông tin nhận hàng đã tự điền từ{" "}
            <Link href="/account" className="font-semibold text-teal-700 hover:underline">
              hồ sơ tài khoản
            </Link>{" "}
            của bạn
          </p>
        </div>
        <Link
          href="/"
          className="text-xs font-semibold text-teal-700 hover:underline"
        >
          ← Chọn thêm sản phẩm
        </Link>
      </div>

      {/* First-order 300k deposit + Zalo policy notice */}
      <div className="flex flex-wrap items-start gap-3 rounded-2xl border border-teal-200 bg-teal-50/70 px-5 py-3.5 text-xs text-teal-950">
        <MessageCircle className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
        <div className="space-y-0.5">
          <div className="font-bold">
            {isFirstOrder
              ? dict.cart.firstOrderPolicy
              : dict.cart.returningPolicy}
          </div>
          <p className="text-teal-800">{dict.cart.zaloConfirmDesc}</p>
        </div>
      </div>

      <form
        id="checkout-form"
        onSubmit={handleSubmit}
        className="grid grid-cols-1 gap-5 pb-24 lg:grid-cols-12 lg:pb-0"
      >
        <div className="space-y-4 lg:col-span-7">
          {/* 1. Contact & Zalo */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
              <Truck className="h-4 w-4 text-teal-700" />
              1. Thông tin liên hệ Zalo & Giao hàng
            </h2>

            <div className="mb-3.5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setShippingMethod("DELIVERY")}
                className={`flex min-h-[42px] items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-bold transition-colors ${
                  shippingMethod === "DELIVERY"
                    ? "border-teal-700 bg-teal-50 text-teal-900"
                    : "border-slate-200 text-slate-600 hover:border-slate-300"
                }`}
              >
                <Truck className="h-4 w-4 shrink-0 text-teal-700" />
                Giao tận nơi
              </button>
              <button
                type="button"
                onClick={() => setShippingMethod("BUS_CARGO")}
                className={`flex min-h-[42px] items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-bold transition-colors ${
                  shippingMethod === "BUS_CARGO"
                    ? "border-teal-700 bg-teal-50 text-teal-900"
                    : "border-slate-200 text-slate-600 hover:border-slate-300"
                }`}
              >
                <Building2 className="h-4 w-4 shrink-0 text-teal-700" />
                Gửi chành xe tỉnh
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Tên người nhận / Shop *
                </label>
                <input
                  type="text"
                  required
                  value={shippingName}
                  onChange={(e) => setShippingName(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 text-base text-slate-900 focus:border-teal-600 focus:outline-none sm:text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Số Zalo nhận thông báo chốt đơn *
                </label>
                <input
                  type="tel"
                  required
                  value={zaloPhone}
                  onChange={(e) => {
                    setZaloPhone(e.target.value);
                    if (!shippingPhone) setShippingPhone(e.target.value);
                  }}
                  placeholder="Số Zalo để Admin liên hệ"
                  className="min-h-[42px] w-full rounded-xl border border-teal-300 bg-teal-50/30 px-3 py-2 text-base font-semibold text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none sm:text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {shippingMethod === "BUS_CARGO"
                    ? "Tên chành xe & địa chỉ gửi hàng *"
                    : "Địa chỉ giao hàng *"}
                </label>
                <input
                  type="text"
                  required
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 text-base text-slate-900 focus:border-teal-600 focus:outline-none sm:text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Ghi chú đơn (chành xe, giờ nhận hàng, yêu cầu đặc biệt...)"
                  className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* 2. Payment Method */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
              <CreditCard className="h-4 w-4 text-teal-700" />
              2. Hình thức thanh toán
            </h2>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {isFirstOrder ? (
                <button
                  type="button"
                  onClick={() => setPaymentMethod("DEPOSIT_300K")}
                  className={`rounded-xl border p-3.5 text-left transition-colors ${
                    paymentMethod === "DEPOSIT_300K"
                      ? "border-teal-700 bg-teal-50/60"
                      : "border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold text-slate-900">
                      Cọc trước {formatVnd(settings.firstOrderDepositAmount)} + COD
                    </span>
                    <span className="rounded bg-teal-700 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      Đơn đầu tiên
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Cọc {formatVnd(settings.firstOrderDepositAmount)} giữ hàng, thanh toán phần còn lại khi nhận hàng. Sau khi Admin xác nhận cọc, các đơn sau sẽ không cần cọc nữa.
                  </p>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setPaymentMethod("COD")}
                  className={`rounded-xl border p-3.5 text-left transition-colors ${
                    paymentMethod === "COD"
                      ? "border-teal-700 bg-teal-50/60"
                      : "border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold text-slate-900">
                      Thanh toán khi nhận hàng (COD 100%)
                    </span>
                    <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      Không cần cọc
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Tài khoản đã được Admin xác nhận cọc trước đó — đặt đơn ngay không cần chuyển cọc.
                  </p>
                </button>
              )}

              <button
                type="button"
                onClick={() => setPaymentMethod("BANK_TRANSFER")}
                className={`rounded-xl border p-3.5 text-left transition-colors ${
                  paymentMethod === "BANK_TRANSFER"
                    ? "border-teal-700 bg-teal-50/60"
                    : "border-slate-200 hover:border-slate-300"
                }`}
              >
                <div className="text-xs font-bold text-slate-900">
                  Chuyển khoản 100%
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Ưu tiên soạn hàng & giao chành xe ngay sau khi Zalo chốt đơn.
                </p>
              </button>
            </div>
            {isFirstOrder ? (
              <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-amber-800">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                Khách đặt lần đầu vui lòng cọc trước{" "}
                {formatVnd(settings.firstOrderDepositAmount)} (mã QR hiện ngay
                sau khi bấm gửi đơn). Khi Admin đã xác nhận cọc, các đơn sau sẽ
                được đặt không cần cọc.
              </div>
            ) : (
              <div className="mt-2.5 flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                Tài khoản đã được Admin xác nhận cọc trước đó — các đơn hàng mới
                không yêu cầu đặt cọc nữa.
              </div>
            )}
          </div>

          {/* 3. Quick Inline Item Review */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="mb-3 text-sm font-bold text-slate-900">
              3. Hàng hóa trong đơn ({summary.skuCount} phân loại ·{" "}
              {summary.totalUnits} cái)
            </h2>
            <div className="divide-y divide-slate-100">
              {items.map((item) => {
                const eff = getEffectiveUnitPrice(
                  item.basePrice,
                  item.tierPrices,
                  item.quantity
                );
                return (
                  <div key={item.variantId} className="py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <img
                          src={item.imageUrl}
                          alt={item.productName}
                          className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 object-cover"
                        />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-slate-900">
                            <span className="mr-1.5 font-mono text-[10px] text-slate-500">
                              {item.sku}
                            </span>
                            {item.productName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {item.variantName} ·{" "}
                            <strong className="tabular-nums text-teal-700">
                              {formatVnd(eff)}
                            </strong>
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <div className="flex items-center rounded-lg border border-slate-200">
                          <button
                            type="button"
                            onClick={() =>
                              updateQuantity(
                                item.variantId,
                                item.quantity - item.packSize
                              )
                            }
                            className="px-1.5 py-1 text-slate-500 hover:bg-slate-50"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="w-8 text-center text-xs font-bold tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateQuantity(
                                item.variantId,
                                item.quantity + item.packSize
                              )
                            }
                            className="px-1.5 py-1 text-slate-500 hover:bg-slate-50"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                        <div className="w-20 text-right text-xs font-bold tabular-nums text-slate-900">
                          {formatVnd(eff * item.quantity)}
                        </div>
                        <button
                          type="button"
                          onClick={() => removeItem(item.variantId)}
                          className="p-1 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    {expandedNoteIds[item.variantId] || item.note ? (
                      <input
                        type="text"
                        value={item.note || ""}
                        onChange={(e) =>
                          updateNote(item.variantId, e.target.value)
                        }
                        placeholder="Ghi chú thêm cho phân loại này..."
                        className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-700 focus:border-teal-600 focus:bg-white focus:outline-none"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedNoteIds((prev) => ({
                            ...prev,
                            [item.variantId]: true,
                          }))
                        }
                        className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-teal-700"
                      >
                        <StickyNote className="h-3 w-3" />+ Ghi chú riêng cho phân loại này
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Voucher Picker + Sticky Submit Summary */}
        <aside className="lg:col-span-5">
          <div className="sticky top-20 space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            {/* Voucher Section */}
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <Ticket className="h-4 w-4 text-teal-700" />
                Mã Voucher ưu đãi
              </label>
              <input
                type="text"
                value={voucherCode}
                onChange={(e) => setVoucherCode(e.target.value.toUpperCase())}
                placeholder="Nhập mã (vd: CHAO50K, PTPET100K)..."
                className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs font-bold uppercase text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
              />
              {vouchers.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {vouchers.map((v) => {
                    const eligible = summary.subtotal >= v.minOrderValue;
                    const active =
                      voucherCode.trim().toUpperCase() === v.code.toUpperCase();
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() =>
                          setVoucherCode(active ? "" : v.code)
                        }
                        className={`rounded-lg border px-2 py-1 text-[10px] font-bold transition-colors ${
                          active
                            ? "border-teal-700 bg-teal-700 text-white"
                            : eligible
                            ? "border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100"
                            : "border-slate-200 bg-slate-50 text-slate-400"
                        }`}
                      >
                        {v.code}
                      </button>
                    );
                  })}
                </div>
              )}
              {voucherWarning && (
                <p className="mt-1.5 text-[11px] font-medium text-amber-700">
                  {voucherWarning}
                </p>
              )}
            </div>

            <div className="space-y-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
              <div className="flex justify-between">
                <span>Tiền hàng ({summary.totalUnits} sản phẩm)</span>
                <span className="font-semibold tabular-nums text-slate-900">
                  {formatVnd(summary.subtotal)}
                </span>
              </div>
              {voucherDiscount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Giảm giá Voucher ({voucherCode})</span>
                  <span className="font-bold tabular-nums">
                    -{formatVnd(voucherDiscount)}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Phí vận chuyển</span>
                <span className="font-medium text-teal-700">
                  Báo theo thực tế qua Zalo
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2.5 text-base font-bold text-slate-900">
                <span>Tổng tạm tính</span>
                <span className="tabular-nums text-teal-700">
                  {formatVnd(totalAmount)}
                </span>
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-teal-200 bg-teal-50/50 p-3.5 text-xs">
              <div className="flex justify-between">
                <span className="font-semibold text-teal-900">
                  {paymentMethod === "BANK_TRANSFER"
                    ? "Chuyển khoản ngay (100%)"
                    : depositAmount > 0
                    ? "Cọc trước (đơn lần đầu)"
                    : "Cần thanh toán trước"}
                </span>
                <strong className="text-sm tabular-nums text-teal-800">
                  {formatVnd(depositAmount)}
                </strong>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Thanh toán còn lại khi nhận hàng</span>
                <strong className="tabular-nums text-slate-900">
                  {formatVnd(codAmount)}
                </strong>
              </div>
            </div>

            <p className="text-[11px] leading-relaxed text-slate-500">
              {settings.zaloName} (Zalo <strong>{settings.zaloPhone}</strong>) sẽ
              liên hệ trực tiếp qua Zalo của bạn để xác nhận đơn.
            </p>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-teal-800 disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4" />
              {submitting ? dict.cart.placingOrder : dict.cart.placeOrderBtn}
            </button>
          </div>
        </aside>
      </form>

      {/* Mobile Sticky Checkout Bar */}
      <div className="fixed inset-x-0 bottom-[64px] z-30 border-t border-slate-200 bg-white/95 px-4 py-2.5 shadow-[0_-4px_16px_rgba(15,23,42,0.08)] backdrop-blur-md lg:hidden">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[10px] font-medium text-slate-500">
              Tổng tạm tính ({summary.totalUnits} SP)
            </div>
            <div className="truncate text-base font-bold tabular-nums text-teal-700">
              {formatVnd(totalAmount)}
            </div>
            {depositAmount > 0 && (
              <div className="text-[10px] font-semibold text-amber-700">
                {paymentMethod === "BANK_TRANSFER"
                  ? `CK ngay: ${formatVnd(depositAmount)}`
                  : `Cọc trước: ${formatVnd(depositAmount)}`}
              </div>
            )}
          </div>
          <button
            type="submit"
            form="checkout-form"
            disabled={submitting}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-teal-800 disabled:opacity-60"
          >
            <CheckCircle2 className="h-4 w-4" />
            {submitting ? dict.cart.placingOrder : dict.cart.placeOrderBtn}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <Suspense
      fallback={
        <div className="p-10 text-center text-sm text-slate-500">
          Đang tải trang đặt hàng...
        </div>
      }
    >
      <CheckoutContent />
    </Suspense>
  );
}
