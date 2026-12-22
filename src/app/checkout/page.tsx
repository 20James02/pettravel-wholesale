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
  Layers,
  PlusCircle,
} from "lucide-react";
import { computeCartSummary, useCartStore } from "@/store/cart-store";
import { formatVnd, getEffectiveUnitPrice } from "@/lib/text";
import { useI18n } from "@/components/I18nProvider";
import { useSettings } from "@/components/SettingsProvider";
import { useContactChannel } from "@/components/ContactChannelProvider";
import { getAttributionParams } from "@/lib/analytics-client";
import { firePixelEvent } from "@/components/MarketingPixels";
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

interface MergeableOrderDTO {
  id: string;
  orderCode: string;
  status: string;
  paymentStatus: string;
  invoiceStatus: string;
  subtotal: number;
  discountAmount: number;
  shippingFee: number;
  depositAmount: number;
  totalAmount: number;
  itemCount: number;
  createdAt: string;
}

function CheckoutContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { dict, ui, locale, formatPrice, formatUsd } = useI18n();
  const isVi = locale === "vi";
  const settings = useSettings();
  const contact = useContactChannel();
  const voucherFromUrl = searchParams.get("voucher") || "";
  const {
    items,
    mergeTarget,
    clearMergeTarget,
    updateQuantity,
    updateNote,
    removeItem,
    clearCart,
  } = useCartStore();
  const summary = computeCartSummary(items);

  const [mergeableOrders, setMergeableOrders] = useState<MergeableOrderDTO[]>([]);
  const [checkoutMode, setCheckoutMode] = useState<"NEW" | "MERGE">("NEW");
  const [selectedMergeOrderId, setSelectedMergeOrderId] = useState<string>("");
  const [mergeNote, setMergeNote] = useState("");

  const [isFirstOrder, setIsFirstOrder] = useState(true);
  const [shippingMethod, setShippingMethod] = useState<
    "DELIVERY" | "BUS_CARGO"
  >("DELIVERY");
  const [shippingName, setShippingName] = useState("");
  const [shippingPhone, setShippingPhone] = useState("");
  const [zaloPhone, setZaloPhone] = useState("");
  const [shippingAddress, setShippingAddress] = useState("");
  const [note, setNote] = useState("");
  const [vouchers, setVouchers] = useState<VoucherDTO[]>([]);
  const [voucherCode, setVoucherCode] = useState(voucherFromUrl.toUpperCase());
  const [submitting, setSubmitting] = useState(false);
  const [orderSubmitted, setOrderSubmitted] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [error, setError] = useState("");
  const [expandedNoteIds, setExpandedNoteIds] = useState<Record<string, boolean>>({});
  const [allowBelowMinOrder, setAllowBelowMinOrder] = useState(false);
  const [userRole, setUserRole] = useState<string>("CUSTOMER");
  const [loyaltyTier, setLoyaltyTier] = useState<{
    key: string;
    name: string;
    discountPercent: number;
  } | null>(null);

  useEffect(() => {
    setHydrated(true);
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((data) => {
        if (data.user) {
          setShippingName(data.user.shippingName || data.user.fullName || "");
          setShippingPhone(data.user.shippingPhone || data.user.phone || "");
          setZaloPhone(data.user.zaloPhone || data.user.phone || "");
          setShippingAddress(data.user.address || "");
          setAllowBelowMinOrder(Boolean(data.user.allowBelowMinOrder));
          setUserRole(data.user.role || "CUSTOMER");
          if (data.loyaltyTier) {
            setLoyaltyTier(data.loyaltyTier);
          }
          if (data.user.defaultShippingMethod === "BUS_CARGO") {
            setShippingMethod("BUS_CARGO");
          }
          if (data.user.busCargoNote) {
            setNote(data.user.busCargoNote);
          }
        }
        setIsFirstOrder(Boolean(data.isFirstOrder));
      })
      .catch(() => {});

    fetch("/api/account/vouchers")
      .then((r) => (r.ok ? r.json() : { vouchers: [] }))
      .then((data) => setVouchers(data.vouchers || []))
      .catch(() => {});

    fetch("/api/orders/mergeable", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { orders: [] }))
      .then((data) => {
        const list: MergeableOrderDTO[] = data.orders || [];
        setMergeableOrders(list);
        if (list.length > 0) {
          const storeTarget = useCartStore.getState().mergeTarget;
          const matchedTarget = storeTarget
            ? list.find((o) => o.id === storeTarget.orderId)
            : null;
          setSelectedMergeOrderId(matchedTarget ? matchedTarget.id : list[0].id);
          setCheckoutMode("MERGE");
        } else {
          useCartStore.getState().clearMergeTarget();
        }
      })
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
  let isFreeshipApplied = false;
  let voucherWarning = "";
  if (voucherCode.trim()) {
    if (!matchedVoucher) {
      voucherWarning = isVi
        ? "Mã voucher không tồn tại hoặc đã hết hạn"
        : "Invalid or expired voucher code";
    } else if (summary.subtotal < matchedVoucher.minOrderValue) {
      voucherWarning = isVi
        ? `Cần đơn tối thiểu ${formatVnd(matchedVoucher.minOrderValue)} để áp dụng mã ${matchedVoucher.code}`
        : `Minimum order ${formatPrice(matchedVoucher.minOrderValue)} required for ${matchedVoucher.code}`;
    } else if (matchedVoucher.discountType === "FREESHIP") {
      isFreeshipApplied = true;
      voucherDiscount = 0;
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

  const selectedMergeOrder =
    checkoutMode === "MERGE"
      ? mergeableOrders.find((o) => o.id === selectedMergeOrderId) ||
        mergeableOrders[0] ||
        null
      : null;
  const isMergeMode = Boolean(selectedMergeOrder);

  const minOrderAmount = Math.max(0, settings.minOrderAmount ?? 2_000_000);
  const isBelowMinOrder =
    !isMergeMode &&
    !allowBelowMinOrder &&
    minOrderAmount > 0 &&
    summary.subtotal < minOrderAmount;
  const remainingToMinOrder = Math.max(0, minOrderAmount - summary.subtotal);

  const loyaltyDiscount =
    !isMergeMode && loyaltyTier && loyaltyTier.discountPercent > 0
      ? Math.round((summary.subtotal * loyaltyTier.discountPercent) / 100)
      : 0;
  const totalAmount = isMergeMode
    ? summary.subtotal
    : Math.max(0, summary.subtotal - loyaltyDiscount - voucherDiscount);
  const mergedNewTotal = selectedMergeOrder
    ? selectedMergeOrder.totalAmount + summary.subtotal
    : totalAmount;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0 || isBelowMinOrder) return;

    setSubmitting(true);
    setError("");
    try {
      const attr = getAttributionParams();
      const activeItems = items.filter((i) => i.stockQty > 0);
      if (activeItems.length === 0) {
        setError("Các sản phẩm trong giỏ vừa hết hàng, vui lòng kiểm tra lại giỏ hàng.");
        return;
      }

      if (isMergeMode && selectedMergeOrder) {
        const res = await fetch(`/api/orders/${selectedMergeOrder.id}/merge`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            note: mergeNote.trim(),
            items: activeItems.map((i) => ({
              variantId: i.variantId,
              quantity: i.quantity,
              note: i.note || "",
            })),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Không thể gộp sản phẩm vào đơn hiện tại");
          return;
        }
        setOrderSubmitted(true);
        clearCart();
        clearMergeTarget();
        router.push(`/orders/${selectedMergeOrder.id}?merged=1`);
        router.refresh();
        return;
      }

      const resolvedShippingPhone = (shippingPhone || zaloPhone).trim();
      const resolvedZaloPhone = (zaloPhone || shippingPhone).trim();
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shippingMethod,
          shippingName: shippingName.trim(),
          shippingPhone: resolvedShippingPhone,
          zaloPhone: resolvedZaloPhone,
          shippingAddress: shippingAddress.trim(),
          paymentMethod: "COD",
          contactChannel: contact.channel,
          countryCode: contact.geoCountry,
          orderLocale: locale,
          voucherCode:
            voucherDiscount > 0 || isFreeshipApplied
              ? voucherCode.trim().toUpperCase()
              : "",
          utmSource: attr.utmSource || attr.referrer || "",
          utmCampaign: attr.utmCampaign || "",
          note: note.trim(),
          items: activeItems.map((i) => ({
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

      firePixelEvent("Purchase", {
        value: data.order?.totalAmount ?? totalAmount,
        currency: "VND",
        content_ids: items.map((i) => i.sku),
      });
      setOrderSubmitted(true);
      clearCart();
      router.push(`/orders/${data.order.id}?created=1`);
      router.refresh();
    } catch {
      setError("Lỗi kết nối máy chủ khi gửi đơn");
    } finally {
      setSubmitting(false);
    }
  };

  if (!hydrated || orderSubmitted) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs font-medium text-slate-500">
        {orderSubmitted
          ? locale === "vi"
            ? "Đang chuyển tới trang xác nhận đơn hàng..."
            : "Redirecting to order confirmation..."
          : locale === "vi"
            ? "Đang tải thông tin giỏ hàng..."
            : "Loading your wholesale cart..."}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-10 text-center">
        <ShoppingCart className="mx-auto mb-3 h-10 w-10 text-slate-300" />
        <h1 className="text-lg font-bold text-slate-900">{ui.emptyCartTitle}</h1>
        <p className="mt-1 text-xs text-slate-500">
          {ui.emptyCartSub}
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-teal-800"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> {dict.cart.continueShopping.replace(/^←\s*/, "")}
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
            {isVi ? (
              <>
                Thông tin nhận hàng đã tự điền từ{" "}
                <Link href="/account" className="font-semibold text-teal-700 hover:underline">
                  hồ sơ tài khoản
                </Link>{" "}
                của bạn
              </>
            ) : (
              <>
                Shipping details auto-filled from your{" "}
                <Link href="/account" className="font-semibold text-teal-700 hover:underline">
                  {dict.nav.account}
                </Link>
              </>
            )}
          </p>
        </div>
        <Link
          href="/"
          className="text-xs font-semibold text-teal-700 hover:underline"
        >
          ← {dict.cart.continueShopping.replace(/^←\s*/, "")}
        </Link>
      </div>

      {/* Merge into Existing Open Order vs Create New Order */}
      {mergeableOrders.length > 0 && (
        <div className="rounded-2xl border-2 border-teal-200 bg-white p-4 shadow-xs sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Layers className="h-4 w-4 text-teal-700" />
              {isVi
                ? "Bạn đang có đơn hàng chờ xử lý — muốn gộp thêm hàng không?"
                : "You have an open order — merge these items into it?"}
            </div>
            {mergeTarget && (
              <span className="rounded-full bg-teal-100 px-2.5 py-0.5 text-[11px] font-bold text-teal-800">
                {isVi ? `Đang gộp vào ${mergeTarget.orderCode}` : `Merging into ${mergeTarget.orderCode}`}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setCheckoutMode("MERGE")}
              className={`rounded-xl border-2 p-3.5 text-left transition-colors ${
                checkoutMode === "MERGE"
                  ? "border-teal-700 bg-teal-50/70"
                  : "border-slate-200 bg-white hover:border-slate-300"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <PlusCircle className="h-4 w-4 text-teal-700" />
                  {isVi ? "Gộp vào đơn hiện tại" : "Merge into Existing Order"}
                </span>
                <span className="rounded bg-teal-700 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {isVi ? "Khuyên dùng" : "Recommended"}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-600">
                {isVi
                  ? "Cộng dồn sản phẩm vào đơn đang đợi, không cần đạt mức tối thiểu mới, giao chung 1 chuyến."
                  : "Combine items into your open order, no new minimum order required, ship together."}
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setCheckoutMode("NEW");
                clearMergeTarget();
              }}
              className={`rounded-xl border-2 p-3.5 text-left transition-colors ${
                checkoutMode === "NEW"
                  ? "border-teal-700 bg-teal-50/70"
                  : "border-slate-200 bg-white hover:border-slate-300"
              }`}
            >
              <div className="text-xs font-bold text-slate-900">
                {isVi ? "Tạo đơn hàng mới riêng biệt" : "Create Separate New Order"}
              </div>
              <p className="mt-1 text-[11px] text-slate-600">
                {isVi
                  ? "Tách thành mã đơn mới độc lập với địa chỉ hoặc ghi chú riêng."
                  : "Create a separate order code with independent shipping details."}
              </p>
            </button>
          </div>

          {checkoutMode === "MERGE" && (
            <div className="mt-3 rounded-xl border border-teal-200 bg-teal-50/50 p-3">
              <label className="mb-1.5 block text-[11px] font-bold text-teal-900">
                {isVi ? "Chọn đơn hàng cần gộp thêm:" : "Select target order to merge into:"}
              </label>
              <select
                value={selectedMergeOrder?.id || ""}
                onChange={(e) => setSelectedMergeOrderId(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-teal-300 bg-white px-3 py-2 text-xs font-bold text-slate-900 focus:border-teal-700 focus:outline-none"
              >
                {mergeableOrders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.orderCode} ·{" "}
                    {o.status === "CONFIRMED"
                      ? isVi
                        ? "Đã xác nhận (đợi đóng gói)"
                        : "Confirmed (awaiting packing)"
                      : isVi
                      ? "Chờ xác nhận"
                      : "Pending"}{" "}
                    · {o.itemCount} SKU · {formatPrice(o.totalAmount)}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {/* Direct Zalo / WhatsApp confirmation notice */}
      <div className="flex flex-wrap items-start gap-3 rounded-2xl border border-teal-200 bg-teal-50/70 px-5 py-3.5 text-xs text-teal-950">
        <MessageCircle className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
        <div className="space-y-0.5">
          <div className="font-bold">
            {contact.isWhatsApp
              ? locale === "vi"
                ? "Gửi đơn nhanh — Xác nhận trực tiếp qua WhatsApp"
                : "Fast Order Submission — Direct Confirmation via WhatsApp"
              : "Gửi đơn nhanh — Xác nhận trực tiếp qua Zalo"}
          </div>
          <p className="text-teal-800">
            {contact.isWhatsApp
              ? locale === "vi"
                ? `Sau khi gửi đơn, ${contact.adminName} (WhatsApp ${contact.adminPhone}) sẽ liên hệ trực tiếp qua WhatsApp để xác nhận đơn hàng và phí vận chuyển.`
                : `After submitting, ${contact.adminName} (WhatsApp ${contact.adminPhone}) will contact you directly on WhatsApp to confirm stock, shipping & payment.`
              : `Sau khi gửi đơn, ${contact.adminName} (Zalo ${contact.adminPhone}) sẽ liên hệ trực tiếp qua Zalo để xác nhận đơn hàng và phí vận chuyển.`}
          </p>
        </div>
      </div>

      <form
        id="checkout-form"
        onSubmit={handleSubmit}
        className="grid grid-cols-1 gap-5 pb-36 lg:grid-cols-12 lg:pb-0"
      >
        <div className="space-y-4 lg:col-span-7">
          {isMergeMode && selectedMergeOrder ? (
            <div className="rounded-2xl border border-teal-200 bg-white p-5">
              <h2 className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-900">
                <Layers className="h-4 w-4 text-teal-700" />
                {isVi
                  ? `1. Gộp thêm vào đơn ${selectedMergeOrder.orderCode}`
                  : `1. Merging into order ${selectedMergeOrder.orderCode}`}
              </h2>
              <p className="text-xs text-slate-600">
                {isVi
                  ? "Thông tin giao nhận và tiền cọc (nếu có) sẽ giữ nguyên theo đơn gốc. Sản phẩm trùng mã SKU sẽ tự động cộng dồn số lượng và áp bậc giá tốt hơn."
                  : "Shipping details and existing deposit remain unchanged. Matching SKUs will combine quantities automatically."}
              </p>
              <div className="mt-3">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {isVi ? "Ghi chú bổ sung cho lần gộp này (tùy chọn)" : "Additional merge note (optional)"}
                </label>
                <input
                  type="text"
                  value={mergeNote}
                  onChange={(e) => setMergeNote(e.target.value)}
                  placeholder={
                    isVi
                      ? "VD: Gộp thêm gấp giúp shop, gửi chung kiện hôm nay..."
                      : "e.g. Pack together with original order..."
                  }
                  className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          ) : (
            /* 1. Contact & Zalo */
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
              <Truck className="h-4 w-4 text-teal-700" />
              {contact.isWhatsApp
                ? locale === "vi"
                  ? "1. Thông tin liên hệ WhatsApp & Giao hàng"
                  : "1. WhatsApp Contact & Shipping Information"
                : "1. Thông tin liên hệ Zalo & Giao hàng"}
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
                {dict.cart.delivery}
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
                {dict.cart.busCargo}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {dict.cart.receiverName.replace(/\s*\*$/, "")} *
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
                  {isVi ? "Số điện thoại người nhận hàng *" : "Recipient Phone *"}
                </label>
                <input
                  type="tel"
                  required
                  value={shippingPhone}
                  onChange={(e) => setShippingPhone(e.target.value)}
                  placeholder={
                    isVi ? "SĐT shipper / chành xe gọi nhận hàng" : "Phone for delivery"
                  }
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-base font-semibold text-slate-900 focus:border-teal-600 focus:outline-none sm:text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-teal-800">
                  {contact.isWhatsApp
                    ? "WhatsApp Number (Order Chat) *"
                    : `${dict.cart.zaloPhone.replace(/\s*\*$/, "")} (chốt đơn) *`}
                </label>
                <input
                  type="tel"
                  required
                  value={zaloPhone}
                  onChange={(e) => setZaloPhone(e.target.value)}
                  placeholder={
                    contact.isWhatsApp
                      ? "+65 / +66 / +60..."
                      : "Số Zalo liên hệ chốt đơn"
                  }
                  className="min-h-[42px] w-full rounded-xl border border-teal-300 bg-teal-50/30 px-3 py-2 font-mono text-base font-semibold text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none sm:text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {shippingMethod === "BUS_CARGO" && isVi
                    ? "Tên chành xe & địa chỉ gửi hàng *"
                    : `${dict.cart.address.replace(/\s*\*$/, "")} *`}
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
                  placeholder={
                    isVi
                      ? "Ghi chú đơn (chành xe, giờ nhận hàng, yêu cầu đặc biệt...)"
                      : "Order notes (forwarder, delivery hours, special instructions...)"
                  }
                  className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          </div>
          )}

          {/* 2. Quick Inline Item Review */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="mb-3 text-sm font-bold text-slate-900">
              2. {dict.cart.step3Items.replace(/^\d+\.\s*/, "")} ({summary.skuCount} {ui.variantsUnit} ·{" "}
              {summary.totalUnits} {ui.pcsUnit})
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
                              {formatPrice(eff)}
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
                        <div className="min-w-[84px] text-right text-xs font-bold tabular-nums text-slate-900">
                          <div>{formatVnd(eff * item.quantity)}</div>
                          {formatUsd(eff * item.quantity) && (
                            <div className="text-[10px] font-semibold text-slate-500">
                              {formatUsd(eff * item.quantity)}
                            </div>
                          )}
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
                        placeholder={isVi ? "Ghi chú thêm cho phân loại này..." : "SKU note..."}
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
                        <StickyNote className="h-3 w-3" />
                        {isVi ? "+ Ghi chú riêng cho phân loại này" : "+ Add SKU note"}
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
            {/* Voucher Section (only for new orders) */}
            {!isMergeMode && (
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <Ticket className="h-4 w-4 text-teal-700" />
                {dict.cart.voucherLabel}
              </label>
              <input
                type="text"
                value={voucherCode}
                onChange={(e) => setVoucherCode(e.target.value.toUpperCase())}
                placeholder="CHAO50K, LYEPET100K..."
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
            )}

            <div className="space-y-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
              {isMergeMode && selectedMergeOrder ? (
                <>
                  <div className="flex justify-between">
                    <span>
                      {isVi
                        ? `Đơn hiện tại (${selectedMergeOrder.orderCode})`
                        : `Current order (${selectedMergeOrder.orderCode})`}
                    </span>
                    <span className="font-semibold tabular-nums text-slate-900">
                      {formatPrice(selectedMergeOrder.totalAmount)}
                    </span>
                  </div>
                  <div className="flex justify-between text-teal-800">
                    <span>
                      {isVi
                        ? `Hàng gộp thêm (+${summary.totalUnits} ${ui.pcsUnit})`
                        : `Items being added (+${summary.totalUnits} ${ui.pcsUnit})`}
                    </span>
                    <span className="font-bold tabular-nums">
                      +{formatPrice(summary.subtotal)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-slate-200 pt-2.5 text-base font-bold text-slate-900">
                    <span>{isVi ? "Tổng đơn mới dự kiến" : "New Estimated Total"}</span>
                    <span className="tabular-nums text-teal-700">
                      {formatPrice(mergedNewTotal)}
                    </span>
                  </div>
                </>
              ) : (
                <>
              <div className="flex justify-between">
                <span>
                  {dict.cart.subtotal} ({summary.totalUnits} {ui.pcsUnit})
                </span>
                <span className="font-semibold tabular-nums text-slate-900">
                  {formatPrice(summary.subtotal)}
                </span>
              </div>
              {loyaltyDiscount > 0 && loyaltyTier && (
                <div className="flex justify-between text-emerald-700">
                  <span>
                    {isVi
                      ? `Chiết khấu hạng ${loyaltyTier.name} (-${loyaltyTier.discountPercent}%)`
                      : `${loyaltyTier.name} Tier (-${loyaltyTier.discountPercent}%)`}
                  </span>
                  <span className="font-bold tabular-nums">
                    -{formatPrice(loyaltyDiscount)}
                  </span>
                </div>
              )}
              {voucherDiscount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>
                    {dict.cart.voucherDiscount} ({voucherCode})
                  </span>
                  <span className="font-bold tabular-nums">
                    -{formatPrice(voucherDiscount)}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span>{dict.cart.shipping}</span>
                {isFreeshipApplied ? (
                  <span className="font-bold text-emerald-700">
                    {isVi
                      ? `Miễn phí vận chuyển (${voucherCode})`
                      : `Free shipping (${voucherCode})`}
                  </span>
                ) : (
                  <span className="font-medium text-teal-700">
                    {contact.isWhatsApp
                      ? isVi
                        ? "Báo theo thực tế qua WhatsApp"
                        : "Quoted via WhatsApp"
                      : dict.cart.shippingByZalo}
                  </span>
                )}
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2.5 text-base font-bold text-slate-900">
                <span>{dict.cart.estimatedTotal}</span>
                <span className="tabular-nums text-teal-700">
                  {formatPrice(totalAmount)}
                </span>
              </div>
                </>
              )}
              {!isVi && (
                <p className="text-[10px] leading-snug text-slate-400">
                  {ui.usdApproxNote}
                </p>
              )}
            </div>

            {isBelowMinOrder && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                <div className="font-bold">
                  {ui.minOrderLabel}: {formatPrice(minOrderAmount)}
                </div>
                <p className="mt-0.5 text-[11px] leading-relaxed">
                  {ui.minOrderNeedMore}{" "}
                  <strong>{formatPrice(remainingToMinOrder)}</strong>
                </p>
              </div>
            )}

            <p className="rounded-xl border border-teal-100 bg-teal-50/60 p-3 text-[11px] leading-relaxed text-teal-900">
              {contact.isWhatsApp ? (
                <>
                  All order confirmations &amp; payments are handled directly via{" "}
                  <strong>
                    WhatsApp {contact.adminName} ({contact.adminPhone})
                  </strong>{" "}
                  — no QR bank transfer required on web.
                </>
              ) : (
                <>
                  Mọi giao dịch chốt đơn &amp; thanh toán được xử lý trực tiếp qua Zalo{" "}
                  <strong>
                    {contact.adminName} ({contact.adminPhone})
                  </strong>{" "}
                  — không cần chuyển khoản QR trên web.
                </>
              )}
            </p>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || isBelowMinOrder}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
            >
              <CheckCircle2 className="h-4 w-4" />
              {submitting
                ? isMergeMode
                  ? isVi
                    ? "Đang gộp vào đơn..."
                    : "Merging into order..."
                  : dict.cart.placingOrder
                : isMergeMode && selectedMergeOrder
                  ? isVi
                    ? `Gộp thêm vào đơn ${selectedMergeOrder.orderCode}`
                    : `Merge into ${selectedMergeOrder.orderCode}`
                  : isBelowMinOrder
                    ? `${ui.minOrderBtnBlocked}: +${formatPrice(remainingToMinOrder)}`
                    : dict.cart.placeOrderBtn}
            </button>
          </div>
        </aside>
      </form>

      {/* Mobile Sticky Checkout Bar */}
      <div className="fixed inset-x-0 bottom-[64px] z-30 border-t border-slate-200 bg-white/95 px-4 py-2.5 shadow-[0_-4px_16px_rgba(15,23,42,0.08)] backdrop-blur-md lg:hidden">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[10px] font-medium text-slate-500">
              {isMergeMode
                ? isVi
                  ? `Tổng đơn mới (+${summary.totalUnits} ${ui.pcsUnit})`
                  : `New Total (+${summary.totalUnits} ${ui.pcsUnit})`
                : `${dict.cart.estimatedTotal} (${summary.totalUnits} ${ui.pcsUnit})`}
            </div>
            <div className="truncate text-base font-bold tabular-nums text-teal-700">
              {formatPrice(isMergeMode ? mergedNewTotal : totalAmount)}
            </div>
          </div>
          <button
            type="submit"
            form="checkout-form"
            disabled={submitting || isBelowMinOrder}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
          >
            <CheckCircle2 className="h-4 w-4" />
            {submitting
              ? dict.cart.placingOrder
              : isMergeMode && selectedMergeOrder
                ? isVi
                  ? `Gộp vào ${selectedMergeOrder.orderCode}`
                  : `Merge ${selectedMergeOrder.orderCode}`
                : isBelowMinOrder
                  ? `+${formatPrice(remainingToMinOrder)}`
                  : dict.cart.placeOrderBtn}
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
          ...
        </div>
      }
    >
      <CheckoutContent />
    </Suspense>
  );
}
