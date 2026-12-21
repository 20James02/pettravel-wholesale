"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  Copy,
  Check,
  Printer,
  RotateCcw,
  XCircle,
  Truck,
  CreditCard,
  Clock,
  ArrowLeft,
  QrCode,
  Send,
  FileText,
  Download,
  ExternalLink,
  ShieldCheck,
  MessageCircle,
  PlusCircle,
} from "lucide-react";
import { InvoiceRequestModal } from "@/components/InvoiceRequestModal";
import { useSettings } from "@/components/SettingsProvider";
import { useI18n } from "@/components/I18nProvider";
import { useContactChannel } from "@/components/ContactChannelProvider";
import { buildOrderContactUrl } from "@/lib/contact-channel";
import { groupOrderItems } from "@/lib/order-grouping";
import {
  BANK_INFO,
  ORDER_STATUS_META,
  ORDER_STEPS,
  PAYMENT_STATUS_META,
  buildVietQrUrl,
  getStepIndex,
  parseTimeline,
  type OrderStatus,
  type PaymentStatus,
} from "@/lib/order-workflow";
import { formatDateTimeVN, formatVnd } from "@/lib/text";
import { useCartStore } from "@/store/cart-store";

interface OrderDetail {
  id: string;
  orderCode: string;
  status: OrderStatus;
  paymentMethod: "DEPOSIT_300K" | "BANK_TRANSFER" | "COD";
  paymentStatus: PaymentStatus;
  paymentReference: string;
  isFirstOrder: boolean;
  shippingMethod: "DELIVERY" | "BUS_CARGO";
  shippingName: string;
  shippingPhone: string;
  zaloPhone: string;
  shippingAddress: string;
  trackingNote: string;
  note: string;
  subtotal: number;
  discountAmount: number;
  voucherCode?: string | null;
  shippingFee: number;
  depositAmount: number;
  codAmount: number;
  totalAmount: number;
  timelineJson: string;
  shippingConfirmedByAdmin?: boolean;
  adminConfirmedAt?: string | null;
  invoiceStatus?:
    | "NONE"
    | "REQUESTED"
    | "DRAFT_SENT"
    | "CUSTOMER_CONFIRMED"
    | "CUSTOMER_REJECTED"
    | "ISSUED";
  invoiceRequestedAt?: string | null;
  invoiceBusinessName?: string;
  invoiceTaxCode?: string;
  invoiceTaxAddress?: string;
  invoiceEmail?: string;
  invoiceNumber?: string;
  invoiceDraftFileName?: string;
  invoiceDraftNote?: string;
  invoiceDraftSentAt?: string | null;
  invoiceConfirmedAt?: string | null;
  invoiceRejectReason?: string;
  invoiceRejectedAt?: string | null;
  invoiceFileName?: string;
  invoiceIssuedAt?: string | null;
  countryCode?: string;
  contactChannel?: string;
  orderLocale?: string;
  createdAt: string;
  user?: {
    shopName: string;
    fullName: string;
    phone: string;
    email?: string;
    businessType?: "HOUSEHOLD" | "COMPANY" | "INDIVIDUAL";
    businessName?: string;
    taxCode?: string;
    taxAddress?: string;
    invoiceEmail?: string;
  };
  items: Array<{
    id: string;
    sku: string;
    productName: string;
    variantName: string;
    imageUrl?: string;
    packUnit: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    note: string;
  }>;
}

export default function OrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const searchParams = useSearchParams();
  const isJustCreated = searchParams.get("created") === "1";
  const isJustMerged = searchParams.get("merged") === "1";
  const { addManyItems, openCart, setMergeTarget } = useCartStore();
  const settings = useSettings();
  const contact = useContactChannel();
  const { locale, dict, ui, formatPrice, formatUsd } = useI18n();
  const isVi = locale === "vi";
  const cleanAdminZalo = settings.zaloPhone.replace(/\D/g, "") || "0868247625";

  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [zaloCopied, setZaloCopied] = useState(false);
  const [error, setError] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [paymentRef, setPaymentRef] = useState("");
  const [busyAction, setBusyAction] = useState(false);
  const [actionMsg, setActionMsg] = useState("");
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  // Customer Draft Invoice Confirmation / Rejection Popups
  const [showConfirmDraftPopup, setShowConfirmDraftPopup] = useState(false);
  const [showRejectDraftPopup, setShowRejectDraftPopup] = useState(false);
  const [showRejectFinalConfirm, setShowRejectFinalConfirm] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [draftActionBusy, setDraftActionBusy] = useState(false);
  const [draftActionErr, setDraftActionErr] = useState("");

  const handleDraftDecision = async (action: "CONFIRM" | "REJECT") => {
    setDraftActionBusy(true);
    setDraftActionErr("");
    try {
      const res = await fetch(`/api/orders/${id}/invoice-confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          action === "CONFIRM"
            ? { action: "CONFIRM" }
            : { action: "REJECT", reason: rejectReason.trim() }
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        setDraftActionErr(data.error || "Không thể gửi phản hồi bản nháp");
        return;
      }
      setActionMsg(data.message || "Đã gửi phản hồi hóa đơn!");
      setShowConfirmDraftPopup(false);
      setShowRejectDraftPopup(false);
      setShowRejectFinalConfirm(false);
      setRejectReason("");
      await fetchOrder();
    } catch {
      setDraftActionErr("Lỗi kết nối máy chủ");
    } finally {
      setDraftActionBusy(false);
    }
  };

  const fetchOrder = async () => {
    try {
      const res = await fetch(`/api/orders/${id}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không tìm thấy đơn hàng");
        return;
      }
      setOrder(data.order);
      setPaymentRef(data.order.paymentReference || "");
    } catch {
      setError("Lỗi kết nối máy chủ");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrder();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, locale]);

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const handleMarkTransferred = async () => {
    setBusyAction(true);
    setActionMsg("");
    try {
      const res = await fetch(`/api/orders/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "MARK_TRANSFERRED",
          paymentReference: paymentRef.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionMsg(data.error || "Không thể gửi xác nhận chuyển khoản");
        return;
      }
      setOrder(data.order);
      setActionMsg("Đã gửi thông báo chuyển khoản! Kế toán sẽ sớm đối soát.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleCancelOrder = async () => {
    if (
      !window.confirm(
        isVi
          ? "Bạn chắc chắn muốn hủy đơn hàng này? Tồn kho sẽ được hoàn lại tự động."
          : "Cancel this order? Reserved stock will be restored automatically."
      )
    ) {
      return;
    }
    setBusyAction(true);
    setActionMsg("");
    try {
      const res = await fetch(`/api/orders/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "CANCEL" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionMsg(data.error || "Không thể hủy đơn hàng");
        return;
      }
      setOrder(data.order);
      setActionMsg("Đã hủy đơn hàng và hoàn lại tồn kho.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleReorder = async () => {
    if (busyAction) return;
    setBusyAction(true);
    setError("");
    try {
      const res = await fetch(`/api/orders/${id}/reorder`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Không thể đặt lại đơn hàng");
        return;
      }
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
        if (data.skipped?.length > 0) {
          setActionMsg(
            `Đã thêm ${data.items.length} mẫu vào giỏ (bỏ qua ${data.skipped.length} mẫu tạm hết hàng).`
          );
        }
        openCart();
      } else {
        setError(
          locale === "vi"
            ? "Các mã SKU trong đơn này hiện đang tạm hết hàng."
            : "All SKUs in this order are currently out of stock."
        );
      }
    } catch {
      setError("Lỗi kết nối máy chủ khi đặt lại đơn hàng.");
    } finally {
      setBusyAction(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
        {ui.searchingStatus}
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-10 text-center">
        <p className="text-sm font-bold text-rose-700">
          {error || (isVi ? "Không tìm thấy đơn hàng" : "Order not found")}
        </p>
        <Link
          href="/orders"
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> {dict.nav.orders}
        </Link>
      </div>
    );
  }

  const statusMeta = ORDER_STATUS_META[order.status] || ORDER_STATUS_META.PENDING;
  const EN_STATUS_BADGE: Record<OrderStatus, string> = {
    PENDING: isOrderWhatsAppLocal(order.contactChannel, contact.isWhatsApp)
      ? "Awaiting WhatsApp Confirmation"
      : "Awaiting Zalo Confirmation",
    CONFIRMED: "Confirmed",
    PACKING: "Packing",
    SHIPPED: "Shipped",
    COMPLETED: "Completed",
    CANCELLED: "Cancelled",
  };
  function isOrderWhatsAppLocal(ch?: string, fallbackWa?: boolean) {
    return ch === "WHATSAPP" || Boolean(fallbackWa);
  }
  const currentStepIdx = getStepIndex(order.status);
  const timeline = parseTimeline(order.timelineJson);
  const effectiveOrderChannel: "ZALO" | "WHATSAPP" =
    order.contactChannel === "WHATSAPP" || contact.isWhatsApp
      ? "WHATSAPP"
      : "ZALO";
  const isOrderWhatsApp = effectiveOrderChannel === "WHATSAPP";
  const directContactPhone = isOrderWhatsApp
    ? settings.whatsappPhone?.trim() || contact.adminPhone
    : settings.zaloPhone;
  const directContactName = isOrderWhatsApp
    ? settings.whatsappName?.trim() || contact.adminName
    : settings.zaloName;
  const directContactUrl = buildOrderContactUrl({
    channel: effectiveOrderChannel,
    phone: directContactPhone,
    orderCode: order.orderCode,
    orderLocale: locale !== "vi" ? locale : order.orderLocale || (isOrderWhatsApp ? "en" : "vi"),
    totalFormatted: formatPrice(order.totalAmount),
  });
  const directGroupUrl = isOrderWhatsApp
    ? (settings.whatsappGroupUrl || "").trim()
    : (settings.zaloGroupUrl || "").trim();

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/orders"
            className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:border-teal-600 hover:text-teal-700"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-mono text-lg font-bold text-slate-900">
                {order.orderCode}
              </h1>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${statusMeta.badgeClass}`}
              >
                {isVi
                  ? isOrderWhatsApp && order.status === "PENDING"
                    ? "Chờ WhatsApp chốt đơn"
                    : statusMeta.label
                  : EN_STATUS_BADGE[order.status] || statusMeta.label}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {locale === "vi" ? "Đặt lúc" : "Placed on"}{" "}
              {new Date(order.createdAt).toLocaleString(
                locale === "vi" ? "vi-VN" : "en-US"
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {(order.status === "PENDING" || order.status === "CONFIRMED") &&
            order.invoiceStatus !== "DRAFT_SENT" &&
            order.invoiceStatus !== "CUSTOMER_CONFIRMED" &&
            order.invoiceStatus !== "ISSUED" && (
              <button
                type="button"
                onClick={() => {
                  setMergeTarget({
                    orderId: order.id,
                    orderCode: order.orderCode,
                  });
                  router.push("/");
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-amber-700"
              >
                <PlusCircle className="h-3.5 w-3.5" />
                {isVi ? "Đặt thêm vào đơn này" : "Add More to Order"}
              </button>
            )}
          <Link
            href={`/orders/${order.id}/bill`}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
              order.status === "COMPLETED"
                ? "bg-emerald-700 text-white shadow-xs hover:bg-emerald-800"
                : "border border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100"
            }`}
          >
            <Printer className="h-3.5 w-3.5" />
            {locale === "vi" ? "Xuất Bill Đối Chiếu" : "Export Bill"}
          </Link>
          <button
            type="button"
            onClick={handleReorder}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />{" "}
            {locale === "vi" ? "Đặt lại 1-Click" : "1-Click Reorder"}
          </button>
          {order.status === "PENDING" && (
            <button
              type="button"
              disabled={busyAction}
              onClick={handleCancelOrder}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
            >
              <XCircle className="h-3.5 w-3.5" />{" "}
              {locale === "vi" ? "Hủy đơn" : "Cancel Order"}
            </button>
          )}
        </div>
      </div>

      {/* Merged Success Banner */}
      {isJustMerged && (
        <div className="flex items-start gap-3 rounded-2xl border border-teal-200 bg-teal-50 px-5 py-4 text-teal-950">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
          <div className="text-xs leading-relaxed">
            <div className="text-sm font-bold">
              {isVi
                ? `Đã gộp thêm sản phẩm vào đơn ${order.orderCode} thành công!`
                : `Items merged into order ${order.orderCode} successfully!`}
            </div>
            <p className="mt-0.5 text-teal-800">
              {isVi
                ? "Tồn kho và tổng tiền đơn hàng đã được cập nhật tự động. Admin đã nhận thông báo về các sản phẩm bạn vừa bổ sung."
                : "Inventory and order total have been updated automatically. Admin has been notified of your added items."}
            </p>
          </div>
        </div>
      )}

      {/* Created Success Banner */}
      {isJustCreated && (
        <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-emerald-950">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
          <div className="text-xs leading-relaxed">
            <div className="text-sm font-bold">
              {isOrderWhatsApp ? (
                <>
                  Order submitted successfully! {directContactName} will contact you via WhatsApp{" "}
                  <span className="font-mono underline">{directContactPhone}</span> to confirm your order.
                </>
              ) : (
                <>
                  Gửi đơn hàng thành công! {directContactName} sẽ sớm liên hệ qua Zalo{" "}
                  <span className="font-mono underline">{directContactPhone}</span> để chốt đơn.
                </>
              )}
            </div>
            <p className="mt-0.5 text-emerald-800">
              {isOrderWhatsApp
                ? "Our team will confirm stock, shipping fees, and payment directly with you via WhatsApp."
                : "Admin sẽ xác nhận màu sắc, phí vận chuyển và chốt đơn trực tiếp với bạn qua Zalo. Bạn có thể trao đổi thêm/bớt sản phẩm trực tiếp trên đơn này khi nhắn Zalo."}
            </p>
          </div>
        </div>
      )}

      {actionMsg && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs font-semibold text-teal-900">
          {actionMsg}
        </div>
      )}

      {/* Next-Step Action Banner for Newcomers */}
      {order.status !== "CANCELLED" && (() => {
        const nextStep =
          order.invoiceStatus === "DRAFT_SENT"
            ? {
                tone: "border-blue-300 bg-blue-50/90 text-blue-950",
                badge: isVi ? "Cần xác nhận HĐĐT" : "Confirm Draft Invoice",
                badgeClass: "bg-blue-700 text-white",
                title: isVi
                  ? "Admin đã gửi bản nháp Hóa đơn điện tử — Vui lòng kiểm tra & xác nhận"
                  : "Draft E-Invoice Ready — Please Review & Confirm",
                desc: isVi
                  ? "Kéo xuống mục Hóa đơn điện tử để xem file PDF nháp. Nếu đúng thông tin hãy bấm Xác nhận để Admin xuất hóa đơn chính thức."
                  : "Review the draft PDF in the E-Invoice card below and click Confirm to issue the official VAT invoice.",
              }
            : order.status === "PENDING"
            ? {
                tone: isOrderWhatsApp
                  ? "border-emerald-200 bg-emerald-50/80 text-emerald-950"
                  : "border-teal-200 bg-teal-50/80 text-teal-950",
                badge: isOrderWhatsApp ? "WhatsApp Confirmation" : "Giao dịch qua Zalo",
                badgeClass: isOrderWhatsApp
                  ? "bg-emerald-700 text-white"
                  : "bg-teal-700 text-white",
                title: isOrderWhatsApp
                  ? "All order confirmations & payments are handled directly via WhatsApp"
                  : "Mọi giao dịch chốt đơn & thanh toán được xử lý trực tiếp qua Zalo",
                desc: isOrderWhatsApp
                  ? `Admin ${directContactName} (WhatsApp ${directContactPhone}) will contact you directly to confirm stock, shipping & payment.`
                  : `Admin ${directContactName} (Zalo ${directContactPhone}) sẽ liên hệ trực tiếp để xác nhận tồn kho, báo phí vận chuyển và hướng dẫn thanh toán.`,
              }
            : order.status === "CONFIRMED" || order.status === "PACKING"
            ? {
                tone: "border-teal-200 bg-teal-50/70 text-teal-950",
                badge: isVi ? "Đang xử lý tại kho" : "Warehouse Packing",
                badgeClass: "bg-teal-700 text-white",
                title: isVi
                  ? "Đơn hàng đã được chốt — Kho đang soạn & đóng gói"
                  : "Order Confirmed — Warehouse is Preparing Shipment",
                desc: order.trackingNote
                  ? `${isVi ? "Ghi chú vận chuyển" : "Tracking"}: ${order.trackingNote}`
                  : isVi
                    ? "Mã vận đơn / thông tin chành xe sẽ được cập nhật ngay khi bàn giao vận chuyển."
                    : "Tracking / forwarder details will be updated once dispatched.",
              }
            : order.status === "SHIPPED"
            ? {
                tone: "border-emerald-200 bg-emerald-50/80 text-emerald-950",
                badge: isVi ? "Đang giao hàng" : "In Transit",
                badgeClass: "bg-emerald-700 text-white",
                title: isVi
                  ? "Đơn hàng đang trên đường giao đến bạn"
                  : "Your Wholesale Order is On the Way",
                desc: order.trackingNote
                  ? `${isVi ? "Thông tin vận chuyển" : "Tracking"}: ${order.trackingNote}`
                  : isVi
                    ? "Vui lòng chú ý điện thoại khi nhà xe / đơn vị vận chuyển liên hệ."
                    : "Please watch for carrier / forwarder delivery notifications.",
              }
            : {
                tone: "border-emerald-200 bg-emerald-50/70 text-emerald-950",
                badge: isVi ? "Hoàn thành" : "Completed",
                badgeClass: "bg-emerald-700 text-white",
                title: isVi ? "Đơn hàng đã hoàn thành!" : "Order Completed!",
                desc: isVi
                  ? "Cảm ơn đại lý đã nhập hàng tại LyePet WholeSale. Bạn có thể yêu cầu xuất Hóa đơn điện tử hoặc bấm Đặt lại 1-Click bất cứ lúc nào."
                  : "Thank you for partnering with LyePet WholeSale. You can request an E-Invoice or use 1-Click Reorder anytime.",
              };

        return (
          <div
            className={`flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between print:hidden ${nextStep.tone}`}
          >
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${nextStep.badgeClass}`}
                >
                  {nextStep.badge}
                </span>
                <span className="text-xs font-bold">{nextStep.title}</span>
              </div>
              <p className="text-[11px] leading-relaxed opacity-85">
                {nextStep.desc}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const msg = isOrderWhatsApp
                  ? `Hello LyePet WholeSale, I need confirmation for order ${order.orderCode} (Total ${formatPrice(order.totalAmount)}).`
                  : `Xin chào LyePet WholeSale, shop cần hỗ trợ/xác nhận đơn hàng ${order.orderCode} (Tổng ${formatVnd(order.totalAmount)}).`;
                navigator.clipboard.writeText(msg).catch(() => {});
                setZaloCopied(true);
                setTimeout(() => setZaloCopied(false), 2500);
                window.open(directContactUrl, "_blank", "noopener,noreferrer");
              }}
              className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-bold text-white shadow-xs transition-colors ${
                isOrderWhatsApp
                  ? "bg-emerald-600 hover:bg-emerald-700"
                  : "bg-blue-600 hover:bg-blue-700"
              }`}
            >
              {zaloCopied ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  {isOrderWhatsApp
                    ? "Copied & Opening WhatsApp"
                    : "Đã copy mã đơn & mở Zalo"}
                </>
              ) : (
                <>
                  <MessageCircle className="h-3.5 w-3.5" />
                  {isOrderWhatsApp
                    ? "Copy Order & Chat WhatsApp"
                    : "Copy mã đơn & Nhắn Zalo Admin"}
                </>
              )}
            </button>
          </div>
        );
      })()}

      {/* 5-Step Order Progress Stepper */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            {locale === "vi" ? "Tiến trình xử lý đơn hàng" : "Order Fulfillment Progress"}
          </h2>
          {order.status === "CANCELLED" && (
            <span className="text-xs font-bold text-rose-600">
              {locale === "vi"
                ? "Đơn hàng đã bị hủy — tồn kho đã được hoàn lại"
                : "Order cancelled — stock has been restored"}
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-5">
          {ORDER_STEPS.map((s, idx) => {
            const EN_STEP_LABELS: Record<string, { label: string; desc: string }> = {
              PENDING: {
                label: "Order Submitted",
                desc: isOrderWhatsApp
                  ? "Admin will confirm via WhatsApp"
                  : "Admin will confirm via Zalo",
              },
              CONFIRMED: {
                label: "Confirmed & Deposit",
                desc: isOrderWhatsApp
                  ? "Confirmed via WhatsApp"
                  : "Confirmed via Zalo",
              },
              PACKING: {
                label: "Packing",
                desc: "Warehouse is preparing colors & sizes",
              },
              SHIPPED: {
                label: "Shipped",
                desc: "Handed over to carrier / cargo",
              },
              COMPLETED: {
                label: "Completed",
                desc: "Dealer received full shipment",
              },
            };
            const isDone =
              order.status !== "CANCELLED" && currentStepIdx >= idx;
            const isCurrent =
              order.status !== "CANCELLED" && currentStepIdx === idx;
            const stepLabel =
              locale === "vi"
                ? s.label.replace(/^\d+\.\s*/, "")
                : EN_STEP_LABELS[s.key]?.label || s.label.replace(/^\d+\.\s*/, "");
            const stepDesc =
              locale === "vi"
                ? isOrderWhatsApp
                  ? s.shortDesc.replace(/Zalo/gi, "WhatsApp")
                  : s.shortDesc
                : EN_STEP_LABELS[s.key]?.desc || s.shortDesc;

            return (
              <div
                key={s.key}
                className={`rounded-xl border p-3 transition-colors ${
                  isCurrent
                    ? "border-teal-700 bg-teal-50/70"
                    : isDone
                    ? "border-emerald-200 bg-emerald-50/40"
                    : "border-slate-200 bg-slate-50/40 opacity-65"
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                      isCurrent
                        ? "bg-teal-700 text-white"
                        : isDone
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {isDone && !isCurrent ? (
                      <Check className="h-3 w-3" />
                    ) : (
                      idx + 1
                    )}
                  </span>
                  <span className="text-xs font-bold text-slate-900">
                    {stepLabel}
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] leading-snug text-slate-500">
                  {stepDesc}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Direct Zalo / WhatsApp Payment & Confirmation Card (VietQR temporarily disabled) */}
      {order.status !== "CANCELLED" && order.status !== "COMPLETED" && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 text-xs print:hidden ${
            isOrderWhatsApp
              ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
              : "border-blue-200 bg-blue-50/70 text-blue-950"
          }`}
        >
          <div className="space-y-0.5">
            <div
              className={`font-bold ${
                isOrderWhatsApp ? "text-emerald-900" : "text-blue-900"
              }`}
            >
              {isOrderWhatsApp
                ? `Confirm & Pay directly via WhatsApp (${directContactPhone})`
                : `Thanh toán & xác nhận giao dịch trực tiếp qua Zalo (${directContactPhone})`}
            </div>
            <p
              className={`text-[11px] ${
                isOrderWhatsApp ? "text-emerald-800/90" : "text-blue-800/90"
              }`}
            >
              {isOrderWhatsApp ? (
                <>
                  All order confirmations, shipping quotes &amp; payments are processed directly via WhatsApp <b>{directContactName}</b>.
                </>
              ) : (
                <>
                  Hệ thống tạm tắt chuyển khoản VietQR trên web. Mọi giao dịch chốt đơn, cọc/thanh toán và phí chành xe được xử lý trực tiếp qua Zalo <b>{directContactName}</b>.
                </>
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => copyText("orderCode", order.orderCode)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-800 hover:bg-slate-50"
            >
              {copiedKey === "orderCode" ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />{" "}
                  {isOrderWhatsApp ? `Copied ${order.orderCode}` : `Đã copy ${order.orderCode}`}
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />{" "}
                  {isOrderWhatsApp ? "Copy Order Code" : "Copy mã đơn"}
                </>
              )}
            </button>
            <a
              href={directContactUrl}
              target="_blank"
              rel="noreferrer"
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold text-white shadow-xs ${
                isOrderWhatsApp
                  ? "bg-emerald-600 hover:bg-emerald-700"
                  : "bg-blue-600 hover:bg-blue-700"
              }`}
            >
              <MessageCircle className="h-3.5 w-3.5" />
              {isOrderWhatsApp ? "Chat WhatsApp Now" : "Nhắn Zalo chốt đơn ngay"}
            </a>
            {directGroupUrl && (
              <a
                href={directGroupUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-teal-300 bg-white px-3 text-xs font-bold text-teal-800 hover:bg-teal-50"
              >
                {isOrderWhatsApp ? "WhatsApp Group" : "Nhóm sỉ Zalo"}
              </a>
            )}
          </div>
        </div>
      )}

      {/* Order Items & Shipping + Timeline */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-4 py-3 text-xs font-bold uppercase tracking-wide text-slate-600 sm:px-5">
              <span>
                {isVi
                  ? `Chi tiết hàng đặt (${order.items.length} phân loại · ${order.items.reduce((s, i) => s + i.quantity, 0)} SP)`
                  : `Ordered Items (${order.items.length} variants · ${order.items.reduce((s, i) => s + i.quantity, 0)} pcs)`}
              </span>
            </div>
            <div className="divide-y divide-slate-200">
              {groupOrderItems(order.items).map((catGroup) => (
                <div key={catGroup.categoryKey}>
                  <div className="flex items-center justify-between bg-slate-100/80 px-4 py-2 text-[11px] font-extrabold uppercase tracking-wide text-slate-700 sm:px-5">
                    <span>{catGroup.categoryName}</span>
                    <span className="tabular-nums text-teal-800">
                      {catGroup.productCount} {isVi ? "mẫu" : "styles"} ·{" "}
                      {catGroup.totalQty} {isVi ? "SP" : "pcs"}
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100 px-3 sm:px-5">
                    {catGroup.products.map((prodGroup) => (
                      <div key={prodGroup.groupKey} className="py-3">
                        {/* Product Header */}
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 items-start gap-2.5">
                            {prodGroup.productImageUrl ? (
                              <img
                                src={prodGroup.productImageUrl}
                                alt={prodGroup.productName}
                                className="h-12 w-12 shrink-0 rounded-xl border border-slate-200 bg-slate-50 object-cover"
                              />
                            ) : (
                              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 font-mono text-[10px] font-bold text-slate-400">
                                {(prodGroup.productCode || "SP").slice(0, 4)}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {prodGroup.productCode && (
                                  <span className="rounded bg-teal-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-teal-800 ring-1 ring-teal-200/70">
                                    {prodGroup.productCode}
                                  </span>
                                )}
                                <span className="text-xs font-bold text-slate-900 sm:text-sm">
                                  {prodGroup.productName}
                                </span>
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                                <span className="rounded-full bg-slate-100 px-2 py-0.5 font-bold text-slate-700">
                                  {isVi ? "Tổng SL" : "Total"}: {prodGroup.totalQty}{" "}
                                  {prodGroup.items[0]?.packUnit || (isVi ? "Cái" : "pcs")}
                                </span>
                                <span>
                                  ({prodGroup.items.length}{" "}
                                  {isVi ? "phân loại" : "variants"})
                                </span>
                              </div>
                            </div>
                          </div>
                          <div className="shrink-0 text-right tabular-nums">
                            <div className="text-xs font-extrabold text-teal-800 sm:text-sm">
                              {formatVnd(prodGroup.totalAmount)}
                            </div>
                            {formatUsd(prodGroup.totalAmount) && (
                              <div className="text-[10px] font-semibold text-slate-500">
                                {formatUsd(prodGroup.totalAmount)}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Variants under this product (in exact variant order) */}
                        <div className="mt-2.5 space-y-1.5 rounded-xl border border-slate-100 bg-slate-50/70 p-2 sm:ml-14">
                          {prodGroup.items.map((item) => (
                            <div
                              key={item.id}
                              className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 text-xs shadow-2xs ring-1 ring-slate-100"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-mono text-[10px] font-bold text-slate-500">
                                    {item.sku}
                                  </span>
                                  <span className="font-semibold text-slate-800">
                                    {item.variantName || (isVi ? "Mặc định" : "Standard")}
                                  </span>
                                </div>
                                {item.note && (
                                  <div className="mt-0.5 text-[10.5px] italic text-teal-700">
                                    {isVi ? "Ghi chú" : "Note"}: {item.note}
                                  </div>
                                )}
                              </div>
                              <div className="shrink-0 text-right tabular-nums">
                                <div className="flex items-center justify-end gap-1.5">
                                  <span className="rounded-md bg-teal-50 px-1.5 py-0.5 text-[11px] font-extrabold text-teal-800">
                                    × {item.quantity}
                                  </span>
                                  <span className="text-[11px] text-slate-500">
                                    {formatPrice(item.unitPrice)}
                                  </span>
                                </div>
                                <div className="mt-0.5 text-[11px] font-bold text-slate-900">
                                  {formatVnd(item.lineTotal)}
                                </div>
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
            <div className="space-y-1.5 border-t border-slate-200 bg-slate-50 px-5 py-4 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>{dict.cart.subtotal}</span>
                <span className="font-semibold tabular-nums text-slate-900">
                  {formatPrice(order.subtotal)}
                </span>
              </div>
              {order.discountAmount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>
                    {dict.cart.voucherDiscount}
                    {order.voucherCode ? ` (${order.voucherCode})` : ""}
                  </span>
                  <span className="font-bold tabular-nums">
                    -{formatPrice(order.discountAmount)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>{dict.cart.shipping}</span>
                <span className="font-semibold tabular-nums text-slate-900">
                  {order.shippingFee > 0
                    ? formatPrice(order.shippingFee)
                    : order.subtotal >= settings.freeshipThreshold
                      ? isVi
                        ? `Miễn phí (Đơn ≥ ${formatVnd(settings.freeshipThreshold)})`
                        : `Free (Orders ≥ ${formatPrice(settings.freeshipThreshold)})`
                      : order.shippingConfirmedByAdmin
                        ? isVi
                          ? "Miễn phí (Admin chốt)"
                          : "Free (Confirmed by Admin)"
                        : isOrderWhatsApp
                          ? isVi
                            ? "Báo theo thực tế qua WhatsApp"
                            : "Quoted via WhatsApp"
                          : dict.cart.shippingByZalo}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-900">
                <span>{dict.cart.estimatedTotal}</span>
                <span className="tabular-nums text-teal-700">
                  {formatPrice(order.totalAmount)}
                </span>
              </div>
              {!isVi && (
                <p className="pt-1 text-[10px] leading-snug text-slate-400">
                  {ui.usdApproxNote}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Right: Shipping info + E-Invoice + Audit Timeline */}
        <div className="space-y-4 lg:col-span-4">
          {/* E-Invoice Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 text-xs">
            <h3 className="mb-3 flex items-center justify-between font-bold text-slate-900">
              <span className="flex items-center gap-1.5">
                <FileText className="h-4 w-4 text-teal-700" />
                {isVi ? "Hóa đơn điện tử (VAT)" : "E-Invoice (VAT)"}
              </span>
              {order.invoiceStatus === "ISSUED" && (
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                  {isVi ? "Đã phát hành" : "Issued"}
                </span>
              )}
              {order.invoiceStatus === "REQUESTED" && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                  {isVi ? "Đang tạo bản nháp" : "Preparing Draft"}
                </span>
              )}
              {order.invoiceStatus === "DRAFT_SENT" && (
                <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-800">
                  {isVi ? "Chờ bạn xác nhận" : "Awaiting Review"}
                </span>
              )}
              {order.invoiceStatus === "CUSTOMER_CONFIRMED" && (
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                  {isVi ? "Đã xác nhận nháp" : "Draft Confirmed"}
                </span>
              )}
              {order.invoiceStatus === "CUSTOMER_REJECTED" && (
                <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                  {isVi ? "Đang chỉnh sửa" : "Revising"}
                </span>
              )}
            </h3>

            {order.invoiceStatus === "ISSUED" ? (
              <div className="space-y-2.5">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-emerald-900">
                  <div className="font-bold">
                    {order.invoiceNumber
                      ? `Số hóa đơn: ${order.invoiceNumber}`
                      : "Hóa đơn điện tử (PDF) đã sẵn sàng"}
                  </div>
                  {order.invoiceBusinessName && (
                    <div className="mt-1 text-[11px] text-emerald-800">
                      {order.invoiceBusinessName} · MST:{" "}
                      <span className="font-mono font-semibold">
                        {order.invoiceTaxCode}
                      </span>
                    </div>
                  )}
                  {order.invoiceIssuedAt && (
                    <div className="mt-0.5 text-[10px] text-emerald-700">
                      Phát hành: {formatDateTimeVN(order.invoiceIssuedAt)}
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <a
                    href={`/api/orders/${order.id}/invoice`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2 text-xs font-bold text-white hover:bg-teal-800"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Xem PDF
                  </a>
                  <a
                    href={`/api/orders/${order.id}/invoice?download=1`}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800 hover:border-teal-600 hover:text-teal-700"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Tải PDF
                  </a>
                </div>
              </div>
            ) : order.invoiceStatus === "DRAFT_SENT" ? (
              <div className="space-y-3">
                <div className="rounded-xl border border-blue-200 bg-blue-50/80 p-3 text-blue-950">
                  <div className="font-bold">
                    Admin đã gửi Bản nháp Hóa đơn điện tử
                  </div>
                  <p className="mt-1 text-[11px] text-blue-900">
                    Vui lòng mở xem bản nháp PDF để đối chiếu Tên đơn vị, MST, địa chỉ, danh sách hàng hóa và tổng tiền trước khi Admin phát hành chính thức.
                  </p>
                  {order.invoiceDraftNote && (
                    <div className="mt-1.5 rounded-lg bg-white/80 px-2.5 py-1.5 text-[11px] italic text-blue-900">
                      Ghi chú Admin: {order.invoiceDraftNote}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <a
                    href={`/api/orders/${order.id}/invoice?type=draft`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-blue-300 bg-white px-3 py-2 text-xs font-bold text-blue-800 hover:bg-blue-50"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Xem bản nháp
                  </a>
                  <a
                    href={`/api/orders/${order.id}/invoice?type=draft&download=1`}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Tải bản nháp
                  </a>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDraftActionErr("");
                      setShowConfirmDraftPopup(true);
                    }}
                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white shadow-xs hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Xác nhận chính xác
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftActionErr("");
                      setShowRejectDraftPopup(true);
                    }}
                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
                  >
                    <XCircle className="h-4 w-4" />
                    Từ chối / Báo sai
                  </button>
                </div>
              </div>
            ) : order.invoiceStatus === "CUSTOMER_CONFIRMED" ? (
              <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-emerald-900">
                <div className="font-bold">
                  Bạn đã xác nhận Bản nháp HĐĐT chính xác
                </div>
                <p className="text-[11px] text-emerald-800">
                  Admin đã nhận thông báo và đang tiến hành xuất Hóa đơn điện tử chính thức. Bản PDF chính thức sẽ xuất hiện ngay tại đây sau vài phút.
                </p>
              </div>
            ) : order.invoiceStatus === "CUSTOMER_REJECTED" ? (
              <div className="space-y-2 rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-rose-900">
                <div className="font-bold">
                  Đã gửi yêu cầu chỉnh sửa bản nháp tới Admin
                </div>
                {order.invoiceRejectReason && (
                  <p className="text-[11px] text-rose-800">
                    Lý do: <strong>{order.invoiceRejectReason}</strong>
                  </p>
                )}
                <a
                  href={directContactUrl}
                  target="_blank"
                  rel="noreferrer"
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-bold text-white ${
                    isOrderWhatsApp
                      ? "bg-emerald-600 hover:bg-emerald-700"
                      : "bg-blue-600 hover:bg-blue-700"
                  }`}
                >
                  {isOrderWhatsApp
                    ? locale === "vi"
                      ? "Liên hệ trực tiếp qua WhatsApp"
                      : "Contact directly via WhatsApp"
                    : "Liên hệ trực tiếp qua Zalo"}
                </a>
              </div>
            ) : order.invoiceStatus === "REQUESTED" ? (
              <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-amber-900">
                <div className="font-bold">
                  Đã gửi yêu cầu xuất Hóa đơn điện tử
                </div>
                <p className="text-[11px] text-amber-800">
                  Admin đã nhận thông báo và đang xử lý nội bộ. File hóa đơn PDF
                  sẽ xuất hiện ngay tại đây sau khi phát hành.
                </p>
                {order.invoiceBusinessName && (
                  <div className="border-t border-amber-200/70 pt-2 text-[11px] text-amber-900">
                    <div>
                      <strong>{order.invoiceBusinessName}</strong>
                    </div>
                    <div>
                      MST:{" "}
                      <span className="font-mono font-semibold">
                        {order.invoiceTaxCode}
                      </span>
                    </div>
                    <div>Email: {order.invoiceEmail}</div>
                  </div>
                )}
              </div>
            ) : order.status !== "CANCELLED" ? (
              <div className="space-y-2.5">
                <p className="text-slate-600">
                  {isVi
                    ? "Cần xuất Hóa đơn điện tử cho Hộ kinh doanh / Công ty? Bấm nút bên dưới để gửi yêu cầu cho Admin."
                    : "Need an electronic VAT invoice for your business? Submit an invoice request below."}
                </p>
                <button
                  type="button"
                  onClick={() => setShowInvoiceModal(true)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-teal-600 bg-teal-50/60 px-3.5 py-2.5 text-xs font-bold text-teal-800 hover:bg-teal-700 hover:text-white transition-colors"
                >
                  <FileText className="h-3.5 w-3.5" />
                  {isVi ? "Yêu cầu xuất Hóa đơn điện tử" : "Request E-Invoice (VAT)"}
                </button>
              </div>
            ) : (
              <p className="text-slate-400">
                {isVi
                  ? "Đơn hàng đã hủy không thể yêu cầu xuất hóa đơn."
                  : "Cancelled orders are not eligible for invoicing."}
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 text-xs">
            <h3 className="mb-3 flex items-center justify-between font-bold text-slate-900">
              <span className="flex items-center gap-1.5">
                <Truck className="h-4 w-4 text-teal-700" />
                {isVi ? "Thông tin giao nhận" : "Shipping Information"}
              </span>
              {order.shippingConfirmedByAdmin ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-700">
                  <ShieldCheck className="h-3 w-3" />
                  {isVi ? "Admin đã xác nhận" : "Confirmed"}
                </span>
              ) : (
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
                  {isVi ? "Chờ Admin liên hệ" : "Pending Confirmation"}
                </span>
              )}
            </h3>
            <div className="space-y-1.5 text-slate-600">
              <div>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                  {order.shippingMethod === "BUS_CARGO"
                    ? dict.cart.busCargo
                    : dict.cart.delivery}
                </span>
              </div>
              <div className="font-bold text-slate-900">
                {order.shippingName} · {order.shippingPhone}
              </div>
              <div>{order.shippingAddress}</div>
              {order.note && (
                <div className="rounded-lg bg-slate-50 p-2 italic text-slate-600">
                  {order.note}
                </div>
              )}
              {order.trackingNote && (
                <div className="rounded-lg border border-teal-200 bg-teal-50 p-2.5 text-teal-900">
                  <div className="text-[10px] font-bold uppercase text-teal-700">
                    {isVi ? "Thông tin vận đơn / Chành xe" : "Tracking / Forwarder"}
                  </div>
                  <div className="mt-0.5 font-semibold">
                    {order.trackingNote}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 text-xs">
            <h3 className="mb-3 flex items-center gap-1.5 font-bold text-slate-900">
              <Clock className="h-4 w-4 text-teal-700" />
              {isVi ? "Nhật ký xử lý đơn" : "Order Activity Log"}
            </h3>
            {timeline.length === 0 ? (
              <p className="text-slate-400">
                {isVi ? "Chưa có lịch sử cập nhật." : "No activity recorded yet."}
              </p>
            ) : (
              <ol className="space-y-3 border-l-2 border-slate-200 pl-3.5">
                {[...timeline].reverse().map((ev, i) => (
                  <li key={`${ev.at}-${i}`} className="relative">
                    <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full border-2 border-white bg-teal-600" />
                    <div className="font-bold text-slate-900">{ev.label}</div>
                    <div className="text-[10px] text-slate-400">
                      {formatDateTimeVN(ev.at)} · {ev.actor}
                    </div>
                    {ev.note && (
                      <div className="mt-0.5 text-[11px] text-slate-600">
                        {ev.note}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      </div>

      {/* E-Invoice Request Popup */}
      <InvoiceRequestModal
        open={showInvoiceModal}
        orderId={order.id}
        orderCode={order.orderCode}
        initialProfile={{
          businessType: order.user?.businessType || "HOUSEHOLD",
          businessName: order.user?.businessName || "",
          taxCode: order.user?.taxCode || "",
          taxAddress: order.user?.taxAddress || "",
          invoiceEmail: order.user?.invoiceEmail || order.user?.email || "",
        }}
        isProfileComplete={Boolean(
          order.user?.businessName?.trim() &&
            order.user?.taxCode?.trim() &&
            order.user?.taxAddress?.trim() &&
            (order.user?.invoiceEmail?.trim() || order.user?.email?.trim())
        )}
        onClose={() => setShowInvoiceModal(false)}
        onSuccess={(msg) => {
          setActionMsg(msg);
          fetchOrder();
        }}
      />

      {/* Customer Confirm Draft Invoice Popup */}
      {showConfirmDraftPopup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Chắc chắn xác nhận bản nháp Hóa đơn điện tử chính xác?
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Sau khi bạn xác nhận, Admin sẽ tiến hành <strong>phát hành Hóa đơn điện tử chính thức</strong> theo đúng thông tin trên bản nháp (Tên đơn vị, MST, địa chỉ, danh sách hàng hóa, tổng tiền). Hóa đơn sau khi phát hành sẽ không thể tự chỉnh sửa.
                </p>
              </div>
            </div>
            {draftActionErr && (
              <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                {draftActionErr}
              </div>
            )}
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                disabled={draftActionBusy}
                onClick={() => setShowConfirmDraftPopup(false)}
                className="min-h-[40px] rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700"
              >
                Kiểm tra lại
              </button>
              <button
                type="button"
                disabled={draftActionBusy}
                onClick={() => handleDraftDecision("CONFIRM")}
                className="min-h-[40px] rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {draftActionBusy ? "Đang xác nhận..." : "Chắc chắn xác nhận chính xác"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Customer Reject Draft Invoice Popup */}
      {showRejectDraftPopup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-600">
                <XCircle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Từ chối bản nháp & Yêu cầu chỉnh sửa
                </h3>
                <p className="mt-1 text-xs text-slate-600">
                  {isOrderWhatsApp
                    ? locale === "vi"
                      ? "Nhập rõ nội dung sai sót (MST, địa chỉ, tên hàng, số lượng...) để Admin sửa lại bản nháp mới, hoặc liên hệ trực tiếp qua WhatsApp."
                      : "Specify any corrections needed (Tax ID, address, items, quantities...) or contact us directly via WhatsApp."
                    : "Nhập rõ nội dung sai sót (MST, địa chỉ, tên hàng, số lượng...) để Admin sửa lại bản nháp mới, hoặc liên hệ trực tiếp qua Zalo."}
                </p>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Ghi chú lý do từ chối / cần chỉnh sửa *
              </label>
              <textarea
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="VD: Sai địa chỉ xuất hóa đơn, vui lòng đổi thành Phường 6 Quận 3..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-rose-500 focus:outline-none"
              />
            </div>

            {draftActionErr && (
              <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                {draftActionErr}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <a
                href={directContactUrl}
                target="_blank"
                rel="noreferrer"
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold ${
                  isOrderWhatsApp
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                    : "border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100"
                }`}
              >
                {isOrderWhatsApp
                  ? locale === "vi"
                    ? "Liên hệ qua WhatsApp"
                    : "Contact via WhatsApp"
                  : "Liên hệ qua Zalo"}
              </a>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowRejectDraftPopup(false);
                    setShowRejectFinalConfirm(false);
                  }}
                  className="min-h-[38px] rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (rejectReason.trim().length < 3) {
                      setDraftActionErr("Vui lòng nhập lý do từ chối (tối thiểu 3 ký tự)");
                      return;
                    }
                    setDraftActionErr("");
                    setShowRejectFinalConfirm(true);
                  }}
                  className="min-h-[38px] rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
                >
                  Gửi yêu cầu sửa
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Final Confirm Popup for Rejecting Draft */}
      {showRejectFinalConfirm && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/70 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <h4 className="text-sm font-bold text-slate-900">
              Chắc chắn từ chối bản nháp hóa đơn này?
            </h4>
            <p className="text-xs text-slate-600">
              Hệ thống sẽ thông báo ngay cho Admin tạm dừng xuất hóa đơn và chỉnh sửa theo ghi chú của bạn:
              <br />
              <strong className="mt-1 inline-block text-rose-700">
                &ldquo;{rejectReason.trim()}&rdquo;
              </strong>
            </p>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                disabled={draftActionBusy}
                onClick={() => setShowRejectFinalConfirm(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700"
              >
                Quay lại
              </button>
              <button
                type="button"
                disabled={draftActionBusy}
                onClick={() => handleDraftDecision("REJECT")}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {draftActionBusy ? "Đang gửi..." : "Chắc chắn từ chối"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
