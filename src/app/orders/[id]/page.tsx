"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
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
} from "lucide-react";
import { InvoiceRequestModal } from "@/components/InvoiceRequestModal";
import { useSettings } from "@/components/SettingsProvider";
import { useI18n } from "@/components/I18nProvider";
import { useContactChannel } from "@/components/ContactChannelProvider";
import { buildOrderContactUrl } from "@/lib/contact-channel";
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
  const searchParams = useSearchParams();
  const isJustCreated = searchParams.get("created") === "1";
  const { addManyItems, openCart } = useCartStore();
  const settings = useSettings();
  const contact = useContactChannel();
  const { locale } = useI18n();
  const cleanAdminZalo = settings.zaloPhone.replace(/\D/g, "") || "0901888999";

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
  }, [id]);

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
        "Bạn chắc chắn muốn hủy đơn hàng này? Tồn kho sẽ được hoàn lại tự động."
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
    const res = await fetch(`/api/orders/${id}/reorder`, { method: "POST" });
    const data = await res.json();
    if (res.ok && data.items?.length > 0) {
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
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
        Đang tải chi tiết quy trình đơn hàng...
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-10 text-center">
        <p className="text-sm font-bold text-rose-700">
          {error || "Không tìm thấy đơn hàng"}
        </p>
        <Link
          href="/orders"
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Quay lại danh sách đơn
        </Link>
      </div>
    );
  }

  const statusMeta = ORDER_STATUS_META[order.status] || ORDER_STATUS_META.PENDING;
  const paymentMeta =
    PAYMENT_STATUS_META[order.paymentStatus] || PAYMENT_STATUS_META.UNPAID;
  const currentStepIdx = getStepIndex(order.status);
  const timeline = parseTimeline(order.timelineJson);
  const transferAmount =
    order.paymentMethod === "BANK_TRANSFER"
      ? order.totalAmount
      : order.depositAmount;
  const transferContent = `PTPET ${order.orderCode}`;
  const qrUrl = buildVietQrUrl(transferAmount, order.orderCode, {
    bankName: settings.bankName,
    accountNo: settings.bankAccountNumber,
    accountName: settings.bankAccountName,
  });
  // Tạm tắt chức năng chuyển khoản VietQR — mọi giao dịch xử lý trực tiếp qua Zalo / WhatsApp
  const showPaymentBox = false;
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
    orderLocale: order.orderLocale || (isOrderWhatsApp ? "en" : "vi"),
    totalFormatted: formatVnd(order.totalAmount),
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
                {isOrderWhatsApp && order.status === "PENDING"
                  ? "Awaiting WhatsApp Confirmation"
                  : statusMeta.label}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Đặt lúc {new Date(order.createdAt).toLocaleString("vi-VN")}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <Link
            href={`/orders/${order.id}/bill`}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
              order.status === "COMPLETED"
                ? "bg-emerald-700 text-white shadow-xs hover:bg-emerald-800"
                : "border border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100"
            }`}
          >
            <Printer className="h-3.5 w-3.5" />
            Xuất Bill Đối Chiếu
          </Link>
          <button
            type="button"
            onClick={handleReorder}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-800"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Đặt lại 1-Click
          </button>
          {order.status === "PENDING" && (
            <button
              type="button"
              disabled={busyAction}
              onClick={handleCancelOrder}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
            >
              <XCircle className="h-3.5 w-3.5" /> Hủy đơn
            </button>
          )}
        </div>
      </div>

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
                badge: "Cần xác nhận HĐĐT",
                badgeClass: "bg-blue-700 text-white",
                title: "Admin đã gửi bản nháp Hóa đơn điện tử — Vui lòng kiểm tra & xác nhận",
                desc: "Kéo xuống mục Hóa đơn điện tử để xem file PDF nháp. Nếu đúng thông tin hãy bấm Xác nhận để Admin xuất hóa đơn chính thức.",
              }
            : showPaymentBox && order.paymentStatus === "UNPAID"
            ? {
                tone: "border-amber-300 bg-amber-50/90 text-amber-950",
                badge: "Bước tiếp theo",
                badgeClass: "bg-amber-600 text-white",
                title:
                  order.paymentMethod === "BANK_TRANSFER"
                    ? `Quét mã VietQR chuyển khoản ${formatVnd(transferAmount)} & bấm "Tôi đã chuyển khoản"`
                    : `Quét mã VietQR cọc ${formatVnd(transferAmount)} giữ hàng (đơn lần đầu)`,
                desc: "Sau khi chuyển khoản, bấm xác nhận bên dưới để Admin kiểm tra sao kê và chốt đơn ngay. Các đơn sau sẽ được miễn cọc hoàn toàn.",
              }
            : showPaymentBox && order.paymentStatus === "AWAITING_CONFIRMATION"
            ? {
                tone: "border-blue-200 bg-blue-50/80 text-blue-950",
                badge: "Đang đối chiếu",
                badgeClass: "bg-blue-600 text-white",
                title: "Đã ghi nhận thông báo chuyển khoản — Admin đang xác nhận",
                desc: "Bạn có thể nhắn nhanh mã đơn qua Zalo Admin nếu cần ưu tiên đóng gói gấp trong ngày.",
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
                badge: "Đang xử lý tại kho",
                badgeClass: "bg-teal-700 text-white",
                title: "Đơn hàng đã được chốt — Kho đang soạn & đóng gói",
                desc: order.trackingNote
                  ? `Ghi chú vận chuyển: ${order.trackingNote}`
                  : "Mã vận đơn / thông tin chành xe sẽ được cập nhật ngay khi bàn giao vận chuyển.",
              }
            : order.status === "SHIPPED"
            ? {
                tone: "border-emerald-200 bg-emerald-50/80 text-emerald-950",
                badge: "Đang giao hàng",
                badgeClass: "bg-emerald-700 text-white",
                title: "Đơn hàng đang trên đường giao đến bạn",
                desc: order.trackingNote
                  ? `Thông tin vận chuyển: ${order.trackingNote}`
                  : "Vui lòng chú ý điện thoại khi nhà xe / đơn vị vận chuyển liên hệ.",
              }
            : {
                tone: "border-emerald-200 bg-emerald-50/70 text-emerald-950",
                badge: "Hoàn thành",
                badgeClass: "bg-emerald-700 text-white",
                title: "Đơn hàng đã hoàn thành!",
                desc: "Cảm ơn đại lý đã nhập hàng tại LyePet WholeSale. Bạn có thể yêu cầu xuất Hóa đơn điện tử hoặc bấm Đặt lại 1-Click bất cứ lúc nào.",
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
                  ? `Hello LyePet WholeSale, I need confirmation for order ${order.orderCode} (Total ${formatVnd(order.totalAmount)}).`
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
            Tiến trình xử lý đơn hàng
          </h2>
          {order.status === "CANCELLED" && (
            <span className="text-xs font-bold text-rose-600">
              Đơn hàng đã bị hủy — tồn kho đã được hoàn lại
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-5">
          {ORDER_STEPS.map((s, idx) => {
            const isDone =
              order.status !== "CANCELLED" && currentStepIdx >= idx;
            const isCurrent =
              order.status !== "CANCELLED" && currentStepIdx === idx;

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
                    {s.label.replace(/^\d+\.\s*/, "")}
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] leading-snug text-slate-500">
                  {isOrderWhatsApp
                    ? s.shortDesc.replace(/Zalo/gi, "WhatsApp")
                    : s.shortDesc}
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

      {/* Payment QR & Transfer Confirmation Box */}
      {showPaymentBox && (
        <div className="rounded-2xl border border-teal-200 bg-white p-5 shadow-xs print:hidden">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
            <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-4 md:col-span-4">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <QrCode className="h-4 w-4 text-teal-700" />
                Quét VietQR thanh toán nhanh
              </div>
              <img
                src={qrUrl}
                alt={`QR thanh toán ${order.orderCode}`}
                className="h-48 w-48 rounded-lg border border-slate-200 bg-white object-contain p-1"
              />
              <span className="mt-2 text-[11px] text-slate-500">
                Tự động điền sẵn số tiền & nội dung
              </span>
            </div>

            <div className="flex flex-col justify-between space-y-4 md:col-span-8">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <CreditCard className="h-4 w-4 text-teal-700" />
                  Thông tin chuyển khoản{" "}
                  {order.paymentMethod === "BANK_TRANSFER"
                    ? "(Thanh toán 100%)"
                    : "(Đặt cọc giữ hàng)"}
                </h2>

                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="text-[11px] text-slate-500">Ngân hàng</div>
                    <div className="mt-0.5 font-bold text-slate-900">
                      {settings.bankName}
                    </div>
                  </div>
                  <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div>
                      <div className="text-[11px] text-slate-500">
                        Số tài khoản ({settings.bankAccountName})
                      </div>
                      <div className="mt-0.5 font-mono font-bold text-slate-900">
                        {settings.bankAccountNumber}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText("acc", settings.bankAccountNumber)}
                      className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:text-teal-700"
                    >
                      {copiedKey === "acc" ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                  <div className="flex items-center justify-between rounded-xl border border-teal-200 bg-teal-50/50 p-3">
                    <div>
                      <div className="text-[11px] text-teal-800">
                        Số tiền cần chuyển
                      </div>
                      <div className="mt-0.5 text-sm font-bold tabular-nums text-teal-700">
                        {formatVnd(transferAmount)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText("amt", String(transferAmount))}
                      className="rounded-lg border border-teal-200 bg-white p-1.5 text-teal-700"
                    >
                      {copiedKey === "amt" ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                  <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div>
                      <div className="text-[11px] text-slate-500">
                        Nội dung chuyển khoản
                      </div>
                      <div className="mt-0.5 font-mono font-bold text-slate-900">
                        {transferContent}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText("ref", transferContent)}
                      className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:text-teal-700"
                    >
                      {copiedKey === "ref" ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="text-xs font-bold text-slate-800">
                  Sau khi chuyển khoản xong, bấm xác nhận để kho ưu tiên xử lý:
                </div>
                <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={paymentRef}
                    onChange={(e) => setPaymentRef(e.target.value)}
                    placeholder="Nhập mã giao dịch ngân hàng (tùy chọn)..."
                    className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={handleMarkTransferred}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-60"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {order.paymentStatus === "AWAITING_CONFIRMATION"
                      ? "Cập nhật mã giao dịch"
                      : "Tôi đã chuyển khoản"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Order Items & Shipping + Timeline */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 bg-slate-50 px-5 py-3 text-xs font-bold uppercase tracking-wide text-slate-600">
              Chi tiết hàng đặt ({order.items.length} SKU)
            </div>
            <div className="divide-y divide-slate-100 px-5">
              {order.items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-3 py-3 text-xs"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.variantName || item.productName}
                        className="h-12 w-12 shrink-0 rounded-xl border border-slate-200 bg-slate-50 object-cover"
                      />
                    ) : (
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 font-mono text-[10px] font-bold text-slate-400">
                        {item.sku.slice(0, 4)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <span className="mr-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                        {item.sku}
                      </span>
                      <span className="font-bold text-slate-900">
                        {item.productName}
                      </span>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {item.variantName} · {formatVnd(item.unitPrice)}/
                        {item.packUnit}
                      </div>
                      {item.note && (
                        <div className="mt-0.5 text-[11px] italic text-teal-700">
                          Ghi chú SKU: {item.note}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <div className="font-bold text-slate-900">
                      {formatVnd(item.lineTotal)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      × {item.quantity} {item.packUnit}
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="space-y-1.5 border-t border-slate-200 bg-slate-50 px-5 py-4 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>{locale === "vi" ? "Tạm tính" : "Subtotal"}</span>
                <span className="font-semibold tabular-nums text-slate-900">
                  {formatVnd(order.subtotal)}
                </span>
              </div>
              {order.discountAmount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>
                    {locale === "vi" ? "Chiết khấu / Voucher" : "Discount / Voucher"}
                    {order.voucherCode ? ` (${order.voucherCode})` : ""}
                  </span>
                  <span className="font-bold tabular-nums">
                    -{formatVnd(order.discountAmount)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>{locale === "vi" ? "Phí vận chuyển" : "Shipping Fee"}</span>
                <span className="font-semibold tabular-nums text-slate-900">
                  {order.shippingFee > 0
                    ? formatVnd(order.shippingFee)
                    : order.subtotal >= settings.freeshipThreshold
                      ? locale === "vi"
                        ? `Miễn phí (Đơn ≥ ${formatVnd(settings.freeshipThreshold)})`
                        : `Free (Orders ≥ ${formatVnd(settings.freeshipThreshold)})`
                      : order.shippingConfirmedByAdmin
                        ? locale === "vi"
                          ? "Miễn phí (Admin chốt)"
                          : "Free (Confirmed by Admin)"
                        : isOrderWhatsApp
                          ? locale === "vi"
                            ? "Báo theo thực tế qua WhatsApp"
                            : "Quoted via WhatsApp"
                          : "Báo theo thực tế qua Zalo"}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-900">
                <span>{locale === "vi" ? "Tổng giá trị đơn" : "Order Total"}</span>
                <span className="tabular-nums text-teal-700">
                  {formatVnd(order.totalAmount)}
                </span>
              </div>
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
                Hóa đơn điện tử (VAT)
              </span>
              {order.invoiceStatus === "ISSUED" && (
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                  Đã phát hành
                </span>
              )}
              {order.invoiceStatus === "REQUESTED" && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                  Đang tạo bản nháp
                </span>
              )}
              {order.invoiceStatus === "DRAFT_SENT" && (
                <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-800">
                  Chờ bạn xác nhận
                </span>
              )}
              {order.invoiceStatus === "CUSTOMER_CONFIRMED" && (
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                  Đã xác nhận nháp
                </span>
              )}
              {order.invoiceStatus === "CUSTOMER_REJECTED" && (
                <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                  Đang chỉnh sửa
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
                  Cần xuất Hóa đơn điện tử cho Hộ kinh doanh / Công ty? Bấm nút
                  bên dưới để gửi yêu cầu cho Admin.
                </p>
                <button
                  type="button"
                  onClick={() => setShowInvoiceModal(true)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-teal-600 bg-teal-50/60 px-3.5 py-2.5 text-xs font-bold text-teal-800 hover:bg-teal-700 hover:text-white transition-colors"
                >
                  <FileText className="h-3.5 w-3.5" />
                  Yêu cầu xuất Hóa đơn điện tử
                </button>
              </div>
            ) : (
              <p className="text-slate-400">
                Đơn hàng đã hủy không thể yêu cầu xuất hóa đơn.
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 text-xs">
            <h3 className="mb-3 flex items-center justify-between font-bold text-slate-900">
              <span className="flex items-center gap-1.5">
                <Truck className="h-4 w-4 text-teal-700" />
                Thông tin giao nhận
              </span>
              {order.shippingConfirmedByAdmin ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-700">
                  <ShieldCheck className="h-3 w-3" />
                  Admin đã xác nhận
                </span>
              ) : (
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
                  Chờ Admin liên hệ
                </span>
              )}
            </h3>
            <div className="space-y-1.5 text-slate-600">
              <div>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                  {order.shippingMethod === "BUS_CARGO"
                    ? "Gửi chành xe / Nhà xe"
                    : "Giao tận nơi"}
                </span>
              </div>
              <div className="font-bold text-slate-900">
                {order.shippingName} · {order.shippingPhone}
              </div>
              <div>{order.shippingAddress}</div>
              {order.note && (
                <div className="rounded-lg bg-slate-50 p-2 italic text-slate-600">
                  Ghi chú: {order.note}
                </div>
              )}
              {order.trackingNote && (
                <div className="rounded-lg border border-teal-200 bg-teal-50 p-2.5 text-teal-900">
                  <div className="text-[10px] font-bold uppercase text-teal-700">
                    Thông tin vận đơn / Chành xe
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
              Nhật ký xử lý đơn
            </h3>
            {timeline.length === 0 ? (
              <p className="text-slate-400">Chưa có lịch sử cập nhật.</p>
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
