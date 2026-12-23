"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Save,
  Trash2,
  Plus,
  Search,
  MessageCircle,
  Check,
  FileText,
  Upload,
  ExternalLink,
  ShieldCheck,
  Truck,
  CreditCard,
  CheckCircle2,
  Circle,
  AlertTriangle,
} from "lucide-react";
import { formatVnd } from "@/lib/text";
import { buildOrderContactUrl, formatCountryBadge } from "@/lib/contact-channel";
import { groupOrderItems } from "@/lib/order-grouping";
import {
  AdminOrderProductPickerModal,
  type PickerSelection,
} from "@/components/admin/AdminOrderProductPickerModal";
import { DeleteOrderOtpModal } from "@/components/admin/DeleteOrderOtpModal";
import type { CatalogProductDTO } from "@/types/wholesale";

interface EditableItem {
  key: string;
  variantId: string | null;
  productId?: string | null;
  productCode?: string;
  productImageUrl?: string;
  categoryId?: string | null;
  categoryName?: string;
  categorySortOrder?: number;
  variantSortOrder?: number;
  sku: string;
  productName: string;
  variantName: string;
  imageUrl: string;
  packUnit: string;
  quantity: number;
  unitPrice: number;
  note: string;
}

interface OrderPayload {
  id: string;
  orderCode: string;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  isFirstOrder: boolean;
  shippingMethod: "DELIVERY" | "BUS_CARGO";
  shippingConfirmedByAdmin?: boolean;
  trackingNote?: string;
  depositAmount: number;
  shippingName: string;
  shippingPhone: string;
  zaloPhone: string;
  shippingAddress: string;
  note: string;
  shippingFee: number;
  discountAmount: number;
  countryCode?: string;
  contactChannel?: string;
  orderLocale?: string;
  ownerAdminId?: string | null;
  ownerAdminTag?: string;
  ownerAdminColor?: string;
  canMutate?: boolean;
  source?: string;
  externalOrderCode?: string | null;
  blindShipping?: boolean;
  carrierName?: string;
  trackingCode?: string;
  shippingLabelUrl?: string;
  shippingLabelFileName?: string;
  shippingLabelStorageKey?: string;
  invoiceStatus?:
    | "NONE"
    | "REQUESTED"
    | "DRAFT_SENT"
    | "CUSTOMER_CONFIRMED"
    | "CUSTOMER_REJECTED"
    | "ISSUED";
  invoiceBusinessName?: string;
  invoiceTaxCode?: string;
  invoiceTaxAddress?: string;
  invoiceEmail?: string;
  invoiceNumber?: string;
  invoiceDraftFileName?: string;
  invoiceRejectReason?: string;
  invoiceConfirmedAt?: string | null;
  invoiceFileName?: string;
  invoiceIssuedAt?: string | null;
  items: Array<{
    id: string;
    variantId: string | null;
    productId?: string | null;
    productCode?: string;
    productImageUrl?: string;
    categoryId?: string | null;
    categoryName?: string;
    categorySortOrder?: number;
    variantSortOrder?: number;
    sku: string;
    productName: string;
    variantName: string;
    imageUrl?: string;
    packUnit: string;
    quantity: number;
    unitPrice: number;
    note: string;
  }>;
}

export default function AdminEditOrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();

  const [order, setOrder] = useState<OrderPayload | null>(null);
  const [items, setItems] = useState<EditableItem[]>([]);
  const [status, setStatus] = useState("PENDING");
  const [paymentStatus, setPaymentStatus] = useState("UNPAID");
  const [shippingMethod, setShippingMethod] = useState<"DELIVERY" | "BUS_CARGO">("DELIVERY");
  const [shippingName, setShippingName] = useState("");
  const [shippingPhone, setShippingPhone] = useState("");
  const [zaloPhone, setZaloPhone] = useState("");
  const [shippingAddress, setShippingAddress] = useState("");
  const [trackingNote, setTrackingNote] = useState("");
  const [depositAmount, setDepositAmount] = useState(0);
  const [shippingFee, setShippingFee] = useState(0);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");
  const [error, setError] = useState("");

  // E-Invoice PDF upload state
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [invoiceFile, setInvoiceFile] = useState<File | null>(null);
  const [uploadingInvoice, setUploadingInvoice] = useState(false);
  const [invoiceMsg, setInvoiceMsg] = useState("");
  const [invoiceError, setInvoiceError] = useState("");

  // Visual Product & Variant Picker Modal state
  const [pickerOpen, setPickerOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [pickerTarget, setPickerTarget] = useState<{
    productId?: string | null;
    productCode?: string;
    productName?: string;
  } | null>(null);

  // Quick product search to add SKU into customer order (kept for fast keyboard SKU entry)
  const [searchQ, setSearchQ] = useState("");
  const [searchResults, setSearchResults] = useState<CatalogProductDTO[]>([]);

  useEffect(() => {
    fetch(`/api/orders/${id}?raw=1`)
      .then((r) => r.json())
      .then((data) => {
        if (data.order) {
          setOrder(data.order);
          setItems(
            data.order.items.map(
              (it: OrderPayload["items"][number], idx: number) => ({
                key: it.id || `row-${idx}`,
                variantId: it.variantId,
                productId: it.productId || null,
                productCode: it.productCode || "",
                productImageUrl: it.productImageUrl || it.imageUrl || "",
                categoryId: it.categoryId || null,
                categoryName: it.categoryName || "",
                categorySortOrder:
                  typeof it.categorySortOrder === "number"
                    ? it.categorySortOrder
                    : 999999,
                variantSortOrder:
                  typeof it.variantSortOrder === "number"
                    ? it.variantSortOrder
                    : 999999,
                sku: it.sku,
                productName: it.productName,
                variantName: it.variantName,
                imageUrl: it.imageUrl || "",
                packUnit: it.packUnit,
                quantity: it.quantity,
                unitPrice: it.unitPrice,
                note: it.note || "",
              })
            )
          );
          setStatus(data.order.status || "PENDING");
          setPaymentStatus(data.order.paymentStatus || "UNPAID");
          setShippingMethod(
            data.order.shippingMethod === "BUS_CARGO" ? "BUS_CARGO" : "DELIVERY"
          );
          setShippingName(data.order.shippingName || "");
          setShippingPhone(data.order.shippingPhone || "");
          setZaloPhone(data.order.zaloPhone || "");
          setShippingAddress(data.order.shippingAddress || "");
          setTrackingNote(data.order.trackingNote || "");
          setDepositAmount(data.order.depositAmount || 0);
          setShippingFee(data.order.shippingFee || 0);
          setDiscountAmount(data.order.discountAmount || 0);
          setNote(data.order.note || "");
          setInvoiceNumber(data.order.invoiceNumber || "");
        } else {
          setError(data.error || "Không tìm thấy đơn hàng");
        }
      })
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    const q = searchQ.trim();
    if (!q) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      const res = await fetch(`/api/products?q=${encodeURIComponent(q)}&limit=6&raw=1`);
      if (res.ok) {
        const data = await res.json();
        setSearchResults(data.products || []);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQ]);

  const handleAddVariant = (product: CatalogProductDTO, variantIdx: number) => {
    const v = product.variants[variantIdx];
    if (!v || v.wholesalePrice === null) return;
    handleAddSelections(product, [
      { variant: v, variantIndex: variantIdx, quantity: 1 },
    ]);
    setSearchQ("");
    setSearchResults([]);
  };

  const handleAddSelections = (
    product: CatalogProductDTO,
    selections: PickerSelection[]
  ) => {
    setItems((prev) => {
      const next = [...prev];
      for (const sel of selections) {
        const v = sel.variant;
        const idx = next.findIndex((i) => i.variantId === v.id);
        if (idx >= 0) {
          next[idx] = {
            ...next[idx],
            quantity: next[idx].quantity + sel.quantity,
            productId: next[idx].productId || product.id,
            productCode: next[idx].productCode || product.code,
            productImageUrl: next[idx].productImageUrl || product.imageUrl,
            categoryId: next[idx].categoryId || product.category.id,
            categoryName: next[idx].categoryName || product.category.name,
            categorySortOrder: product.category.sortOrder,
            variantSortOrder: sel.variantIndex,
          };
        } else {
          next.push({
            key: `new-${v.id}-${Date.now()}-${sel.variantIndex}`,
            variantId: v.id,
            productId: product.id,
            productCode: product.code,
            productImageUrl: product.imageUrl,
            categoryId: product.category.id,
            categoryName: product.category.name,
            categorySortOrder: product.category.sortOrder,
            variantSortOrder: sel.variantIndex,
            sku: v.sku,
            productName: product.name,
            variantName: v.variantName,
            imageUrl: v.imageUrl || product.imageUrl,
            packUnit: v.packUnit,
            quantity: sel.quantity,
            unitPrice: v.wholesalePrice ?? 0,
            note: "",
          });
        }
      }
      return next;
    });
  };

  const subtotal = items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
  const totalAmount = Math.max(0, subtotal - discountAmount + shippingFee);

  const handleSave = async () => {
    if (order?.canMutate === false) {
      setError("Đơn hàng này thuộc nhánh Admin khác. Bạn chỉ có quyền xem để đối soát minh bạch.");
      return;
    }
    if (items.length === 0) {
      setError("Đơn hàng phải có ít nhất 1 sản phẩm.");
      return;
    }
    setSaving(true);
    setError("");
    setSavedMsg("");
    try {
      const res = await fetch(`/api/admin/orders/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          ...(paymentStatus !== order?.paymentStatus ? { paymentStatus } : {}),
          shippingMethod,
          shippingConfirmedByAdmin: true,
          shippingName: shippingName.trim(),
          shippingPhone: shippingPhone.trim(),
          zaloPhone: zaloPhone.trim(),
          shippingAddress: shippingAddress.trim(),
          trackingNote,
          depositAmount,
          shippingFee,
          discountAmount,
          note,
          items: items.map((i) => ({
            variantId: i.variantId,
            sku: i.sku,
            productName: i.productName,
            variantName: i.variantName,
            imageUrl: i.imageUrl,
            packUnit: i.packUnit,
            quantity: Math.max(1, i.quantity),
            unitPrice: Math.max(0, i.unitPrice),
            note: i.note,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không thể lưu thay đổi");
        return;
      }
      if (data.order) {
        setOrder((prev) => (prev ? { ...prev, ...data.order } : prev));
      }
      setSavedMsg("Đã lưu xác nhận đơn hàng (cọc, trạng thái, tổng tiền, vận chuyển)!");
      router.refresh();
    } catch {
      setError("Lỗi kết nối máy chủ");
    } finally {
      setSaving(false);
    }
  };

  const handleUploadInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoiceFile) {
      setInvoiceError("Vui lòng chọn file Hóa đơn PDF trước khi tải lên");
      return;
    }
    setUploadingInvoice(true);
    setInvoiceError("");
    setInvoiceMsg("");
    try {
      const fd = new FormData();
      fd.append("file", invoiceFile);
      fd.append("invoiceNumber", invoiceNumber);
      const res = await fetch(`/api/admin/orders/${id}/invoice`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setInvoiceError(data.error || "Không thể tải lên hóa đơn PDF");
        return;
      }
      setInvoiceMsg(data.message || "Đã tải lên Hóa đơn điện tử PDF thành công!");
      setInvoiceFile(null);
      if (data.order) {
        setOrder((prev) => (prev ? { ...prev, ...data.order } : prev));
      }
      router.refresh();
    } catch {
      setInvoiceError("Lỗi kết nối máy chủ khi tải file");
    } finally {
      setUploadingInvoice(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        Đang tải đơn hàng...
      </div>
    );
  }

  if (!order) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm font-bold text-rose-700">{error}</p>
        <Link
          href="/admin"
          className="mt-4 inline-block rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
        >
          ← Quay lại Quản trị
        </Link>
      </div>
    );
  }

  const orderChannel: "ZALO" | "WHATSAPP" =
    order.contactChannel === "WHATSAPP" || (order.orderLocale && order.orderLocale !== "vi")
      ? "WHATSAPP"
      : "ZALO";
  const isOrderWhatsApp = orderChannel === "WHATSAPP";
  const customerContactUrl = buildOrderContactUrl({
    channel: orderChannel,
    phone: zaloPhone || shippingPhone || order.zaloPhone || order.shippingPhone,
    orderCode: order.orderCode,
    orderLocale: order.orderLocale || "vi",
    totalFormatted: formatVnd(totalAmount),
    shopName: shippingName || order.shippingName,
    isAdminSending: true,
  });

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/orders"
            className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:border-teal-600 hover:text-teal-700"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-bold text-slate-900">
                Admin chỉnh sửa đơn{" "}
                <span className="font-mono text-teal-800">{order.orderCode}</span>
              </h1>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                  isOrderWhatsApp
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-sky-200 bg-sky-50 text-sky-800"
                }`}
              >
                {formatCountryBadge(order.countryCode)} ·{" "}
                {isOrderWhatsApp ? "WhatsApp" : "Zalo"} ({(order.orderLocale || "vi").toUpperCase()})
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Người nhận: <strong>{shippingName || order.shippingName}</strong> · SĐT nhận hàng:{" "}
              <strong className="font-mono text-slate-800">{shippingPhone || order.shippingPhone}</strong>
              {zaloPhone && zaloPhone !== shippingPhone && (
                <>
                  {" "}· {isOrderWhatsApp ? "WhatsApp" : "Zalo"}:{" "}
                  <strong className="font-mono text-teal-700">{zaloPhone}</strong>
                </>
              )}{" "}
              · {shippingAddress || order.shippingAddress}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={customerContactUrl}
            target="_blank"
            rel="noreferrer"
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold ${
              isOrderWhatsApp
                ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                : "border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100"
            }`}
          >
            <MessageCircle className="h-3.5 w-3.5" />
            {isOrderWhatsApp ? "Nhắn WhatsApp khách" : "Nhắn Zalo khách"}
          </a>
          {order.canMutate !== false && (
            <button
              type="button"
              onClick={() => setDeleteModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
              title="Xóa vĩnh viễn đơn hàng (yêu cầu mã OTP Telegram)"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Xóa đơn
            </button>
          )}
          <Link
            href={`/orders/${order.id}/bill`}
            className="rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs font-bold text-teal-800 hover:bg-teal-100"
          >
            Xuất Bill đối chiếu
          </Link>
          <Link
            href={`/admin/orders/${order.id}/print`}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-teal-600 hover:text-teal-700"
          >
            In phiếu kho / giao
          </Link>
          <Link
            href={`/orders/${order.id}`}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Xem trang khách
          </Link>
        </div>
      </div>

      {/* Dropship Order Banner & Shipping Label Viewer */}
      {(order.source === "DROPSHIP_API" ||
        order.shippingLabelStorageKey ||
        order.shippingLabelUrl) && (
        <div className="flex flex-col gap-3 rounded-2xl border border-violet-200 bg-violet-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-violet-700 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                Đơn Dropship API
              </span>
              {order.externalOrderCode && (
                <span className="rounded-md border border-violet-200 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-violet-900">
                  Mã đối tác: {order.externalOrderCode}
                </span>
              )}
              {order.blindShipping && (
                <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                  <AlertTriangle className="h-3 w-3" />
                  Blind Shipping — KHÔNG bỏ card/báo giá kho
                </span>
              )}
            </div>
            {(order.carrierName || order.trackingCode) && (
              <div className="text-slate-700">
                Đơn vị vận chuyển:{" "}
                <strong>{order.carrierName || "—"}</strong> · Mã vận đơn:{" "}
                <strong className="font-mono text-slate-950">
                  {order.trackingCode || "Chưa có"}
                </strong>
              </div>
            )}
          </div>
          {(order.shippingLabelStorageKey || order.shippingLabelUrl) && (
            <a
              href={`/api/admin/orders/${order.id}/shipping-label`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-violet-700 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-violet-800"
            >
              <FileText className="h-4 w-4" />
              Xem / In phiếu vận đơn sàn
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      )}

      {/* 3-Step Newcomer Processing Guide */}
      {status !== "CANCELLED" && (
        <div className="rounded-2xl border border-teal-200 bg-teal-50/70 p-4">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-teal-950">
              Quy trình xử lý đơn nhanh (3 bước)
            </span>
            <span className="text-[11px] font-medium text-teal-800">
              Hoàn tất từng bước rồi bấm <strong>&quot;Lưu xác nhận đơn hàng&quot;</strong> ở cuối bảng
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
            {[
              {
                step: 1,
                title: isOrderWhatsApp
                  ? "Liên hệ WhatsApp chốt đơn & phí ship"
                  : "Liên hệ Zalo chốt đơn & phí ship",
                desc: "Kiểm tra số lượng, phí vận chuyển & chọn Chành xe / Giao tận nơi.",
                done: status !== "PENDING" || Boolean(order.shippingConfirmedByAdmin),
              },
              {
                step: 2,
                title: "Xác nhận cọc / thanh toán",
                desc:
                  paymentStatus === "AWAITING_CONFIRMATION"
                    ? "Khách đã báo CK! Kiểm tra sao kê ngân hàng rồi chọn Đã nhận cọc / Đã TT."
                    : "Đổi trạng thái thanh toán khi đã nhận tiền (tự động miễn cọc các đơn sau).",
                done: paymentStatus === "DEPOSIT_PAID" || paymentStatus === "PAID",
              },
              {
                step: 3,
                title: "In phiếu soạn hàng & giao vận",
                desc: "Chuyển sang Đang đóng gói / Đang giao hàng, nhập mã vận đơn & in phiếu.",
                done:
                  status === "PACKING" ||
                  status === "SHIPPED" ||
                  status === "COMPLETED",
              },
            ].map((item) => (
              <div
                key={item.step}
                className={`flex items-start gap-2.5 rounded-xl border p-3 ${
                  item.done
                    ? "border-emerald-200 bg-white"
                    : "border-teal-200/80 bg-white/80"
                }`}
              >
                {item.done ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <Circle className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900">
                    Bước {item.step}: {item.title}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">
                    {item.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Multi-Admin Read-Only Transparency Notice */}
      {order.canMutate === false && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Chế độ chỉ xem: Đơn hàng này thuộc quyền xử lý của nhánh{" "}
              <strong>{order.ownerAdminTag || "Kho Tổng"}</strong>. Bạn có thể xem chi tiết để đối soát minh bạch nhưng không thể chỉnh sửa.
            </span>
          </div>
          {order.ownerAdminTag && (
            <span className="rounded-full border border-amber-300 bg-white px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
              Tag cố định: {order.ownerAdminTag}
            </span>
          )}
        </div>
      )}

      {/* Admin Confirmation Panel: Status, Deposit, Shipping Method */}
      <div className={`grid grid-cols-1 gap-4 rounded-2xl border border-teal-200 bg-white p-5 shadow-xs md:grid-cols-2 lg:grid-cols-4 ${order.canMutate === false ? "pointer-events-none opacity-70" : ""}`}>
        <div>
          <label className="mb-1 flex items-center gap-1 text-xs font-bold text-slate-700">
            <ShieldCheck className="h-3.5 w-3.5 text-teal-700" />
            Trạng thái đơn hàng
          </label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
          >
            <option value="PENDING">Chờ xác nhận</option>
            <option value="CONFIRMED">Đã xác nhận</option>
            <option value="PACKING">Đang đóng gói</option>
            <option value="SHIPPED">Đang giao hàng</option>
            <option value="COMPLETED">Hoàn thành</option>
            <option value="CANCELLED">Hủy đơn</option>
          </select>
        </div>

        <div>
          <label className="mb-1 flex items-center gap-1 text-xs font-bold text-slate-700">
            <CreditCard className="h-3.5 w-3.5 text-teal-700" />
            Xác nhận cọc / Thanh toán
          </label>
          <select
            value={paymentStatus}
            onChange={(e) => setPaymentStatus(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
          >
            <option value="UNPAID">Chưa thanh toán / Chưa cọc</option>
            <option value="AWAITING_CONFIRMATION">Khách báo đã CK — Chờ duyệt</option>
            <option value="DEPOSIT_PAID">Đã xác nhận nhận cọc</option>
            <option value="PAID">Đã thanh toán 100%</option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold text-slate-700">
            Số tiền cọc chốt (VND)
          </label>
          <input
            type="number"
            min={0}
            step={50000}
            value={depositAmount}
            onChange={(e) =>
              setDepositAmount(Math.max(0, parseInt(e.target.value || "0", 10)))
            }
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-right font-mono text-xs font-bold text-teal-800 focus:border-teal-600 focus:bg-white focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 flex items-center gap-1 text-xs font-bold text-slate-700">
            <Truck className="h-3.5 w-3.5 text-teal-700" />
            Hình thức vận chuyển (Admin chốt)
          </label>
          <select
            value={shippingMethod}
            onChange={(e) =>
              setShippingMethod(
                e.target.value === "BUS_CARGO" ? "BUS_CARGO" : "DELIVERY"
              )
            }
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
          >
            <option value="DELIVERY">Giao hàng tận nơi</option>
            <option value="BUS_CARGO">Gửi chành xe / Nhà xe</option>
          </select>
        </div>

        <div className="md:col-span-2 lg:col-span-4">
          <label className="mb-1 block text-xs font-bold text-slate-700">
            Ghi chú vận chuyển / Tên chành xe / Mã vận đơn
          </label>
          <input
            type="text"
            value={trackingNote}
            onChange={(e) => setTrackingNote(e.target.value)}
            placeholder="VD: Chành xe Phương Trang, gửi lúc 16h, mã vận đơn..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      {/* Editable Recipient & Contact Info (Separate Receiver Phone vs Zalo/WhatsApp Phone) */}
      <div
        className={`rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 ${
          order.canMutate === false ? "pointer-events-none opacity-70" : ""
        }`}
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-extrabold uppercase tracking-wide text-slate-800 sm:text-sm">
              Thông tin người nhận hàng &amp; Liên hệ
            </h2>
            <p className="text-[11px] text-slate-500">
              Tách biệt rõ <strong>SĐT người nhận hàng</strong> (in phiếu giao / shipper gọi) và{" "}
              <strong>SĐT liên hệ {isOrderWhatsApp ? "WhatsApp" : "Zalo"}</strong> (chốt đơn).{" "}
              <span className="font-semibold text-teal-700">
                Tự động lưu vào hồ sơ khách hàng cho các đơn sau.
              </span>
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">
              Tên người nhận *
            </label>
            <input
              type="text"
              value={shippingName}
              onChange={(e) => setShippingName(e.target.value)}
              placeholder="Tên người nhận hoặc tên Pet Shop..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">
              SĐT người nhận hàng *
            </label>
            <input
              type="tel"
              value={shippingPhone}
              onChange={(e) => setShippingPhone(e.target.value)}
              placeholder="Số điện thoại shipper / chành xe gọi nhận hàng..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs font-bold text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-teal-800">
              SĐT liên hệ {isOrderWhatsApp ? "WhatsApp" : "Zalo"} (tách biệt)
            </label>
            <input
              type="tel"
              value={zaloPhone}
              onChange={(e) => setZaloPhone(e.target.value)}
              placeholder={
                isOrderWhatsApp
                  ? "Số WhatsApp chốt đơn (để trống nếu trùng SĐT nhận)"
                  : "Số Zalo chốt đơn (để trống nếu trùng SĐT nhận)"
              }
              className="w-full rounded-xl border border-teal-200 bg-teal-50/40 px-3 py-2 font-mono text-xs font-bold text-teal-900 focus:border-teal-600 focus:bg-white focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <label className="mb-1 block text-xs font-bold text-slate-700">
              Địa chỉ giao hàng *
            </label>
            <input
              type="text"
              value={shippingAddress}
              onChange={(e) => setShippingAddress(e.target.value)}
              placeholder="Địa chỉ giao hàng đầy đủ hoặc tên chành xe..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Grouped Editable Items: Category -> Product (with "+ Thêm" button) -> Variants */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {/* List Header with "+ Thêm sản phẩm" button & quick SKU search */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 bg-slate-50 px-4 py-3">
          <div>
            <h2 className="text-xs font-extrabold uppercase tracking-wide text-slate-800 sm:text-sm">
              Danh sách sản phẩm trong đơn ({items.length} phân loại ·{" "}
              {items.reduce((s, i) => s + i.quantity, 0)} SP)
            </h2>
            <p className="text-[11px] text-slate-500">
              Tự động sắp xếp theo Loại sản phẩm → Sản phẩm → Phân loại
            </p>
          </div>

          {order.canMutate !== false && (
            <button
              type="button"
              onClick={() => {
                setPickerTarget(null);
                setPickerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-teal-800"
            >
              <Plus className="h-4 w-4" />
              Thêm sản phẩm
            </button>
          )}
        </div>

        {/* Fast keyboard SKU search strip */}
        {order.canMutate !== false && (
          <div className="relative border-b border-slate-100 bg-white px-4 py-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Tìm nhanh theo mã SKU (S01, C001...) hoặc bấm nút 'Thêm sản phẩm' phía trên..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
              />
            </div>
            {searchResults.length > 0 && (
              <div className="mt-2 max-h-60 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
                {searchResults.map((p) => (
                  <div key={p.id} className="p-2.5 text-xs">
                    <div className="font-bold text-slate-900">
                      [{p.code}] {p.name}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {p.variants.map((v, vi) => (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => handleAddVariant(p, vi)}
                          className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-700 hover:text-white"
                        >
                          <Plus className="h-3 w-3" />
                          {v.sku} ({v.variantName}) —{" "}
                          {formatVnd(v.wholesalePrice ?? 0)}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Grouped Product List */}
        <div className="divide-y divide-slate-200">
          {groupOrderItems(items).map((catGroup) => (
            <div key={catGroup.categoryKey}>
              {/* Category Header */}
              <div className="flex items-center justify-between bg-slate-100/90 px-4 py-2 text-[11px] font-extrabold uppercase tracking-wide text-slate-700">
                <span>{catGroup.categoryName}</span>
                <span className="tabular-nums text-teal-800">
                  {catGroup.productCount} mẫu · Tổng {catGroup.totalQty} SP ·{" "}
                  {formatVnd(catGroup.totalAmount)}
                </span>
              </div>

              {/* Products inside Category */}
              <div className="divide-y divide-slate-200/80">
                {catGroup.products.map((prodGroup) => (
                  <div key={prodGroup.groupKey} className="p-3 sm:p-4">
                    {/* Product Group Header */}
                    <div className="flex flex-wrap items-start justify-between gap-2.5">
                      <div className="flex min-w-0 flex-1 items-start gap-2.5">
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
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {prodGroup.productCode && (
                              <span className="rounded bg-teal-50 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-teal-800 ring-1 ring-teal-200/80">
                                {prodGroup.productCode}
                              </span>
                            )}
                            <span className="text-xs font-extrabold text-slate-900 sm:text-sm">
                              {prodGroup.productName}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                            <span className="rounded-full bg-teal-700 px-2 py-0.5 font-extrabold text-white tabular-nums">
                              Tổng SL: {prodGroup.totalQty}{" "}
                              {prodGroup.items[0]?.packUnit || "Cái"}
                            </span>
                            <span className="font-semibold text-slate-500">
                              {prodGroup.items.length} phân loại
                            </span>
                            <span className="font-extrabold tabular-nums text-teal-800">
                              {formatVnd(prodGroup.totalAmount)}
                            </span>
                          </div>
                        </div>
                      </div>

                      {order.canMutate !== false && (
                        <button
                          type="button"
                          onClick={() => {
                            setPickerTarget({
                              productId: prodGroup.productId,
                              productCode: prodGroup.productCode,
                              productName: prodGroup.productName,
                            });
                            setPickerOpen(true);
                          }}
                          className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-teal-300 bg-teal-50 px-2.5 py-1.5 text-[11px] font-bold text-teal-800 hover:bg-teal-700 hover:text-white transition"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Thêm phân loại
                        </button>
                      )}
                    </div>

                    {/* Variants List inside Product (editable, clean on both mobile & desktop) */}
                    <div className="mt-2.5 space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2 sm:ml-14 sm:p-2.5">
                      {prodGroup.items.map((item) => (
                        <div
                          key={item.key}
                          className="flex flex-col gap-2 rounded-xl bg-white p-2.5 text-xs shadow-2xs ring-1 ring-slate-200/70 md:flex-row md:items-center md:justify-between"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-600">
                                {item.sku}
                              </span>
                              <span className="font-bold text-slate-900">
                                {item.variantName || "Mặc định"}
                              </span>
                            </div>
                            <input
                              type="text"
                              disabled={order.canMutate === false}
                              value={item.note}
                              onChange={(e) =>
                                setItems((prev) =>
                                  prev.map((x) =>
                                    x.key === item.key
                                      ? { ...x, note: e.target.value }
                                      : x
                                  )
                                )
                              }
                              placeholder="Ghi chú màu sắc / phân loại..."
                              className="w-full max-w-sm rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] focus:border-teal-600 focus:bg-white focus:outline-none disabled:opacity-60"
                            />
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 md:justify-end md:border-t-0 md:pt-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] font-semibold text-slate-400 md:hidden">
                                SL:
                              </span>
                              <input
                                type="number"
                                min={1}
                                disabled={order.canMutate === false}
                                value={item.quantity}
                                onChange={(e) =>
                                  setItems((prev) =>
                                    prev.map((x) =>
                                      x.key === item.key
                                        ? {
                                            ...x,
                                            quantity: Math.max(
                                              1,
                                              parseInt(e.target.value || "1", 10)
                                            ),
                                          }
                                        : x
                                    )
                                  )
                                }
                                className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-right font-extrabold tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none disabled:opacity-60"
                              />
                              <span className="text-[10px] text-slate-400">×</span>
                              <input
                                type="number"
                                min={0}
                                step={1000}
                                disabled={order.canMutate === false}
                                value={item.unitPrice}
                                onChange={(e) =>
                                  setItems((prev) =>
                                    prev.map((x) =>
                                      x.key === item.key
                                        ? {
                                            ...x,
                                            unitPrice: Math.max(
                                              0,
                                              parseInt(e.target.value || "0", 10)
                                            ),
                                          }
                                        : x
                                    )
                                  )
                                }
                                className="w-24 rounded-lg border border-slate-200 px-2 py-1 text-right font-bold tabular-nums text-teal-700 focus:border-teal-600 focus:outline-none disabled:opacity-60"
                              />
                            </div>

                            <div className="flex items-center gap-2">
                              <span className="min-w-[82px] text-right font-extrabold tabular-nums text-slate-900">
                                {formatVnd(item.quantity * item.unitPrice)}
                              </span>
                              {order.canMutate !== false && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setItems((prev) =>
                                      prev.filter((x) => x.key !== item.key)
                                    )
                                  }
                                  className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                  title="Xóa phân loại này"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              )}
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

        {/* Commercial adjustments */}
        <div className="grid grid-cols-1 gap-4 border-t border-slate-200 bg-slate-50 p-5 md:grid-cols-12">
          <div className="space-y-2 md:col-span-7">
            <label className="block text-xs font-bold text-slate-700">
              Ghi chú sau khi trao đổi Zalo với khách
            </label>
            <textarea
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div className="space-y-2.5 text-xs md:col-span-5">
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Tiền hàng tạm tính</span>
              <strong className="tabular-nums text-slate-900">
                {formatVnd(subtotal)}
              </strong>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600">Phí vận chuyển (VND)</span>
              <input
                type="number"
                min={0}
                step={5000}
                value={shippingFee}
                onChange={(e) =>
                  setShippingFee(Math.max(0, parseInt(e.target.value || "0", 10)))
                }
                className="w-28 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-right font-bold tabular-nums"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600">Chiết khấu thêm (VND)</span>
              <input
                type="number"
                min={0}
                step={5000}
                value={discountAmount}
                onChange={(e) =>
                  setDiscountAmount(
                    Math.max(0, parseInt(e.target.value || "0", 10))
                  )
                }
                className="w-28 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-right font-bold tabular-nums text-emerald-700"
              />
            </div>
            <div className="flex items-center justify-between border-t border-slate-200 pt-2 text-base font-bold text-slate-900">
              <span>Tổng tiền cần thanh toán</span>
              <span className="tabular-nums text-teal-700">
                {formatVnd(totalAmount)}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-600">
              <span>Còn lại phải thu sau cọc ({formatVnd(depositAmount)})</span>
              <strong className="tabular-nums text-slate-900">
                {formatVnd(Math.max(0, totalAmount - depositAmount))}
              </strong>
            </div>

            {error && (
              <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}
            {savedMsg && (
              <div className="flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                <Check className="h-4 w-4" />
                {savedMsg}
              </div>
            )}

            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 py-3 text-sm font-bold text-white shadow-sm hover:bg-teal-800 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? "Đang lưu xác nhận..." : "Lưu xác nhận đơn hàng"}
            </button>
          </div>
        </div>
      </div>

      {/* E-Invoice Management & PDF Upload Panel */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <FileText className="h-4.5 w-4.5 text-teal-700" />
            <h2 className="text-sm font-bold text-slate-900">
              Hóa đơn điện tử (PDF) cho đơn hàng
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {order.invoiceStatus === "ISSUED" ? (
              <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
                Đã phát hành PDF chính thức
              </span>
            ) : order.invoiceStatus === "CUSTOMER_CONFIRMED" ? (
              <span className="rounded-full bg-teal-100 px-2.5 py-1 text-[11px] font-bold text-teal-800">
                Khách đã xác nhận bản nháp — Sẵn sàng xuất
              </span>
            ) : order.invoiceStatus === "DRAFT_SENT" ? (
              <span className="rounded-full bg-blue-100 px-2.5 py-1 text-[11px] font-bold text-blue-800">
                Đã gửi bản nháp — Chờ khách duyệt
              </span>
            ) : order.invoiceStatus === "CUSTOMER_REJECTED" ? (
              <span className="rounded-full bg-rose-100 px-2.5 py-1 text-[11px] font-bold text-rose-800">
                Khách yêu cầu chỉnh sửa bản nháp
              </span>
            ) : order.invoiceStatus === "REQUESTED" ? (
              <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-800">
                Khách đang yêu cầu xuất HĐĐT
              </span>
            ) : (
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-500">
                Khách chưa yêu cầu
              </span>
            )}
            <Link
              href="/admin/invoices"
              className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-teal-800 hover:bg-teal-100"
            >
              Mở trang duyệt HĐĐT 2 bước
              <ExternalLink className="h-3 w-3" />
            </Link>
          </div>
        </div>

        {order.invoiceStatus === "CUSTOMER_REJECTED" && order.invoiceRejectReason && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <div>
              <div className="font-bold">Lý do khách từ chối bản nháp:</div>
              <p className="mt-0.5">{order.invoiceRejectReason}</p>
            </div>
          </div>
        )}

        {order.invoiceStatus === "CUSTOMER_CONFIRMED" && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            Khách hàng đã xác nhận thông tin hóa đơn nháp là chính xác. Admin có thể xuất hóa đơn chính thức và tải file PDF bên dưới!
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
          {/* Customer Tax Info */}
          <div className="space-y-2 rounded-xl border border-slate-100 bg-slate-50 p-4 text-xs md:col-span-6">
            <div className="font-bold text-slate-800">
              Thông tin xuất hóa đơn của khách:
            </div>
            {order.invoiceBusinessName || order.invoiceTaxCode ? (
              <div className="space-y-1 text-slate-700">
                <div>
                  <span className="text-slate-500">Đơn vị / HKD: </span>
                  <strong>{order.invoiceBusinessName || "—"}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Mã số thuế: </span>
                  <strong className="font-mono">{order.invoiceTaxCode || "—"}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Địa chỉ: </span>
                  <span>{order.invoiceTaxAddress || "—"}</span>
                </div>
                <div>
                  <span className="text-slate-500">Email nhận HĐ: </span>
                  <strong>{order.invoiceEmail || "—"}</strong>
                </div>
              </div>
            ) : (
              <p className="text-slate-500">
                Khách chưa gửi yêu cầu xuất hóa đơn cho đơn này (Admin vẫn có
                thể chủ động tải PDF lên nếu cần).
              </p>
            )}

            {order.invoiceDraftFileName && (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3">
                <a
                  href={`/api/orders/${order.id}/invoice?type=draft`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-800 hover:bg-blue-100"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Xem bản nháp ({order.invoiceDraftFileName})
                </a>
              </div>
            )}

            {order.invoiceStatus === "ISSUED" && (
              <div className="mt-3 flex items-center gap-2 border-t border-slate-200 pt-3">
                <a
                  href={`/api/orders/${order.id}/invoice`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Xem PDF đã tải lên ({order.invoiceFileName || "HoaDon.pdf"})
                </a>
              </div>
            )}
          </div>

          {/* Upload Form */}
          <form onSubmit={handleUploadInvoice} className="space-y-3 text-xs md:col-span-6">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Số / Ký hiệu hóa đơn (tùy chọn)
              </label>
              <input
                type="text"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                placeholder="VD: 1C26TPT-0000123"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Chọn file Hóa đơn điện tử (PDF, tối đa 10MB) *
              </label>
              <input
                type="file"
                accept="application/pdf,.pdf"
                onChange={(e) => setInvoiceFile(e.target.files?.[0] || null)}
                className="block w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-teal-700 file:px-3 file:py-1 file:text-xs file:font-bold file:text-white hover:file:bg-teal-800"
              />
            </div>

            {invoiceError && (
              <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {invoiceError}
              </div>
            )}
            {invoiceMsg && (
              <div className="flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                <Check className="h-4 w-4" />
                {invoiceMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={uploadingInvoice || !invoiceFile}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <Upload className="h-4 w-4" />
              {uploadingInvoice
                ? "Đang tải PDF lên..."
                : order.invoiceStatus === "ISSUED"
                  ? "Thay thế file Hóa đơn PDF"
                  : "Tải lên Hóa đơn PDF & Gửi khách"}
            </button>
          </form>
        </div>
      </div>

      {/* Product & Variant Picker Modal (Single Product OR Square-Grid Catalog with scroll memory) */}
      <AdminOrderProductPickerModal
        open={pickerOpen}
        initialProductTarget={pickerTarget}
        existingQtyByVariantId={
          new Map(
            items
              .filter((i): i is EditableItem & { variantId: string } =>
                Boolean(i.variantId)
              )
              .map((i) => [i.variantId, i.quantity])
          )
        }
        existingQtyByProductId={(() => {
          const map = new Map<string, number>();
          for (const i of items) {
            if (i.productId) {
              map.set(i.productId, (map.get(i.productId) || 0) + i.quantity);
            }
          }
          return map;
        })()}
        onClose={() => setPickerOpen(false)}
        onAddSelections={handleAddSelections}
      />

      <DeleteOrderOtpModal
        open={deleteModalOpen}
        targets={
          order
            ? [
                {
                  id: order.id,
                  orderCode: order.orderCode,
                  shopName: order.shippingName,
                  totalAmount,
                },
              ]
            : []
        }
        onClose={() => setDeleteModalOpen(false)}
        onDeleted={() => {
          router.push("/admin/orders");
          router.refresh();
        }}
      />
    </div>
  );
}
