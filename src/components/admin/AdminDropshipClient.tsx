"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Check,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  Film,
  KeyRound,
  Loader2,
  MessageCircle,
  Package,
  PlugZap,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  ScanLine,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Upload,
  UserCheck,
  UserPlus,
  Wallet,
  Webhook,
  X,
} from "lucide-react";
import {
  ALL_DROPSHIP_SCOPES,
  DROPSHIP_SCOPE_LABELS,
  type DropshipScope,
} from "@/lib/dropship";
import { ADAPTER_PLATFORM_LIST } from "@/lib/dropship-adapters";

interface ApiKeyRow {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string;
  ipWhitelist: string;
  lastUsedAt: string | null;
  lastUsedIp: string;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

interface PartnerRow {
  id: string;
  code: string;
  name: string;
  contactName: string;
  zaloPhone: string;
  phone: string;
  email: string;
  address: string;
  channels: string;
  billingNote: string;
  internalNote: string;
  status: "ACTIVE" | "SUSPENDED";
  ownerAdminTag: string;
  safetyStockBuffer: number;
  creditLimit: number;
  packingFeePerItem?: number;
  partnerStockUnits?: number;
  debtBalance: number;
  totalOrderedAmount: number;
  totalPaidAmount: number;
  rateLimitPerMin: number;
  webhookUrl: string;
  webhookSecret: string;
  webhookEnabled: boolean;
  orderCount: number;
  ledgerCount: number;
  dropProductCount?: number;
  grossProfit30d?: number;
  loginUser?: {
    id: string;
    phone: string;
    email: string | null;
    fullName: string;
    role?: string;
    status: string;
    mustChangePassword: boolean;
    lastLoginAt: string | null;
  } | null;
  apiKeys: ApiKeyRow[];
  createdAt: string;
}

interface DropshipOrderRow {
  id: string;
  orderCode: string;
  externalOrderCode: string | null;
  dropshipPartner: { code: string; name: string; zaloPhone: string } | null;
  status: string;
  shippingName: string;
  shippingPhone: string;
  blindShipping: boolean;
  carrierName: string;
  trackingCode: string;
  shippingLabelUrl: string;
  shippingLabelFileName: string;
  shippingLabelStorageKey: string;
  subtotal?: number;
  packingFee?: number;
  totalAmount: number;
  returnStatus?: string;
  returnFaultParty?: string;
  returnNote?: string;
  returnVideoStorageKey?: string;
  returnVideoFileName?: string;
  returnVideoExpiresAt?: string | null;
  returnDisputeStatus?: string;
  returnDisputeNote?: string;
  createdAt: string;
  items?: Array<{
    id?: string;
    variantId?: string;
    sku: string;
    productName: string;
    variantName: string;
    quantity: number;
    stockSource?: string;
    imageUrl: string;
  }>;
  _count: { items: number };
}

interface ApiLogRow {
  id: string;
  method: string;
  endpoint: string;
  statusCode: number;
  errorCode: string;
  durationMs: number;
  ipAddress: string;
  metaJson: string;
  createdAt: string;
  partner: { code: string; name: string } | null;
}

interface WebhookRow {
  id: string;
  eventType: string;
  endpointUrl: string;
  status: string;
  httpStatus: number | null;
  durationMs: number | null;
  attempts: number;
  lastError: string;
  createdAt: string;
  partner: { code: string; name: string };
}

interface DebtLedgerRow {
  id: string;
  type: string;
  amount: number;
  balanceAfter: number;
  paymentMethod: string;
  referenceCode: string;
  note: string;
  createdAt: string;
}

interface SummaryData {
  totalPartners: number;
  activePartners: number;
  totalActiveKeys: number;
  totalDebtBalance: number;
  totalPaidAmount: number;
  totalOrderedAmount: number;
  revenue30d: number;
  packingFees30d?: number;
  grossProfit30d?: number;
  grossMargin30d?: number;
  validOrders30d: number;
  cancelledOrders30d: number;
  cancelRate30d: number;
  returnedOrders30d?: number;
  returnRate30d?: number;
  warehouseFault30d?: number;
  sellerFault30d?: number;
  disputedReturnsCount?: number;
  totalPartnerStockUnits?: number;
  apiCalls24h: number;
  apiErrors24h: number;
  apiErrorRate24h: number;
  avgLatencyMs: number;
  rateLimited24h: number;
  oosRejects24h: number;
}

function fmtVnd(n: number) {
  return `${n.toLocaleString("vi-VN")} đ`;
}

function fmtTime(iso: string | null) {
  if (!iso) return "Chưa dùng";
  return new Date(iso).toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function cleanZaloPhone(phone: string) {
  return phone.replace(/[^0-9]/g, "");
}

export function AdminDropshipClient() {
  const [tab, setTab] = useState<
    "partners" | "orders" | "keys" | "adapters" | "telemetry" | "docs"
  >("partners");
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<SummaryData | null>(null);
  const [partners, setPartners] = useState<PartnerRow[]>([]);
  const [orders, setOrders] = useState<DropshipOrderRow[]>([]);
  const [withdrawals, setWithdrawals] = useState<
    Array<{
      id: string;
      status: string;
      itemsJson: string;
      totalUnits: number;
      shippingAddress: string;
      trackingCode: string;
      note: string;
      adminNote: string;
      createdAt: string;
      partner: { id: string; code: string; name: string; zaloPhone: string };
    }>
  >([]);
  const [updatingWithdrawalId, setUpdatingWithdrawalId] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanCode, setScanCode] = useState("");
  const [scannerError, setScannerError] = useState("");
  const scannerVideoRef = useRef<HTMLVideoElement | null>(null);
  const scannerStreamRef = useRef<MediaStream | null>(null);

  // Partner Drop Products Viewer Modal state
  const [dropCatalogPartner, setDropCatalogPartner] = useState<PartnerRow | null>(null);
  const [loadingDropCatalog, setLoadingDropCatalog] = useState(false);
  const [dropCatalogSearch, setDropCatalogSearch] = useState("");
  const [dropCatalogFilter, setDropCatalogFilter] = useState<
    "ALL" | "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK"
  >("ALL");
  const [removingDropProdId, setRemovingDropProdId] = useState<string | null>(null);
  const [dropCatalogData, setDropCatalogData] = useState<{
    stats: {
      totalProducts: number;
      totalSkus: number;
      oosSkus: number;
      lowSkus: number;
      totalPartnerStock: number;
    };
    products: Array<{
      id: string;
      code: string;
      name: string;
      imageUrl: string;
      isActive: boolean;
      categoryName: string;
      minPrice: number;
      totalStock: number;
      sold30d: number;
      addedAt: string;
      variants: Array<{
        id: string;
        sku: string;
        variantName: string;
        wholesalePrice: number;
        rawStockQty: number;
        availableQty: number;
        partnerStockQty: number;
        sold30d: number;
        imageUrl: string;
      }>;
    }>;
  } | null>(null);

  const openDropCatalogModal = async (p: PartnerRow) => {
    setDropCatalogPartner(p);
    setDropCatalogSearch("");
    setDropCatalogFilter("ALL");
    setDropCatalogData(null);
    setLoadingDropCatalog(true);
    try {
      const res = await fetch(`/api/admin/dropship/partners/${p.id}/products`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error || "Không thể tải danh sách SP Drop");
        setDropCatalogPartner(null);
        return;
      }
      setDropCatalogData({
        stats: data.stats,
        products: data.products || [],
      });
    } finally {
      setLoadingDropCatalog(false);
    }
  };

  const handleRemovePartnerDropProduct = async (productId: string, productName: string) => {
    if (!dropCatalogPartner) return;
    if (!window.confirm(`Gỡ "${productName}" khỏi danh mục Drop của ${dropCatalogPartner.name}?`)) {
      return;
    }
    setRemovingDropProdId(productId);
    try {
      const res = await fetch(
        `/api/admin/dropship/partners/${dropCatalogPartner.id}/products?productId=${encodeURIComponent(
          productId
        )}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        showToast("ok", `Đã gỡ "${productName}" khỏi danh mục Drop của đối tác`);
        await openDropCatalogModal(dropCatalogPartner);
        await loadData();
      }
    } finally {
      setRemovingDropProdId(null);
    }
  };
  const [logs, setLogs] = useState<ApiLogRow[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookRow[]>([]);
  const [endpointStats, setEndpointStats] = useState<
    Array<{ endpoint: string; calls: number; errors: number; avgMs: number }>
  >([]);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // Partner create/edit modal
  const [partnerModalOpen, setPartnerModalOpen] = useState(false);
  const [editingPartner, setEditingPartner] = useState<PartnerRow | null>(null);
  const [savingPartner, setSavingPartner] = useState(false);
  const [pForm, setPForm] = useState({
    code: "",
    name: "",
    contactName: "",
    zaloPhone: "",
    email: "",
    address: "",
    channels: "Shopee, TikTok Shop",
    billingNote: "",
    internalNote: "",
    safetyStockBuffer: "0",
    creditLimit: "0",
    packingFeePerItem: "0",
    rateLimitPerMin: "120",
    webhookUrl: "",
    webhookEnabled: false,
    status: "ACTIVE" as "ACTIVE" | "SUSPENDED",
  });

  // API Key creation modal
  const [keyModalPartner, setKeyModalPartner] = useState<PartnerRow | null>(null);
  const [keyName, setKeyName] = useState("Production Sync");
  const [keyScopes, setKeyScopes] = useState<DropshipScope[]>([
    "inventory:read",
    "catalog:read",
    "orders:read",
    "orders:write",
  ]);
  const [keyIpWhitelist, setKeyIpWhitelist] = useState("");
  const [keyExpiresDays, setKeyExpiresDays] = useState("0");
  const [creatingKey, setCreatingKey] = useState(false);
  const [revealedKey, setRevealedKey] = useState<{
    rawKey: string;
    partnerName: string;
    keyName: string;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Debt settlement & ledger modal
  const [debtPartner, setDebtPartner] = useState<PartnerRow | null>(null);
  const [debtLedger, setDebtLedger] = useState<DebtLedgerRow[]>([]);
  const [loadingLedger, setLoadingLedger] = useState(false);
  const [debtType, setDebtType] = useState<"PAYMENT_RECEIVED" | "MANUAL_ADJUSTMENT">(
    "PAYMENT_RECEIVED"
  );
  const [debtAmount, setDebtAmount] = useState("");
  const [debtRef, setDebtRef] = useState("");
  const [debtNote, setDebtNote] = useState("");
  const [savingDebt, setSavingDebt] = useState(false);
  const [testingWebhookId, setTestingWebhookId] = useState<string | null>(null);
  const [handoverPartnerId, setHandoverPartnerId] = useState("");
  const [webhookLang, setWebhookLang] = useState<"node" | "php" | "python">("node");

  // Bulk Label Print & Picking List state
  const [selectedOrderIds, setSelectedOrderIds] = useState<Set<string>>(() => new Set());
  const [mergingLabels, setMergingLabels] = useState(false);
  const [pickingListOpen, setPickingListOpen] = useState(false);

  // Fast Retail Order Status & Return Inspection Modal state
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>("ALL");
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [inspectOrder, setInspectOrder] = useState<DropshipOrderRow | null>(null);
  const [inspectFault, setInspectFault] = useState<
    "SELLER_OR_CARRIER" | "WAREHOUSE_FAULT"
  >("SELLER_OR_CARRIER");
  const [inspectRestockMain, setInspectRestockMain] = useState(true);
  const [inspectNote, setInspectNote] = useState("");
  const [inspectItems, setInspectItems] = useState<
    Array<{
      orderItemId: string;
      variantId: string;
      sku: string;
      productName: string;
      variantName: string;
      orderedQty: number;
      goodQty: number;
      damagedQty: number;
      conditionNote: string;
    }>
  >([]);
  const [videoUploading, setVideoUploading] = useState(false);
  const [uploadedVideoKey, setUploadedVideoKey] = useState("");
  const [uploadedVideoName, setUploadedVideoName] = useState("");
  const [uploadedVideoMime, setUploadedVideoMime] = useState("");
  const [savingInspect, setSavingInspect] = useState(false);

  const handleQuickOrderStatus = async (orderId: string, nextStatus: string) => {
    setUpdatingOrderId(orderId);
    try {
      const res = await fetch(`/api/admin/dropship/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error || "Không thể cập nhật trạng thái đơn");
        return;
      }
      showToast("ok", `Đã chuyển trạng thái đơn sang ${nextStatus}`);
      await loadData();
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const openInspectModal = (o: DropshipOrderRow) => {
    setInspectOrder(o);
    setInspectFault(
      o.returnFaultParty === "WAREHOUSE_FAULT"
        ? "WAREHOUSE_FAULT"
        : "SELLER_OR_CARRIER"
    );
    setInspectRestockMain(true);
    setInspectNote(o.returnNote || "");
    setUploadedVideoKey(o.returnVideoStorageKey || "");
    setUploadedVideoName(o.returnVideoFileName || "");
    setUploadedVideoMime("");
    setInspectItems(
      (o.items || []).map((it) => ({
        orderItemId: it.id || "",
        variantId: it.variantId || "",
        sku: it.sku,
        productName: it.productName,
        variantName: it.variantName,
        orderedQty: it.quantity,
        goodQty: it.quantity,
        damagedQty: 0,
        conditionNote: "",
      }))
    );
  };

  const handleUploadReturnVideo = async (file: File) => {
    if (!inspectOrder) return;
    if (file.size > 50 * 1024 * 1024) {
      showToast("err", "Video vượt quá 50MB. Vui lòng nén video trước khi tải lên.");
      return;
    }
    setVideoUploading(true);
    try {
      const mimeType = file.type || "video/mp4";
      const presignRes = await fetch(
        `/api/admin/dropship/orders/${inspectOrder.id}/return`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "GET_VIDEO_UPLOAD_URL",
            contentType: mimeType,
            fileSize: file.size,
          }),
        }
      );
      const presignData = await presignRes.json();
      if (!presignRes.ok) {
        showToast("err", presignData.error || "Không thể khởi tạo link tải video");
        return;
      }

      // Direct browser PUT to R2 presigned URL (bypasses Vercel 4.5MB limit)
      let uploadOk = false;
      try {
        const putRes = await fetch(presignData.uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": mimeType },
          body: file,
        });
        uploadOk = putRes.ok;
      } catch {
        uploadOk = false;
      }

      // Fallback for small files (<= 4MB) if R2 bucket CORS is not yet configured
      if (!uploadOk && file.size <= 4 * 1024 * 1024) {
        const fbRes = await fetch(
          `/api/admin/dropship/orders/${inspectOrder.id}/return?key=${encodeURIComponent(
            presignData.storageKey
          )}`,
          {
            method: "PUT",
            headers: { "Content-Type": mimeType },
            body: file,
          }
        );
        uploadOk = fbRes.ok;
      }

      if (!uploadOk) {
        showToast(
          "err",
          "Tải video lên R2 thất bại. Kiểm tra cấu hình CORS (cho phép PUT từ domain) trên bucket R2 private."
        );
        return;
      }

      setUploadedVideoKey(presignData.storageKey);
      setUploadedVideoName(file.name);
      setUploadedVideoMime(mimeType);
      showToast("ok", `Đã tải video "${file.name}" lên R2 (tự xóa sau 15 ngày)!`);
    } finally {
      setVideoUploading(false);
    }
  };

  const handleSubmitInspection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectOrder) return;
    setSavingInspect(true);
    try {
      const res = await fetch(
        `/api/admin/dropship/orders/${inspectOrder.id}/return`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "INSPECT_RETURN",
            faultParty: inspectFault,
            restockMainOnWarehouseFault: inspectRestockMain,
            returnNote: inspectNote,
            videoStorageKey: uploadedVideoKey || undefined,
            videoFileName: uploadedVideoName || undefined,
            videoMimeType: uploadedVideoMime || undefined,
            items: inspectItems.map((it) => ({
              orderItemId: it.orderItemId,
              variantId: it.variantId,
              sku: it.sku,
              productName: it.productName,
              variantName: it.variantName,
              goodQty: it.goodQty,
              damagedQty: it.damagedQty,
              conditionNote: it.conditionNote,
            })),
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error || "Không thể xác nhận kiểm hàng hoàn");
        return;
      }
      showToast(
        "ok",
        inspectFault === "WAREHOUSE_FAULT"
          ? "Đã xác nhận LỖI KHO — Hoàn 100% tiền hàng & phí đóng gói vào công nợ!"
          : "Đã xác nhận hàng hoàn — Nhập sản phẩm nguyên vẹn vào Kho riêng đối tác (giữ phí đóng gói)!"
      );
      setInspectOrder(null);
      await loadData();
    } finally {
      setSavingInspect(false);
    }
  };

  const handleResolveDispute = async () => {
    if (!inspectOrder) return;
    setSavingInspect(true);
    try {
      const res = await fetch(
        `/api/admin/dropship/orders/${inspectOrder.id}/return`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "RESOLVE_DISPUTE",
            resolutionNote:
              inspectNote.trim() || "Kho đã đối chiếu video và xử lý khiếu nại.",
          }),
        }
      );
      if (res.ok) {
        showToast("ok", "Đã đánh dấu giải quyết khiếu nại đơn hoàn!");
        setInspectOrder(null);
        await loadData();
      }
    } finally {
      setSavingInspect(false);
    }
  };

  const toggleSelectOrder = (id: string) => {
    setSelectedOrderIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkPrintLabels = async () => {
    setMergingLabels(true);
    try {
      const ids = Array.from(selectedOrderIds);
      const res = await fetch("/api/admin/dropship/orders/bulk-labels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(ids.length > 0 ? { orderIds: ids } : {}),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        showToast("err", data.error || "Không thể ghép file PDF vận đơn");
        return;
      }
      const mergedCount = res.headers.get("X-Merged-Orders-Count") || "";
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener,noreferrer");
      showToast(
        "ok",
        `Đã ghép thành công ${mergedCount || ""} phiếu vận đơn thành 1 file PDF!`
      );
    } finally {
      setMergingLabels(false);
    }
  };

  const pickingListOrders =
    selectedOrderIds.size > 0
      ? orders.filter((o) => selectedOrderIds.has(o.id))
      : orders.filter((o) =>
          ["PENDING", "CONFIRMED", "PACKING"].includes(o.status)
        );

  const pickingSummary = (() => {
    const map = new Map<
      string,
      {
        sku: string;
        productName: string;
        variantName: string;
        imageUrl: string;
        totalQty: number;
        orderCodes: string[];
      }
    >();
    for (const o of pickingListOrders) {
      for (const it of o.items || []) {
        const prev = map.get(it.sku);
        if (prev) {
          prev.totalQty += it.quantity;
          if (!prev.orderCodes.includes(o.orderCode)) {
            prev.orderCodes.push(o.orderCode);
          }
        } else {
          map.set(it.sku, {
            sku: it.sku,
            productName: it.productName,
            variantName: it.variantName,
            imageUrl: it.imageUrl,
            totalQty: it.quantity,
            orderCodes: [o.orderCode],
          });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.sku.localeCompare(b.sku, "vi", { numeric: true })
    );
  })();

  // Dropship Login Account Modal state
  const [accountPartner, setAccountPartner] = useState<PartnerRow | null>(null);
  const [accPhone, setAccPhone] = useState("");
  const [accEmail, setAccEmail] = useState("");
  const [accPassword, setAccPassword] = useState("");
  const [savingAccount, setSavingAccount] = useState(false);
  const [existingDealerMatch, setExistingDealerMatch] = useState<{
    id: string;
    fullName: string;
    shopName: string;
    phone: string;
    zaloPhone: string;
    email: string | null;
    address: string;
    role: string;
    status: string;
    orderCount: number;
  } | null>(null);
  const [syncTargetRole, setSyncTargetRole] = useState<"DROPSHIP" | "CUSTOMER">(
    "DROPSHIP"
  );
  const [syncResetPassword, setSyncResetPassword] = useState(false);

  const openAccountModal = (p: PartnerRow) => {
    setAccountPartner(p);
    setExistingDealerMatch(null);
    setSyncTargetRole("DROPSHIP");
    setSyncResetPassword(false);
    setAccPhone(p.loginUser?.phone || p.zaloPhone || "");
    setAccEmail(p.loginUser?.email || p.email || "");
    // Generate a clean strong default password
    const rand = Math.floor(1000 + Math.random() * 9000);
    setAccPassword(`Drop@${rand}`);
  };

  const handleAccountSubmit = async (
    action: "CREATE" | "RESET_PASSWORD" | "TOGGLE_STATUS" | "SWITCH_ROLE",
    opts?: {
      nextStatus?: "ACTIVE" | "SUSPENDED";
      targetRole?: "DROPSHIP" | "CUSTOMER";
      confirmSyncExisting?: boolean;
    }
  ) => {
    if (!accountPartner) return;
    setSavingAccount(true);
    try {
      const payload =
        action === "CREATE"
          ? {
              action: "CREATE",
              partnerId: accountPartner.id,
              phone: accPhone,
              email: accEmail,
              fullName: accountPartner.contactName || accountPartner.name,
              password: accPassword,
              confirmSyncExisting: Boolean(opts?.confirmSyncExisting),
              targetRole: syncTargetRole,
              resetPasswordOnSync: syncResetPassword,
            }
          : action === "SWITCH_ROLE"
            ? {
                action: "SWITCH_ROLE",
                partnerId: accountPartner.id,
                targetRole: opts?.targetRole || "DROPSHIP",
              }
            : action === "RESET_PASSWORD"
              ? {
                  action: "RESET_PASSWORD",
                  partnerId: accountPartner.id,
                  password: accPassword,
                }
              : {
                  action: "TOGGLE_STATUS",
                  partnerId: accountPartner.id,
                  status: opts?.nextStatus || "ACTIVE",
                };

      const res = await fetch("/api/admin/dropship/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error || "Không thể cập nhật tài khoản Dropship");
        return;
      }

      // Server detected existing dealer account with same phone -> show sync & role choice UI
      if (data.needsConfirmation && data.existingUser) {
        setExistingDealerMatch(data.existingUser);
        setSyncTargetRole("DROPSHIP");
        setSyncResetPassword(false);
        return;
      }

      if (action === "CREATE" && data.synced) {
        const roleLabel =
          syncTargetRole === "DROPSHIP" ? "Đối tác Dropship (/dropship)" : "Đại lý sỉ (/)";
        if (syncResetPassword) {
          const loginText = `[LyePet] Tài khoản ${accPhone} đã được đồng bộ sang ${roleLabel}:\n• Link đăng nhập: ${originBase}/login\n• SĐT: ${accPhone}\n• Mật khẩu mới: ${accPassword}`;
          copyText(loginText, "copy-drop-login");
        }
        showToast(
          "ok",
          `Đã đồng bộ hồ sơ từ tài khoản đại lý & đặt vai trò: ${roleLabel}!`
        );
      } else if (action === "CREATE" || action === "RESET_PASSWORD") {
        const loginText = `[LyePet Dropship] Tài khoản đăng nhập Cổng Dropship (${accountPartner.name}):\n• Link đăng nhập: ${originBase}/login\n• SĐT đăng nhập: ${accPhone}\n• Mật khẩu tạm: ${accPassword}\n(Hệ thống sẽ yêu cầu đổi mật khẩu riêng ở lần đăng nhập đầu tiên)`;
        copyText(loginText, "copy-drop-login");
        showToast(
          "ok",
          action === "CREATE"
            ? `Đã cấp tài khoản đăng nhập cho ${accountPartner.name} & copy sẵn tin nhắn gửi Zalo!`
            : `Đã đặt lại mật khẩu & copy sẵn tin nhắn gửi Zalo!`
        );
      } else if (action === "SWITCH_ROLE") {
        showToast(
          "ok",
          opts?.targetRole === "DROPSHIP"
            ? "Đã chuyển tài khoản sang Đối tác Dropship (/dropship)!"
            : "Đã chuyển tài khoản sang Đại lý sỉ (/)!"
        );
      } else {
        showToast(
          "ok",
          opts?.nextStatus === "ACTIVE"
            ? "Đã mở khóa tài khoản đăng nhập!"
            : "Đã tạm khóa tài khoản đăng nhập!"
        );
      }
      setAccountPartner(null);
      setExistingDealerMatch(null);
      await loadData();
    } finally {
      setSavingAccount(false);
    }
  };

  // Platform Adapter & SKU Mapping state
  const [skuMappings, setSkuMappings] = useState<
    Array<{
      id: string;
      partnerId: string;
      platform: string;
      externalSku: string;
      lyepetSku: string;
      partner: { code: string; name: string };
    }>
  >([]);
  const [mapPartnerId, setMapPartnerId] = useState("");
  const [mapPlatform, setMapPlatform] = useState("ALL");
  const [mapExternalSku, setMapExternalSku] = useState("");
  const [mapLyepetSku, setMapLyepetSku] = useState("");
  const [savingMapping, setSavingMapping] = useState(false);

  const loadSkuMappings = useCallback(async () => {
    const res = await fetch("/api/admin/dropship/sku-mappings", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setSkuMappings(data.mappings || []);
    }
  }, []);

  useEffect(() => {
    if (tab === "adapters") {
      loadSkuMappings();
    }
  }, [tab, loadSkuMappings]);

  const handleAddSkuMapping = async (e: React.FormEvent) => {
    e.preventDefault();
    const pid = mapPartnerId || partners[0]?.id;
    if (!pid) {
      showToast("err", "Vui lòng tạo ít nhất 1 đối tác Dropship trước");
      return;
    }
    setSavingMapping(true);
    try {
      const res = await fetch("/api/admin/dropship/sku-mappings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          partnerId: pid,
          platform: mapPlatform,
          externalSku: mapExternalSku,
          lyepetSku: mapLyepetSku,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error || "Không thể lưu Map SKU");
        return;
      }
      setMapExternalSku("");
      setMapLyepetSku("");
      showToast("ok", `Đã map ${data.mapping.externalSku} → ${data.mapping.lyepetSku}`);
      await loadSkuMappings();
    } finally {
      setSavingMapping(false);
    }
  };

  const handleDeleteSkuMapping = async (id: string) => {
    const res = await fetch(`/api/admin/dropship/sku-mappings?id=${id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setSkuMappings((prev) => prev.filter((m) => m.id !== id));
    }
  };

  const showToast = (type: "ok" | "err", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/dropship/partners", {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error || "Không thể tải dữ liệu Dropship");
        return;
      }
      setSummary(data.summary);
      setPartners(data.partners || []);
      setOrders(data.recentOrders || []);
      setWithdrawals(data.withdrawals || []);
      setLogs(data.recentLogs || []);
      setWebhooks(data.recentWebhooks || []);
      setEndpointStats(data.endpointStats || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const stopScannerCamera = useCallback(() => {
    if (scannerStreamRef.current) {
      scannerStreamRef.current.getTracks().forEach((t) => t.stop());
      scannerStreamRef.current = null;
    }
  }, []);

  const handleMatchScannedCode = useCallback(
    (rawCode: string) => {
      const q = rawCode.trim().toUpperCase();
      if (!q) return false;
      const found = orders.find(
        (o) =>
          o.trackingCode.toUpperCase() === q ||
          o.orderCode.toUpperCase() === q ||
          (o.externalOrderCode && o.externalOrderCode.toUpperCase() === q) ||
          (o.trackingCode && o.trackingCode.toUpperCase().includes(q))
      );
      if (found) {
        stopScannerCamera();
        setScannerOpen(false);
        setScanCode("");
        openInspectModal(found);
        showToast("ok", `Đã tìm thấy đơn ${found.orderCode} — Mở kiểm hàng hoàn!`);
        return true;
      }
      setScannerError(`Không tìm thấy đơn Dropship nào khớp mã "${rawCode}".`);
      return false;
    },
    [orders, stopScannerCamera]
  );

  useEffect(() => {
    if (!scannerOpen) {
      stopScannerCamera();
      return;
    }
    setScannerError("");
    let cancelled = false;
    let rafId = 0;

    async function startCamera() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setScannerError(
            "Trình duyệt không hỗ trợ camera trực tiếp. Bạn có thể dùng máy quét USB hoặc gõ mã vận đơn bên dưới."
          );
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        scannerStreamRef.current = stream;
        if (scannerVideoRef.current) {
          scannerVideoRef.current.srcObject = stream;
          await scannerVideoRef.current.play().catch(() => {});
        }

        const BD = (
          window as unknown as {
            BarcodeDetector?: new (opts?: { formats?: string[] }) => {
              detect: (src: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
            };
          }
        ).BarcodeDetector;

        if (!BD) {
          setScannerError(
            "Camera đang bật nhưng trình duyệt này chưa hỗ trợ BarcodeDetector tự động — vui lòng gõ hoặc dùng súng quét mã vạch USB vào ô bên dưới."
          );
          return;
        }

        const detector = new BD({
          formats: ["code_128", "code_39", "qr_code", "ean_13"],
        });

        const tick = async () => {
          if (cancelled || !scannerVideoRef.current) return;
          try {
            const codes = await detector.detect(scannerVideoRef.current);
            if (codes.length > 0 && codes[0].rawValue) {
              if (handleMatchScannedCode(codes[0].rawValue)) return;
            }
          } catch {
            // ignore transient frame errors
          }
          rafId = window.setTimeout(tick, 350);
        };
        rafId = window.setTimeout(tick, 400);
      } catch {
        setScannerError(
          "Không thể mở camera (chưa cấp quyền). Bạn vẫn có thể quét bằng súng mã vạch USB hoặc nhập tay bên dưới."
        );
      }
    }

    startCamera();
    return () => {
      cancelled = true;
      if (rafId) window.clearTimeout(rafId);
      stopScannerCamera();
    };
  }, [scannerOpen, handleMatchScannedCode, stopScannerCamera]);

  const handleUpdateWithdrawal = async (
    id: string,
    status: "APPROVED" | "SHIPPED" | "REJECTED"
  ) => {
    let trackingCode = "";
    let adminNote = "";
    if (status === "SHIPPED") {
      const input = window.prompt("Nhập mã vận đơn gửi hàng về shop (tùy chọn):", "");
      if (input === null) return;
      trackingCode = input.trim();
    } else if (status === "REJECTED") {
      const reason = window.prompt("Nhập lý do từ chối phiếu rút hàng:", "");
      if (reason === null) return;
      adminNote = reason.trim();
    }
    setUpdatingWithdrawalId(id);
    try {
      const res = await fetch("/api/admin/dropship/withdrawals", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status, trackingCode, adminNote }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error || "Không thể cập nhật phiếu rút hàng");
        return;
      }
      showToast("ok", `Đã cập nhật phiếu rút hàng → ${status}`);
      await loadData();
    } finally {
      setUpdatingWithdrawalId(null);
    }
  };

  const copyText = (text: string, id: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    });
  };

  const openCreatePartner = () => {
    setEditingPartner(null);
    setPForm({
      code: "",
      name: "",
      contactName: "",
      zaloPhone: "",
      email: "",
      address: "",
      channels: "Shopee, TikTok Shop",
      billingNote: "",
      internalNote: "",
      safetyStockBuffer: "0",
      creditLimit: "0",
      packingFeePerItem: "0",
      rateLimitPerMin: "120",
      webhookUrl: "",
      webhookEnabled: false,
      status: "ACTIVE",
    });
    setPartnerModalOpen(true);
  };

  const openEditPartner = (p: PartnerRow) => {
    setEditingPartner(p);
    setPForm({
      code: p.code,
      name: p.name,
      contactName: p.contactName,
      zaloPhone: p.zaloPhone,
      email: p.email,
      address: p.address,
      channels: p.channels,
      billingNote: p.billingNote,
      internalNote: p.internalNote,
      safetyStockBuffer: String(p.safetyStockBuffer),
      creditLimit: String(p.creditLimit),
      packingFeePerItem: String(p.packingFeePerItem ?? 0),
      rateLimitPerMin: String(p.rateLimitPerMin),
      webhookUrl: p.webhookUrl,
      webhookEnabled: p.webhookEnabled,
      status: p.status,
    });
    setPartnerModalOpen(true);
  };

  const handleSavePartner = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPartner(true);
    try {
      const payload = {
        code: pForm.code,
        name: pForm.name,
        contactName: pForm.contactName,
        zaloPhone: pForm.zaloPhone,
        email: pForm.email,
        address: pForm.address,
        channels: pForm.channels,
        billingNote: pForm.billingNote,
        internalNote: pForm.internalNote,
        safetyStockBuffer: Math.max(0, parseInt(pForm.safetyStockBuffer || "0", 10) || 0),
        creditLimit: Math.max(0, parseInt(pForm.creditLimit || "0", 10) || 0),
        packingFeePerItem: Math.max(0, parseInt(pForm.packingFeePerItem || "0", 10) || 0),
        rateLimitPerMin: Math.max(10, parseInt(pForm.rateLimitPerMin || "120", 10) || 120),
        webhookUrl: pForm.webhookUrl,
        webhookEnabled: pForm.webhookEnabled,
        status: pForm.status,
      };

      const url = editingPartner
        ? `/api/admin/dropship/partners/${editingPartner.id}`
        : "/api/admin/dropship/partners";
      const res = await fetch(url, {
        method: editingPartner ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error || "Không thể lưu đối tác");
        return;
      }
      setPartnerModalOpen(false);
      showToast(
        "ok",
        editingPartner
          ? `Đã cập nhật đối tác ${pForm.name}`
          : `Đã tạo đối tác Dropship ${data.partner?.code || ""}`
      );
      await loadData();
    } finally {
      setSavingPartner(false);
    }
  };

  const handleCreateApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyModalPartner) return;
    setCreatingKey(true);
    try {
      const res = await fetch("/api/admin/dropship/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          partnerId: keyModalPartner.id,
          name: keyName,
          scopes: keyScopes,
          ipWhitelist: keyIpWhitelist,
          expiresInDays: parseInt(keyExpiresDays || "0", 10) || 0,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error || "Không thể cấp API Key");
        return;
      }
      setRevealedKey({
        rawKey: data.rawKey,
        partnerName: keyModalPartner.name,
        keyName,
      });
      setKeyModalPartner(null);
      setKeyName("Production Sync");
      setKeyIpWhitelist("");
      setKeyExpiresDays("0");
      await loadData();
    } finally {
      setCreatingKey(false);
    }
  };

  const handleRevokeKey = async (keyId: string, prefix: string) => {
    if (
      !window.confirm(
        `Thu hồi ngay API Key ${prefix}...? Mọi kết nối dùng khóa này sẽ bị chặn lập tức.`
      )
    ) {
      return;
    }
    const res = await fetch(`/api/admin/dropship/keys?id=${keyId}`, {
      method: "DELETE",
    });
    if (res.ok) {
      showToast("ok", `Đã thu hồi khóa ${prefix}...`);
      await loadData();
    } else {
      const d = await res.json().catch(() => ({}));
      showToast("err", d.error || "Không thể thu hồi khóa");
    }
  };

  const openDebtModal = async (p: PartnerRow) => {
    setDebtPartner(p);
    setDebtType("PAYMENT_RECEIVED");
    setDebtAmount(p.debtBalance > 0 ? String(p.debtBalance) : "");
    setDebtRef("");
    setDebtNote(`Đối soát thanh toán qua Zalo - ${p.name}`);
    setLoadingLedger(true);
    try {
      const res = await fetch(`/api/admin/dropship/partners/${p.id}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (res.ok && data.partner?.debtLedger) {
        setDebtLedger(data.partner.debtLedger);
      }
    } finally {
      setLoadingLedger(false);
    }
  };

  const handleSubmitDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!debtPartner) return;
    const amt = parseInt(debtAmount.replace(/[^\d-]/g, ""), 10);
    if (!amt || Number.isNaN(amt)) {
      showToast("err", "Vui lòng nhập số tiền hợp lệ");
      return;
    }
    setSavingDebt(true);
    try {
      const res = await fetch("/api/admin/dropship/debt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          partnerId: debtPartner.id,
          type: debtType,
          amount: amt,
          paymentMethod:
            debtType === "PAYMENT_RECEIVED" ? "ZALO_BANK_TRANSFER" : "ADJUSTMENT",
          referenceCode: debtRef,
          note: debtNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error || "Không thể ghi nhận công nợ");
        return;
      }
      showToast(
        "ok",
        `Đã cập nhật công nợ ${debtPartner.name}. Số dư nợ mới: ${fmtVnd(data.debtBalance)}`
      );
      await loadData();
      // Refresh ledger
      await openDebtModal({
        ...debtPartner,
        debtBalance: data.debtBalance,
        totalPaidAmount: data.totalPaidAmount,
      });
    } finally {
      setSavingDebt(false);
    }
  };

  const handleTestWebhook = async (
    opts: { partnerId?: string; deliveryId?: string },
    keyId: string
  ) => {
    setTestingWebhookId(keyId);
    try {
      const res = await fetch("/api/admin/dropship/webhooks/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(opts),
      });
      const data = await res.json();
      if (data.ok) {
        showToast("ok", `Webhook thành công (HTTP ${data.httpStatus || 200})`);
      } else {
        showToast("err", data.error || "Webhook thất bại");
      }
      await loadData();
    } finally {
      setTestingWebhookId(null);
    }
  };

  const buildZaloDebtReportText = (p: PartnerRow) => {
    return `[LyePet WholeSale] Báo cáo công nợ Dropship đối tác ${p.name} (${p.code}):\n• Tổng phát sinh: ${fmtVnd(p.totalOrderedAmount)}\n• Đã thanh toán: ${fmtVnd(p.totalPaidAmount)}\n• Công nợ hiện tại cần thanh toán: ${fmtVnd(p.debtBalance)}\nAnh/chị kiểm tra đối soát và chuyển khoản giúp kho nhé!`;
  };

  const allKeysFlat = partners.flatMap((p) =>
    p.apiKeys.map((k) => ({ ...k, partner: p }))
  );

  const originBase =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://wholesale.lyepet.com";

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900">
              Đối tác Dropship & Public API
            </h1>
            <span className="rounded-full bg-teal-100 px-2 py-0.5 text-[10px] font-bold uppercase text-teal-800">
              v1 Live
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Quản lý hồ sơ đối tác Dropship tách biệt đại lý sỉ · Cấp API Key bảo mật · Công nợ Zalo · Phiếu vận đơn & Đo lường dữ liệu
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Làm mới
          </button>
          <button
            type="button"
            onClick={openCreatePartner}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 text-xs font-bold text-white shadow-xs hover:bg-teal-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Thêm đối tác Dropship
          </button>
        </div>
      </div>

      {toast && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-semibold ${
            toast.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* KPI Summary Cards */}
      {summary && (
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
              <span>Đối tác Dropship</span>
              <PlugZap className="h-4 w-4 text-teal-600" />
            </div>
            <div className="mt-1.5 text-xl font-extrabold text-slate-900">
              {summary.activePartners}
              <span className="text-xs font-semibold text-slate-400">
                {" "}
                / {summary.totalPartners}
              </span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              {summary.totalActiveKeys} API Key đang hoạt động
            </div>
          </div>

          <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-semibold text-rose-700">
              <span>Tổng công nợ cần thu</span>
              <Wallet className="h-4 w-4 text-rose-600" />
            </div>
            <div className="mt-1.5 text-xl font-extrabold tabular-nums text-rose-700">
              {fmtVnd(summary.totalDebtBalance)}
            </div>
            <div className="mt-1 text-[11px] text-slate-600">
              Đã thu lũy kế: <strong>{fmtVnd(summary.totalPaidAmount)}</strong>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
              <span>Doanh thu & Lãi gộp (30d)</span>
              <TrendingUp className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-1.5 text-xl font-extrabold tabular-nums text-slate-900">
              {fmtVnd(summary.revenue30d)}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              {summary.grossProfit30d !== undefined ? (
                <>
                  Lãi gộp:{" "}
                  <strong className="text-emerald-700">
                    {fmtVnd(summary.grossProfit30d)} ({summary.grossMargin30d ?? 0}%)
                  </strong>
                </>
              ) : (
                <>
                  {summary.validOrders30d} đơn · Hủy:{" "}
                  <strong
                    className={
                      summary.cancelRate30d > 10 ? "text-rose-600" : "text-slate-700"
                    }
                  >
                    {summary.cancelRate30d}%
                  </strong>
                </>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
              <span>Đo lường API (24h)</span>
              <Activity className="h-4 w-4 text-blue-600" />
            </div>
            <div className="mt-1.5 text-xl font-extrabold tabular-nums text-slate-900">
              {summary.apiCalls24h.toLocaleString("vi-VN")}{" "}
              <span className="text-xs font-semibold text-slate-500">req</span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              TB <strong>{summary.avgLatencyMs}ms</strong> · Lỗi{" "}
              <strong
                className={
                  summary.apiErrorRate24h > 5 ? "text-rose-600" : "text-emerald-700"
                }
              >
                {summary.apiErrorRate24h}%
              </strong>{" "}
              · Hết kho: {summary.oosRejects24h}
            </div>
          </div>

          {/* Row 2: Packing Fees, Returns & Private Stock KPIs */}
          <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-semibold text-amber-800">
              <span>Phí đóng gói (30d)</span>
              <Package className="h-4 w-4 text-amber-600" />
            </div>
            <div className="mt-1.5 text-lg font-extrabold tabular-nums text-amber-900">
              {fmtVnd(summary.packingFees30d ?? 0)}
            </div>
            <div className="mt-1 text-[11px] text-amber-700">
              Tính riêng theo từng sản phẩm
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
              <span>Đơn hoàn & Phân lỗi (30d)</span>
              <RotateCcw className="h-4 w-4 text-rose-500" />
            </div>
            <div className="mt-1.5 text-lg font-extrabold tabular-nums text-slate-900">
              {summary.returnedOrders30d ?? 0} đơn{" "}
              <span className="text-xs font-semibold text-slate-400">
                ({summary.returnRate30d ?? 0}%)
              </span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Lỗi kho: <strong className="text-rose-600">{summary.warehouseFault30d ?? 0}</strong> · Khách/ĐVVC:{" "}
              <strong>{summary.sellerFault30d ?? 0}</strong>
            </div>
          </div>

          <div className="rounded-2xl border border-violet-200 bg-violet-50/40 p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-semibold text-violet-800">
              <span>Kho riêng hàng hoàn</span>
              <Package className="h-4 w-4 text-violet-600" />
            </div>
            <div className="mt-1.5 text-lg font-extrabold tabular-nums text-violet-900">
              {summary.totalPartnerStockUnits ?? 0}{" "}
              <span className="text-xs font-semibold text-violet-600">SP</span>
            </div>
            <div className="mt-1 text-[11px] text-violet-700">
              Đang ký gửi tại kho cho đối tác
            </div>
          </div>

          <div
            className={`rounded-2xl border p-3.5 shadow-2xs ${
              (summary.disputedReturnsCount ?? 0) > 0
                ? "border-orange-300 bg-orange-50"
                : "border-slate-200 bg-white"
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
              <span>Khiếu nại hàng hoàn</span>
              <AlertTriangle
                className={`h-4 w-4 ${
                  (summary.disputedReturnsCount ?? 0) > 0
                    ? "text-orange-600"
                    : "text-slate-400"
                }`}
              />
            </div>
            <div
              className={`mt-1.5 text-lg font-extrabold tabular-nums ${
                (summary.disputedReturnsCount ?? 0) > 0
                  ? "text-orange-700"
                  : "text-slate-900"
              }`}
            >
              {summary.disputedReturnsCount ?? 0} đơn
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              {(summary.disputedReturnsCount ?? 0) > 0
                ? "Cần đối chiếu video mở hàng"
                : "Không có khiếu nại tồn đọng"}
            </div>
          </div>
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 text-xs">
        {[
          { id: "partners", label: `Đối tác & Công nợ (${partners.length})`, icon: Wallet },
          { id: "orders", label: `Đơn Dropship (${orders.length})`, icon: Package },
          { id: "keys", label: `API Keys (${allKeysFlat.filter((k) => !k.revokedAt).length})`, icon: KeyRound },
          { id: "adapters", label: "Nền tảng (5)", icon: PlugZap },
          { id: "telemetry", label: "Đo lường & Webhook", icon: Activity },
          { id: "docs", label: "Tài liệu API", icon: BookOpen },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 font-bold transition-colors ${
                active
                  ? "bg-teal-700 text-white shadow-2xs"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: PARTNERS & DEBT */}
      {tab === "partners" && (
        <div className="space-y-3">
          {loading && partners.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
              <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-teal-700" />
              Đang tải danh sách đối tác Dropship...
            </div>
          ) : partners.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <PlugZap className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm font-bold text-slate-800">
                Chưa có đối tác Dropship nào
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Tạo hồ sơ đối tác Dropship riêng (tách biệt đại lý sỉ), cấp API Key và theo dõi công nợ theo từng đối tác.
              </p>
              <button
                type="button"
                onClick={openCreatePartner}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800"
              >
                <Plus className="h-4 w-4" />
                Tạo đối tác đầu tiên
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3">
              {partners.map((p) => {
                const activeKeys = p.apiKeys.filter((k) => !k.revokedAt).length;
                const creditUsagePct =
                  p.creditLimit > 0
                    ? Math.min(100, Math.round((p.debtBalance / p.creditLimit) * 100))
                    : 0;
                return (
                  <div
                    key={p.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
                  >
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                      {/* Left: Profile & Config */}
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                            {p.code}
                          </span>
                          <h3 className="text-sm font-extrabold text-slate-900">
                            {p.name}
                          </h3>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              p.status === "ACTIVE"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-rose-100 text-rose-700"
                            }`}
                          >
                            {p.status === "ACTIVE" ? "Đang hoạt động" : "Tạm khóa"}
                          </span>
                          {p.ownerAdminTag && (
                            <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-800">
                              Nhánh: {p.ownerAdminTag}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                          {p.contactName && <span>Liên hệ: <strong>{p.contactName}</strong></span>}
                          <span>Zalo: <strong>{p.zaloPhone}</strong></span>
                          {p.channels && <span>Kênh: <strong>{p.channels}</strong></span>}
                          <span>Đơn API: <strong>{p.orderCount}</strong></span>
                          <span>SP Drop: <strong>{p.dropProductCount ?? 0}</strong></span>
                          <span className="text-amber-700">
                            Phí đóng gói: <strong>{fmtVnd(p.packingFeePerItem ?? 0)}/SP</strong>
                          </span>
                          {(p.partnerStockUnits ?? 0) > 0 && (
                            <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-bold text-violet-800">
                              Kho riêng hoàn: {p.partnerStockUnits} SP
                            </span>
                          )}
                          {p.grossProfit30d !== undefined && (
                            <span className="text-emerald-700">
                              Lãi gộp 30d: <strong>{fmtVnd(p.grossProfit30d)}</strong>
                            </span>
                          )}
                          <span>API Key: <strong>{activeKeys}</strong></span>
                          <span>Tồn đệm: <strong>{p.safetyStockBuffer}</strong></span>
                          <span>Rate: <strong>{p.rateLimitPerMin}/phút</strong></span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          {p.loginUser ? (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-bold ${
                                p.loginUser.status === "ACTIVE"
                                  ? "bg-teal-50 text-teal-800"
                                  : "bg-rose-100 text-rose-700"
                              }`}
                            >
                              <UserCheck className="h-3 w-3" />
                              TK: {p.loginUser.phone} ·{" "}
                              {p.loginUser.role === "CUSTOMER" ? "Đại lý" : "Dropship"} (
                              {p.loginUser.status === "ACTIVE" ? "Hoạt động" : "Bị khóa"})
                            </span>
                          ) : (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-500">
                              Chưa cấp tài khoản đăng nhập Web
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => openDropCatalogModal(p)}
                            className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-800 hover:bg-violet-100"
                          >
                            <Package className="h-3 w-3" />
                            Xem SP Drop ({p.dropProductCount ?? 0})
                          </button>
                          <button
                            type="button"
                            onClick={() => openAccountModal(p)}
                            className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-white px-2 py-0.5 text-[11px] font-bold text-teal-800 hover:bg-teal-50"
                          >
                            <UserPlus className="h-3 w-3" />
                            {p.loginUser ? "Đổi MK / Khóa TK" : "Cấp TK đăng nhập"}
                          </button>
                        </div>

                        {p.webhookUrl && (
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                            <Webhook className="h-3.5 w-3.5 text-teal-600" />
                            <span className="truncate font-mono">{p.webhookUrl}</span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                p.webhookEnabled
                                  ? "bg-emerald-50 text-emerald-700"
                                  : "bg-slate-100 text-slate-500"
                              }`}
                            >
                              {p.webhookEnabled ? "Bật" : "Tắt"}
                            </span>
                            <button
                              type="button"
                              disabled={testingWebhookId === p.id}
                              onClick={() => handleTestWebhook({ partnerId: p.id }, p.id)}
                              className="rounded border border-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700 hover:bg-slate-50"
                            >
                              {testingWebhookId === p.id ? "Đang gửi..." : "Test Ping"}
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Right: Debt Summary & Actions */}
                      <div className="flex flex-col gap-2.5 rounded-xl border border-slate-100 bg-slate-50/80 p-3 lg:w-[340px] lg:shrink-0">
                        <div className="flex items-baseline justify-between">
                          <span className="text-[11px] font-semibold text-slate-500">
                            Công nợ hiện tại
                          </span>
                          <span
                            className={`text-base font-extrabold tabular-nums ${
                              p.debtBalance > 0 ? "text-rose-700" : "text-emerald-700"
                            }`}
                          >
                            {fmtVnd(p.debtBalance)}
                          </span>
                        </div>

                        {p.creditLimit > 0 && (
                          <div className="space-y-1">
                            <div className="flex justify-between text-[10px] text-slate-500">
                              <span>Hạn mức công nợ</span>
                              <span className="font-bold">
                                {creditUsagePct}% / {fmtVnd(p.creditLimit)}
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                              <div
                                className={`h-full rounded-full ${
                                  creditUsagePct >= 90
                                    ? "bg-rose-600"
                                    : creditUsagePct >= 70
                                      ? "bg-amber-500"
                                      : "bg-teal-600"
                                }`}
                                style={{ width: `${creditUsagePct}%` }}
                              />
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => openDebtModal(p)}
                            className="inline-flex h-8 items-center justify-center gap-1 rounded-lg bg-slate-900 px-2.5 text-[11px] font-bold text-white hover:bg-teal-700"
                          >
                            <Wallet className="h-3.5 w-3.5" />
                            Công nợ / Thu tiền
                          </button>
                          <a
                            href={`https://zalo.me/${cleanZaloPhone(p.zaloPhone)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() =>
                              copyText(buildZaloDebtReportText(p), `zalo-${p.id}`)
                            }
                            className="inline-flex h-8 items-center justify-center gap-1 rounded-lg bg-blue-600 px-2.5 text-[11px] font-bold text-white hover:bg-blue-700"
                            title="Tự động copy báo cáo công nợ và mở Zalo"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            {copiedId === `zalo-${p.id}` ? "Đã copy!" : "Báo Zalo"}
                          </a>
                          <button
                            type="button"
                            onClick={() => setKeyModalPartner(p)}
                            className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 text-[11px] font-bold text-teal-800 hover:bg-teal-100"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            Cấp API Key
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditPartner(p)}
                            className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Hồ sơ / Cấu hình
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: DROPSHIP ORDERS & SHIPPING LABELS */}
      {tab === "orders" && (
        <div className="space-y-3">
          {/* Status filter pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: "ALL", label: `Tất cả (${orders.length})` },
              {
                id: "PENDING",
                label: `Chờ xử lý (${orders.filter((o) => o.status === "PENDING").length})`,
              },
              {
                id: "PACKING",
                label: `Đang đóng gói (${orders.filter((o) => o.status === "PACKING" || o.status === "CONFIRMED").length})`,
              },
              {
                id: "SHIPPED",
                label: `Đã giao ĐVVC (${orders.filter((o) => o.status === "SHIPPED").length})`,
              },
              {
                id: "COMPLETED",
                label: `Hoàn tất (${orders.filter((o) => o.status === "COMPLETED").length})`,
              },
              {
                id: "RETURNED",
                label: `Hoàn trả (${orders.filter((o) => o.status === "RETURNED" || o.returnStatus !== "NONE").length})`,
              },
              {
                id: "DISPUTED",
                label: `Khiếu nại (${orders.filter((o) => o.returnDisputeStatus === "DISPUTED").length})`,
              },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setOrderStatusFilter(f.id)}
                className={`rounded-full px-3 py-1 text-[11px] font-bold transition-colors ${
                  orderStatusFilter === f.id
                    ? f.id === "DISPUTED"
                      ? "bg-orange-600 text-white"
                      : "bg-slate-900 text-white"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Bulk Warehouse Action Bar: Merge PDF Labels + Picking List */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-violet-200 bg-violet-50/60 px-4 py-3 text-xs">
            <div className="font-semibold text-violet-950">
              {selectedOrderIds.size > 0 ? (
                <>
                  Đang chọn <strong>{selectedOrderIds.size}</strong> đơn Dropship
                  <button
                    type="button"
                    onClick={() => setSelectedOrderIds(new Set())}
                    className="ml-2 font-bold text-violet-700 underline"
                  >
                    Bỏ chọn
                  </button>
                </>
              ) : (
                <>
                  Thao tác kho nhanh (mặc định áp dụng cho các đơn Chờ xử lý / Đã xác nhận / Đang đóng gói)
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-rose-600 px-3 text-xs font-bold text-white shadow-xs hover:bg-rose-700"
              >
                <ScanLine className="h-3.5 w-3.5" />
                Quét mã vận đơn kiểm hoàn
              </button>
              <button
                type="button"
                onClick={() => setPickingListOpen(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 hover:bg-slate-50"
              >
                <Package className="h-3.5 w-3.5 text-teal-700" />
                Bảng nhặt hàng ({pickingSummary.reduce((s, i) => s + i.totalQty, 0)} SP)
              </button>
              <button
                type="button"
                disabled={mergingLabels}
                onClick={handleBulkPrintLabels}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-violet-700 px-3.5 text-xs font-bold text-white shadow-xs hover:bg-violet-800 disabled:opacity-50"
              >
                {mergingLabels ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Đang ghép PDF...
                  </>
                ) : (
                  <>
                    <Printer className="h-3.5 w-3.5" />
                    In gộp tem PDF{" "}
                    {selectedOrderIds.size > 0 ? `(${selectedOrderIds.size} đơn)` : ""}
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Pending Private Stock Withdrawals Panel */}
          {withdrawals.length > 0 && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-3.5 text-xs">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-extrabold text-amber-950">
                  Phiếu yêu cầu rút hàng tồn kho riêng ({withdrawals.filter((w) => w.status === "REQUESTED").length} chờ duyệt / {withdrawals.length})
                </span>
              </div>
              <div className="space-y-2">
                {withdrawals.slice(0, 8).map((w) => (
                  <div
                    key={w.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-white px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-slate-900">{w.partner.name}</span>
                        <span className="font-mono text-[10px] text-slate-500">
                          ({w.partner.code})
                        </span>
                        <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-800">
                          {w.totalUnits} SP
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                          {w.status}
                        </span>
                        {w.trackingCode && (
                          <span className="font-mono text-[10px] font-bold text-teal-800">
                            MVĐ: {w.trackingCode}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-600">
                        Gửi về: {w.shippingAddress} {w.note ? `· ${w.note}` : ""}
                      </div>
                    </div>
                    {(w.status === "REQUESTED" || w.status === "APPROVED") && (
                      <div className="flex shrink-0 items-center gap-1.5">
                        {w.status === "REQUESTED" && (
                          <button
                            type="button"
                            disabled={updatingWithdrawalId === w.id}
                            onClick={() => handleUpdateWithdrawal(w.id, "APPROVED")}
                            className="rounded-lg bg-blue-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-blue-700"
                          >
                            Duyệt
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={updatingWithdrawalId === w.id}
                          onClick={() => handleUpdateWithdrawal(w.id, "SHIPPED")}
                          className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-emerald-700"
                        >
                          Đã gửi về shop
                        </button>
                        <button
                          type="button"
                          disabled={updatingWithdrawalId === w.id}
                          onClick={() => handleUpdateWithdrawal(w.id, "REJECTED")}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[10px] font-bold text-rose-700 hover:bg-rose-100"
                        >
                          Từ chối
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                  <tr>
                    <th className="w-9 px-3 py-3 text-center">
                      <input
                        type="checkbox"
                        checked={
                          orders.length > 0 && selectedOrderIds.size === orders.length
                        }
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedOrderIds(new Set(orders.map((o) => o.id)));
                          } else {
                            setSelectedOrderIds(new Set());
                          }
                        }}
                      />
                    </th>
                    <th className="px-3 py-3">Mã đơn / Mã đối tác</th>
                    <th className="px-3 py-3">Đối tác Dropship</th>
                    <th className="px-3 py-3">Người nhận cuối</th>
                    <th className="px-3 py-3">Vận đơn / Tem sàn</th>
                    <th className="px-3 py-3 text-right">Tổng tiền</th>
                    <th className="px-3 py-3">Trạng thái</th>
                    <th className="px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(() => {
                    const visibleOrders = orders.filter((o) => {
                      if (orderStatusFilter === "ALL") return true;
                      if (orderStatusFilter === "PACKING")
                        return o.status === "PACKING" || o.status === "CONFIRMED";
                      if (orderStatusFilter === "RETURNED")
                        return (
                          o.status === "RETURNED" ||
                          (o.returnStatus && o.returnStatus !== "NONE")
                        );
                      if (orderStatusFilter === "DISPUTED")
                        return o.returnDisputeStatus === "DISPUTED";
                      return o.status === orderStatusFilter;
                    });
                    if (visibleOrders.length === 0) {
                      return (
                        <tr>
                          <td colSpan={8} className="p-8 text-center text-slate-500">
                            Không có đơn Dropship nào trong bộ lọc này.
                          </td>
                        </tr>
                      );
                    }
                    return visibleOrders.map((o) => {
                      const hasLabel = Boolean(
                        o.shippingLabelStorageKey || o.shippingLabelUrl
                      );
                      const hasPrivateStock = (o.items || []).some(
                        (it) => it.stockSource === "PARTNER_RETURN_STOCK"
                      );
                      const isDisputed = o.returnDisputeStatus === "DISPUTED";
                      const canInspectReturn = [
                        "SHIPPED",
                        "COMPLETED",
                        "RETURNED",
                      ].includes(o.status);
                      return (
                        <tr
                          key={o.id}
                          className={
                            isDisputed
                              ? "bg-orange-50/70"
                              : selectedOrderIds.has(o.id)
                                ? "bg-violet-50/40"
                                : "hover:bg-slate-50/70"
                          }
                        >
                          <td className="px-3 py-3 text-center">
                            <input
                              type="checkbox"
                              checked={selectedOrderIds.has(o.id)}
                              onChange={() => toggleSelectOrder(o.id)}
                            />
                          </td>
                          <td className="px-3 py-3">
                            <div className="font-mono font-bold text-teal-800">
                              {o.orderCode}
                            </div>
                            {o.externalOrderCode && (
                              <div className="font-mono text-[11px] text-slate-500">
                                Ext: {o.externalOrderCode}
                              </div>
                            )}
                            <div className="text-[10px] text-slate-400">
                              {fmtTime(o.createdAt)} · {o._count.items} dòng SP
                            </div>
                            {hasPrivateStock && (
                              <span className="mt-0.5 inline-block rounded bg-violet-100 px-1.5 py-0.5 text-[9px] font-bold text-violet-800">
                                Dùng Kho riêng (0đ)
                              </span>
                            )}
                            {isDisputed && (
                              <span className="mt-0.5 ml-1 inline-flex items-center gap-0.5 rounded bg-orange-600 px-1.5 py-0.5 text-[9px] font-bold text-white">
                                <AlertTriangle className="h-2.5 w-2.5" />
                                Seller khiếu nại!
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            <div className="font-bold text-slate-900">
                              {o.dropshipPartner?.name || "—"}
                            </div>
                            <div className="font-mono text-[10px] text-slate-500">
                              {o.dropshipPartner?.code}
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <div className="font-semibold text-slate-900">
                              {o.shippingName}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {o.shippingPhone}
                            </div>
                            {o.blindShipping && (
                              <span className="mt-0.5 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">
                                Blind Shipping
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            {o.trackingCode ? (
                              <div className="font-mono text-[11px] font-bold text-slate-800">
                                {o.trackingCode}
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400">
                                Chưa có mã vận đơn
                              </span>
                            )}
                            {o.carrierName && (
                              <div className="text-[10px] text-slate-500">
                                {o.carrierName}
                              </div>
                            )}
                            <div className="mt-1 flex flex-wrap gap-1">
                              {hasLabel && (
                                <a
                                  href={`/api/admin/orders/${o.id}/shipping-label`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded-md bg-violet-50 px-2 py-0.5 text-[10px] font-bold text-violet-700 hover:bg-violet-100"
                                >
                                  <FileText className="h-3 w-3" />
                                  In tem sàn
                                </a>
                              )}
                              {o.returnVideoStorageKey && (
                                <a
                                  href={`/api/admin/dropship/orders/${o.id}/return`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700 hover:bg-rose-100"
                                >
                                  <Film className="h-3 w-3" />
                                  Video hoàn
                                </a>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums">
                            <div className="font-bold text-slate-900">
                              {fmtVnd(o.totalAmount)}
                            </div>
                            {(o.packingFee ?? 0) > 0 && (
                              <div className="text-[10px] font-semibold text-amber-700">
                                Gồm phí ĐG: {fmtVnd(o.packingFee ?? 0)}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            <select
                              disabled={updatingOrderId === o.id}
                              value={o.status}
                              onChange={(e) =>
                                handleQuickOrderStatus(o.id, e.target.value)
                              }
                              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold text-slate-800"
                            >
                              <option value="PENDING">Chờ xử lý</option>
                              <option value="CONFIRMED">Đã xác nhận</option>
                              <option value="PACKING">Đang đóng gói</option>
                              <option value="SHIPPED">Đã giao ĐVVC</option>
                              <option value="COMPLETED">Hoàn tất</option>
                              <option value="RETURNED">Hoàn trả</option>
                              <option value="CANCELLED">Hủy đơn</option>
                            </select>
                            {o.returnFaultParty &&
                              o.returnFaultParty !== "NONE" && (
                                <div
                                  className={`mt-1 text-[10px] font-bold ${
                                    o.returnFaultParty === "WAREHOUSE_FAULT"
                                      ? "text-rose-600"
                                      : "text-violet-700"
                                  }`}
                                >
                                  {o.returnFaultParty === "WAREHOUSE_FAULT"
                                    ? "Lỗi kho (Đã hoàn 100%)"
                                    : "Kho riêng seller"}
                                </div>
                              )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {canInspectReturn && (
                                <button
                                  type="button"
                                  onClick={() => openInspectModal(o)}
                                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${
                                    isDisputed
                                      ? "bg-orange-600 text-white hover:bg-orange-700"
                                      : o.status === "RETURNED"
                                        ? "bg-rose-600 text-white hover:bg-rose-700"
                                        : "border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                                  }`}
                                >
                                  <Film className="h-3 w-3" />
                                  {o.returnStatus === "RETURN_INSPECTED"
                                    ? "Sửa hoàn / Video"
                                    : "Kiểm hoàn"}
                                </button>
                              )}
                              <Link
                                href={`/admin/orders/${o.id}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:border-teal-600 hover:text-teal-700"
                              >
                                Chi tiết
                                <ExternalLink className="h-3 w-3" />
                              </Link>
                            </div>
                          </td>
                        </tr>
                      );
                    });
                  })()}
                </tbody>
            </table>
          </div>
        </div>
        </div>
      )}

      {/* TAB 3: API KEYS & SECURITY */}
      {tab === "keys" && (
        <div className="space-y-3">
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900">
            <div className="flex items-center gap-2 font-bold">
              <ShieldCheck className="h-4 w-4 text-amber-700" />
              Cơ chế bảo mật API Key cấp doanh nghiệp
            </div>
            <p className="mt-1 text-[11px] leading-relaxed">
              Mọi khóa API chỉ hiển thị <strong>1 lần duy nhất</strong> lúc khởi tạo và được băm <strong>SHA-256</strong> trước khi lưu xuống database. Hỗ trợ phân quyền chi tiết theo Scope, giới hạn IP Whitelist, ngày hết hạn và thu hồi tức thì.
            </p>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Đối tác / Tên khóa</th>
                    <th className="px-3 py-3">Prefix</th>
                    <th className="px-3 py-3">Phân quyền (Scopes)</th>
                    <th className="px-3 py-3">IP / Dùng lần cuối</th>
                    <th className="px-3 py-3">Trạng thái</th>
                    <th className="px-4 py-3 text-right">Thu hồi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {allKeysFlat.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-slate-500">
                        Chưa có API Key nào. Bấm &quot;Cấp API Key&quot; ở thẻ đối tác để tạo khóa bảo mật mới.
                      </td>
                    </tr>
                  ) : (
                    allKeysFlat.map((k) => (
                      <tr key={k.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900">
                            {k.partner.name}{" "}
                            <span className="font-mono text-[10px] text-slate-500">
                              ({k.partner.code})
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-600">{k.name}</div>
                        </td>
                        <td className="px-3 py-3 font-mono text-[11px] font-bold text-teal-800">
                          {k.keyPrefix}••••
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex flex-wrap gap-1">
                            {k.scopes.split(",").map((s) => (
                              <span
                                key={s}
                                className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700"
                              >
                                {s}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-[11px] text-slate-600">
                          <div>{fmtTime(k.lastUsedAt)}</div>
                          {k.lastUsedIp && (
                            <div className="font-mono text-[10px] text-slate-400">
                              IP: {k.lastUsedIp}
                            </div>
                          )}
                          {k.ipWhitelist && (
                            <div className="font-mono text-[10px] text-teal-700">
                              Whitelist: {k.ipWhitelist}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          {k.revokedAt ? (
                            <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                              Đã thu hồi
                            </span>
                          ) : (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                              Hoạt động
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {!k.revokedAt && (
                            <button
                              type="button"
                              onClick={() => handleRevokeKey(k.id, k.keyPrefix)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-600 hover:text-white"
                            >
                              <Trash2 className="h-3 w-3" />
                              Thu hồi
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB: PLATFORM ADAPTERS (PANCAKE, NHANH, SHOPIFY, TIKTOK, SHOPEE) */}
      {tab === "adapters" && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-teal-200 bg-teal-50/60 p-4 text-xs text-teal-950">
            <div className="font-bold">
              Kết nối trực tiếp 5 nền tảng phổ biến (0đ phí duy trì trung gian)
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-teal-900">
              Đối tác chỉ cần dán đúng đường dẫn <strong>Adapter Webhook URL</strong> bên dưới vào Pancake POS, Nhanh.vn, Shopify, TikTok Shop hoặc Shopee (thay <code>YOUR_API_KEY</code> bằng API Key đã cấp). Hệ thống tự nhận đơn, trừ tồn kho nguyên tử, ghi công nợ, lưu link tem vận đơn và tự hủy khi đơn sàn hủy. Nếu đơn có lẫn sản phẩm ngoài kho LyePet, hệ thống tự động lọc đúng các SKU của LyePet!
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {ADAPTER_PLATFORM_LIST.map((pl) => {
              const webhookUrl = `${originBase}/api/v1/dropship/adapters/${pl.id}?api_key=YOUR_API_KEY`;
              return (
                <div
                  key={pl.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 text-xs shadow-2xs"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-extrabold text-slate-900">
                        {pl.name}
                      </h3>
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${pl.badgeCls}`}
                      >
                        {pl.badge}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] font-semibold text-teal-700">
                      {pl.eventsSupported}
                    </p>

                    <div className="mt-3 flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-950 p-2.5">
                      <code className="flex-1 truncate font-mono text-[11px] text-emerald-300">
                        {webhookUrl}
                      </code>
                      <button
                        type="button"
                        onClick={() => copyText(webhookUrl, `adp-${pl.id}`)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-teal-600"
                      >
                        {copiedId === `adp-${pl.id}` ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-300" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            Copy URL
                          </>
                        )}
                      </button>
                    </div>

                    <ol className="mt-3 list-decimal space-y-1 pl-4 text-[11px] leading-relaxed text-slate-600">
                      {pl.setupSteps.map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ol>
                  </div>
                </div>
              );
            })}
          </div>

          {/* SKU Mapping Manager */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs">
            <h3 className="text-sm font-bold text-slate-900">
              Bảng quy đổi mã SKU (SKU Mapping — Tùy chọn)
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Nếu mã SKU trên Shopee / TikTok / Pancake / Shopify trùng sẵn với mã SKU LyePet thì không cần khai báo. Chỉ thêm vào đây khi đối tác đặt mã SKU khác với kho LyePet.
            </p>

            <form
              onSubmit={handleAddSkuMapping}
              className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-5"
            >
              <select
                value={mapPartnerId || partners[0]?.id || ""}
                onChange={(e) => setMapPartnerId(e.target.value)}
                className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-2.5 font-semibold"
              >
                {partners.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
              </select>
              <select
                value={mapPlatform}
                onChange={(e) => setMapPlatform(e.target.value)}
                className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-2.5 font-semibold"
              >
                <option value="ALL">Mọi nền tảng</option>
                <option value="pancake">Pancake POS</option>
                <option value="nhanh">Nhanh.vn</option>
                <option value="shopify">Shopify</option>
                <option value="tiktok">TikTok Shop</option>
                <option value="shopee">Shopee</option>
              </select>
              <input
                type="text"
                required
                value={mapExternalSku}
                onChange={(e) => setMapExternalSku(e.target.value)}
                placeholder="SKU trên sàn / POS đối tác"
                className="h-9 rounded-xl border border-slate-200 px-3 font-mono"
              />
              <input
                type="text"
                required
                value={mapLyepetSku}
                onChange={(e) => setMapLyepetSku(e.target.value)}
                placeholder="SKU chuẩn kho LyePet"
                className="h-9 rounded-xl border border-slate-200 px-3 font-mono"
              />
              <button
                type="submit"
                disabled={savingMapping || partners.length === 0}
                className="h-9 rounded-xl bg-teal-700 px-3 font-bold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                {savingMapping ? "Đang lưu..." : "+ Lưu Map SKU"}
              </button>
            </form>

            {skuMappings.length > 0 && (
              <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 bg-slate-50 text-[11px] text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Đối tác</th>
                      <th className="px-3 py-2">Nền tảng</th>
                      <th className="px-3 py-2">SKU đối tác</th>
                      <th className="px-3 py-2">SKU kho LyePet</th>
                      <th className="px-3 py-2 text-right">Xóa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {skuMappings.map((m) => (
                      <tr key={m.id}>
                        <td className="px-3 py-2 font-semibold">
                          {m.partner.name} ({m.partner.code})
                        </td>
                        <td className="px-3 py-2 uppercase">{m.platform}</td>
                        <td className="px-3 py-2 font-mono font-bold text-slate-700">
                          {m.externalSku}
                        </td>
                        <td className="px-3 py-2 font-mono font-bold text-teal-800">
                          {m.lyepetSku}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteSkuMapping(m.id)}
                            className="rounded p-1 text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: TELEMETRY & WEBHOOKS */}
      {tab === "telemetry" && (
        <div className="space-y-4">
          {endpointStats.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <h3 className="mb-2.5 text-xs font-bold uppercase text-slate-500">
                Hiệu năng Endpoint (24 giờ gần nhất)
              </h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {endpointStats.map((ep) => (
                  <div
                    key={ep.endpoint}
                    className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs"
                  >
                    <div className="truncate font-mono text-[11px] font-bold text-slate-900">
                      {ep.endpoint}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-600">
                      <span>{ep.calls} req</span>
                      <span>TB {ep.avgMs}ms</span>
                      <span
                        className={
                          ep.errors > 0 ? "font-bold text-rose-600" : "text-emerald-700"
                        }
                      >
                        {ep.errors} lỗi
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Webhook Delivery Log */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-700">
              Nhật ký Webhook Real-time ({webhooks.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 text-[11px] text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Thời gian / Sự kiện</th>
                    <th className="px-3 py-2.5">Đối tác</th>
                    <th className="px-3 py-2.5">Kết quả</th>
                    <th className="px-4 py-2.5 text-right">Thử lại</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {webhooks.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-6 text-center text-slate-400">
                        Chưa có sự kiện Webhook nào được gửi.
                      </td>
                    </tr>
                  ) : (
                    webhooks.map((w) => (
                      <tr key={w.id}>
                        <td className="px-4 py-2.5">
                          <div className="font-mono text-[11px] font-bold text-slate-800">
                            {w.eventType}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {fmtTime(w.createdAt)} · Lần {w.attempts}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-slate-900">
                            {w.partner.name}
                          </div>
                          <div className="max-w-[240px] truncate font-mono text-[10px] text-slate-400">
                            {w.endpointUrl}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              w.status === "SUCCESS"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-rose-100 text-rose-700"
                            }`}
                          >
                            {w.status} {w.httpStatus ? `(${w.httpStatus})` : ""}
                          </span>
                          {w.durationMs !== null && (
                            <span className="ml-1.5 text-[10px] text-slate-400">
                              {w.durationMs}ms
                            </span>
                          )}
                          {w.lastError && (
                            <div className="mt-0.5 max-w-[260px] truncate text-[10px] text-rose-600">
                              {w.lastError}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            disabled={testingWebhookId === w.id}
                            onClick={() =>
                              handleTestWebhook({ deliveryId: w.id }, w.id)
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                          >
                            <Send className="h-3 w-3" />
                            Gửi lại
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* API Request Telemetry Logs */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-700">
              Nhật ký gọi API gần nhất ({logs.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 text-[11px] text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Thời gian</th>
                    <th className="px-3 py-2.5">Đối tác</th>
                    <th className="px-3 py-2.5">Endpoint</th>
                    <th className="px-3 py-2.5">HTTP / Lỗi</th>
                    <th className="px-4 py-2.5 text-right">Độ trễ / IP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-slate-400">
                        Chưa ghi nhận lượt gọi API nào.
                      </td>
                    </tr>
                  ) : (
                    logs.map((l) => (
                      <tr key={l.id}>
                        <td className="px-4 py-2 text-[11px] text-slate-500">
                          {fmtTime(l.createdAt)}
                        </td>
                        <td className="px-3 py-2 font-semibold text-slate-800">
                          {l.partner ? `${l.partner.name} (${l.partner.code})` : "Unknown"}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-700">
                          <span className="mr-1.5 font-bold text-teal-700">
                            {l.method}
                          </span>
                          {l.endpoint}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                              l.statusCode < 300
                                ? "bg-emerald-100 text-emerald-800"
                                : l.statusCode < 500
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-rose-100 text-rose-700"
                            }`}
                          >
                            {l.statusCode}
                          </span>
                          {l.errorCode && (
                            <span className="ml-1.5 font-mono text-[10px] text-rose-600">
                              {l.errorCode}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2 text-right font-mono text-[11px] text-slate-500">
                          {l.durationMs}ms · {l.ipAddress || "—"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: API DOCUMENTATION & DOWNLOADABLE KIT */}
      {tab === "docs" && (
        <div className="space-y-4">
          {/* Downloadable Documentation Kit */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 text-xs">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Kho tài liệu kết nối Dropship API (v1)
                </h2>
                <p className="mt-1 text-slate-500">
                  Base URL:{" "}
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-bold text-teal-800">
                    {originBase}/api/v1/dropship
                  </code>{" "}
                  · Header:{" "}
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono">
                    Authorization: Bearer lp_live_...
                  </code>
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  copyText(`${originBase}/api/v1/dropship`, "copy-baseurl")
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-bold text-slate-700 hover:bg-slate-100"
              >
                {copiedId === "copy-baseurl" ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Đã copy Base URL
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Base URL
                  </>
                )}
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  title: "Hướng dẫn tích hợp (Guide)",
                  file: "LyePet-Dropship-API-Guide-v1.md",
                  desc: "Đặc tả đầy đủ 7 endpoint, xác thực, bảng mã lỗi & Webhook HMAC.",
                  href: "/api/admin/dropship/docs?format=guide",
                  badge: "Markdown",
                  color: "bg-teal-50 text-teal-800 border-teal-200",
                },
                {
                  title: "Postman Collection v2.1",
                  file: "LyePet-Dropship-API-v1.postman_collection.json",
                  desc: "Import trực tiếp vào Postman / Insomnia để test 8 API trong 1 click.",
                  href: "/api/admin/dropship/docs?format=postman",
                  badge: "Postman JSON",
                  color: "bg-orange-50 text-orange-800 border-orange-200",
                },
                {
                  title: "OpenAPI 3.1 / Swagger",
                  file: "LyePet-Dropship-OpenAPI-v1.json",
                  desc: "Import vào Swagger UI, Apidog hoặc tự sinh SDK (TS/PHP/Python).",
                  href: "/api/admin/dropship/docs?format=openapi",
                  badge: "OpenAPI 3.1",
                  color: "bg-blue-50 text-blue-800 border-blue-200",
                },
                {
                  title: "SOP & Checklist Go-Live",
                  file: "LyePet-Dropship-Onboarding.md",
                  desc: "Quy trình vận hành, gửi tem sàn, đối soát Zalo & checklist kiểm thử.",
                  href: `/api/admin/dropship/docs?format=onboarding${
                    handoverPartnerId
                      ? `&partnerId=${encodeURIComponent(handoverPartnerId)}`
                      : ""
                  }`,
                  badge: "SOP / Checklist",
                  color: "bg-violet-50 text-violet-800 border-violet-200",
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                >
                  <div>
                    <span
                      className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-bold ${item.color}`}
                    >
                      {item.badge}
                    </span>
                    <div className="mt-2 font-bold text-slate-900">
                      {item.title}
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                      {item.desc}
                    </p>
                  </div>
                  <a
                    href={item.href}
                    download={item.file}
                    className="mt-3 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 text-[11px] font-bold text-white hover:bg-teal-700"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Tải tài liệu
                  </a>
                </div>
              ))}
            </div>
          </div>

          {/* 1-Click Partner Handover Brief for Zalo */}
          {partners.length > 0 && (
            <div className="rounded-2xl border border-teal-200 bg-teal-50/50 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-teal-950">
                    Bàn giao nhanh bộ thông số kết nối qua Zalo
                  </h3>
                  <p className="text-[11px] text-teal-800">
                    Chọn đối tác để tạo sẵn tin nhắn bàn giao (Base URL, Mã đối tác, Hạn mức, Webhook Secret) và file Onboarding riêng.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={handoverPartnerId || partners[0]?.id || ""}
                    onChange={(e) => setHandoverPartnerId(e.target.value)}
                    className="h-9 rounded-xl border border-teal-300 bg-white px-3 text-xs font-bold text-slate-800"
                  >
                    {partners.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code} — {p.name}
                      </option>
                    ))}
                  </select>
                  {(() => {
                    const target =
                      partners.find((p) => p.id === handoverPartnerId) ||
                      partners[0];
                    if (!target) return null;
                    const brief = `[LyePet WholeSale] Thông tin kết nối Dropship API v1 cho ${target.name} (${target.code}):\n• Base URL: ${originBase}/api/v1/dropship\n• Header: Authorization: Bearer <API_KEY_DA_CAP>\n• Rate Limit: ${target.rateLimitPerMin} req/phút\n• Tồn kho đệm: ${target.safetyStockBuffer}\n• Hạn mức công nợ: ${target.creditLimit > 0 ? fmtVnd(target.creditLimit) : "Không giới hạn"}\n• Webhook Secret (HMAC-SHA256): ${target.webhookSecret || "(Chưa cấu hình)"}\n• Quy trình: Dùng GET /catalog & GET /inventory đồng bộ tồn → POST /orders (kèm Idempotency-Key) đẩy đơn → POST /orders/:code/shipping-label gửi file PDF/ảnh tem vận đơn sàn.`;
                    return (
                      <button
                        type="button"
                        onClick={() => copyText(brief, "copy-handover")}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 text-xs font-bold text-white hover:bg-teal-800"
                      >
                        {copiedId === "copy-handover" ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            Đã copy tin nhắn bàn giao!
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copy tin nhắn gửi Zalo
                          </>
                        )}
                      </button>
                    );
                  })()}
                </div>
              </div>
            </div>
          )}

          {/* cURL Quick Examples */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-xs">
            <h3 className="text-sm font-bold text-slate-900">
              Lệnh cURL mẫu nhanh cho 6 nghiệp vụ chính
            </h3>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {[
                {
                  title: "1. Lấy tồn kho thời gian thực (GET /inventory)",
                  code: `curl -H "Authorization: Bearer YOUR_API_KEY" \\\n  "${originBase}/api/v1/dropship/inventory?skus=S01-DEN-M,AO-C001-L"`,
                },
                {
                  title: "2. Kiểm tra giỏ hàng trước khi chốt (POST /inventory/check)",
                  code: `curl -X POST -H "Authorization: Bearer YOUR_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '{"items":[{"sku":"AO-C001-L","quantity":2}]}' \\\n  "${originBase}/api/v1/dropship/inventory/check"`,
                },
                {
                  title: "3. Đồng bộ danh mục sản phẩm (GET /catalog)",
                  code: `curl -H "Authorization: Bearer YOUR_API_KEY" \\\n  "${originBase}/api/v1/dropship/catalog?limit=50"`,
                },
                {
                  title: "4. Tạo đơn Dropship (POST /orders — có Idempotency-Key)",
                  code: `curl -X POST -H "Authorization: Bearer YOUR_API_KEY" \\\n  -H "Idempotency-Key: SP-261223ABC" \\\n  -H "Content-Type: application/json" \\\n  -d '{"externalOrderCode":"SP-261223ABC","recipientName":"Nguyễn Văn A","recipientPhone":"0901234567","recipientAddress":"123 Nguyễn Trãi, Q1, HCM","blindShipping":true,"carrierName":"SPX","trackingCode":"SPXVN001","items":[{"sku":"AO-C001-L","quantity":1}]}' \\\n  "${originBase}/api/v1/dropship/orders"`,
                },
                {
                  title: "5. Gửi file phiếu vận đơn PDF/Ảnh (POST /orders/:code/shipping-label)",
                  code: `curl -X POST -H "Authorization: Bearer YOUR_API_KEY" \\\n  -F "file=@label-SP-261223ABC.pdf" \\\n  -F "trackingCode=SPXVN001" \\\n  -F "carrierName=SPX Express" \\\n  "${originBase}/api/v1/dropship/orders/SP-261223ABC/shipping-label"`,
                },
                {
                  title: "6. Tra cứu & Hủy đơn (GET /orders/:code · POST /orders/:code/cancel)",
                  code: `curl -H "Authorization: Bearer YOUR_API_KEY" \\\n  "${originBase}/api/v1/dropship/orders/SP-261223ABC"\n\ncurl -X POST -H "Authorization: Bearer YOUR_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '{"reason":"Khách sàn hủy đơn"}' \\\n  "${originBase}/api/v1/dropship/orders/SP-261223ABC/cancel"`,
                },
              ].map((doc, idx) => (
                <div
                  key={idx}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950 text-slate-100"
                >
                  <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-3 py-2 text-[11px] font-bold text-teal-300">
                    <span>{doc.title}</span>
                    <button
                      type="button"
                      onClick={() => copyText(doc.code, `doc-${idx}`)}
                      className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5 text-[10px] text-slate-200 hover:bg-slate-700"
                    >
                      {copiedId === `doc-${idx}` ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-400" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          Copy
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="overflow-x-auto p-3 font-mono text-[11px] leading-relaxed text-slate-200">
                    {doc.code}
                  </pre>
                </div>
              ))}
            </div>

            {/* Webhook HMAC Verification Code Switcher */}
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950 text-slate-100">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-3.5 py-2">
                <span className="text-[11px] font-bold text-amber-300">
                  Xác thực chữ ký Webhook (HMAC-SHA256) — Chống giả mạo & Replay Attack
                </span>
                <div className="flex items-center gap-1">
                  {(["node", "php", "python"] as const).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => setWebhookLang(lang)}
                      className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                        webhookLang === lang
                          ? "bg-teal-600 text-white"
                          : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                      }`}
                    >
                      {lang}
                    </button>
                  ))}
                </div>
              </div>
              <pre className="overflow-x-auto p-3.5 font-mono text-[11px] leading-relaxed text-slate-200">
                {webhookLang === "node"
                  ? `import crypto from "crypto";
export function verifyLyePetWebhook(rawBody: string, ts: string, sig: string, secret: string) {
  if (Math.abs(Math.floor(Date.now() / 1000) - Number(ts)) > 300) return false;
  const expected = "sha256=" + crypto.createHmac("sha256", secret).update(\`\${ts}.\${rawBody}\`).digest("hex");
  return expected.length === sig.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig));
}`
                  : webhookLang === "php"
                    ? `function verifyLyePetWebhook(string $rawBody, string $ts, string $sig, string $secret): bool {
  if (abs(time() - (int)$ts) > 300) return false;
  $expected = 'sha256=' . hash_hmac('sha256', $ts . '.' . $rawBody, $secret);
  return hash_equals($expected, $sig);
}`
                    : `import hmac, hashlib, time
def verify_lyepet_webhook(raw_body: str, ts: str, sig: str, secret: str) -> bool:
    if abs(int(time.time()) - int(ts)) > 300: return False
    expected = "sha256=" + hmac.new(secret.encode(), f"{ts}.{raw_body}".encode(), hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, sig or "")`}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CREATE / EDIT DROPSHIP PARTNER */}
      {partnerModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSavePartner}
            className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <h3 className="text-sm font-bold text-slate-900">
                {editingPartner
                  ? `Chỉnh sửa đối tác ${editingPartner.code}`
                  : "Tạo hồ sơ đối tác Dropship mới"}
              </h3>
              <button
                type="button"
                onClick={() => setPartnerModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid flex-1 grid-cols-1 gap-3 overflow-y-auto p-5 text-xs sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Tên đối tác / Shop *
                </label>
                <input
                  type="text"
                  required
                  value={pForm.name}
                  onChange={(e) => setPForm({ ...pForm, name: e.target.value })}
                  placeholder="VD: PetZone Dropship"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Mã đối tác (để trống tự tạo)
                </label>
                <input
                  type="text"
                  disabled={Boolean(editingPartner)}
                  value={pForm.code}
                  onChange={(e) => setPForm({ ...pForm, code: e.target.value })}
                  placeholder="VD: DS-001"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  SĐT Zalo đối soát công nợ *
                </label>
                <input
                  type="text"
                  required
                  value={pForm.zaloPhone}
                  onChange={(e) => setPForm({ ...pForm, zaloPhone: e.target.value })}
                  placeholder="09xxxxxxxx"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Người phụ trách
                </label>
                <input
                  type="text"
                  value={pForm.contactName}
                  onChange={(e) => setPForm({ ...pForm, contactName: e.target.value })}
                  placeholder="Tên chủ shop / vận hành"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Kênh bán hàng
                </label>
                <input
                  type="text"
                  value={pForm.channels}
                  onChange={(e) => setPForm({ ...pForm, channels: e.target.value })}
                  placeholder="Shopee, TikTok Shop, Website..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Trạng thái tài khoản
                </label>
                <select
                  value={pForm.status}
                  onChange={(e) =>
                    setPForm({
                      ...pForm,
                      status: e.target.value as "ACTIVE" | "SUSPENDED",
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-semibold"
                >
                  <option value="ACTIVE">Đang hoạt động</option>
                  <option value="SUSPENDED">Tạm khóa (chặn API)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Hạn mức công nợ (VND, 0 = không giới hạn)
                </label>
                <input
                  type="number"
                  min={0}
                  step={100000}
                  value={pForm.creditLimit}
                  onChange={(e) => setPForm({ ...pForm, creditLimit: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-amber-800">
                  Phí đóng gói / mỗi sản phẩm (VND)
                </label>
                <input
                  type="number"
                  min={0}
                  step={500}
                  value={pForm.packingFeePerItem}
                  onChange={(e) =>
                    setPForm({ ...pForm, packingFeePerItem: e.target.value })
                  }
                  placeholder="VD: 3000 (in tem + đóng hàng)"
                  className="w-full rounded-xl border border-amber-300 bg-amber-50/40 px-3 py-2 font-bold tabular-nums"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Tồn đệm (buffer)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    value={pForm.safetyStockBuffer}
                    onChange={(e) =>
                      setPForm({ ...pForm, safetyStockBuffer: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Rate / phút
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={2000}
                    value={pForm.rateLimitPerMin}
                    onChange={(e) =>
                      setPForm({ ...pForm, rateLimitPerMin: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 tabular-nums"
                  />
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block font-bold text-slate-700">
                  Webhook URL (HTTPS nhận cập nhật tồn kho & đơn hàng)
                </label>
                <input
                  type="url"
                  value={pForm.webhookUrl}
                  onChange={(e) => setPForm({ ...pForm, webhookUrl: e.target.value })}
                  placeholder="https://api.doitac.com/webhooks/lyepet"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
                />
                <label className="mt-1.5 inline-flex items-center gap-2 font-semibold text-slate-600">
                  <input
                    type="checkbox"
                    checked={pForm.webhookEnabled}
                    onChange={(e) =>
                      setPForm({ ...pForm, webhookEnabled: e.target.checked })
                    }
                  />
                  Kích hoạt gửi Webhook tự động cho đối tác này
                </label>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block font-bold text-slate-700">
                  Ghi chú đối soát / Thanh toán
                </label>
                <input
                  type="text"
                  value={pForm.billingNote}
                  onChange={(e) => setPForm({ ...pForm, billingNote: e.target.value })}
                  placeholder="VD: Chốt công nợ thứ 2 hàng tuần qua Zalo..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3">
              <button
                type="button"
                onClick={() => setPartnerModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={savingPartner}
                className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                {savingPartner ? "Đang lưu..." : "Lưu đối tác"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: CREATE API KEY */}
      {keyModalPartner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCreateApiKey}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Cấp API Key bảo mật
                </h3>
                <p className="text-[11px] text-slate-500">
                  Đối tác: <strong>{keyModalPartner.name}</strong> ({keyModalPartner.code})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setKeyModalPartner(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Tên gợi nhớ khóa *
                </label>
                <input
                  type="text"
                  required
                  value={keyName}
                  onChange={(e) => setKeyName(e.target.value)}
                  placeholder="VD: Production Shopee Sync"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>

              <div>
                <label className="mb-1.5 block font-bold text-slate-700">
                  Phân quyền (Scopes)
                </label>
                <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  {ALL_DROPSHIP_SCOPES.map((sc) => (
                    <label
                      key={sc}
                      className="flex cursor-pointer items-center gap-2 text-[11px]"
                    >
                      <input
                        type="checkbox"
                        checked={keyScopes.includes(sc)}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setKeyScopes((prev) => [...prev, sc]);
                          } else {
                            setKeyScopes((prev) => prev.filter((x) => x !== sc));
                          }
                        }}
                      />
                      <span className="font-mono font-bold text-teal-800">{sc}</span>
                      <span className="text-slate-600">
                        — {DROPSHIP_SCOPE_LABELS[sc]}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  IP Whitelist (tùy chọn, cách nhau dấu phẩy)
                </label>
                <input
                  type="text"
                  value={keyIpWhitelist}
                  onChange={(e) => setKeyIpWhitelist(e.target.value)}
                  placeholder="Để trống = mọi IP hợp lệ"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
                />
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Thời hạn (ngày, 0 = không giới hạn)
                </label>
                <input
                  type="number"
                  min={0}
                  max={3650}
                  value={keyExpiresDays}
                  onChange={(e) => setKeyExpiresDays(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setKeyModalPartner(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={creatingKey || keyScopes.length === 0}
                className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                {creatingKey ? "Đang tạo..." : "Khởi tạo API Key"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: ONE-TIME RAW API KEY REVEAL */}
      {revealedKey && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-emerald-200 bg-white p-5 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Đã tạo API Key cho {revealedKey.partnerName}
                </h3>
                <p className="mt-1 text-xs text-rose-700">
                  Hãy sao chép và gửi riêng cho đối tác ngay bây giờ. Vì lý do bảo mật, hệ thống chỉ lưu bản băm SHA-256 và{" "}
                  <strong>không thể xem lại khóa này lần thứ hai</strong>.
                </p>
              </div>
            </div>

            <div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-950 p-3">
              <code className="flex-1 break-all font-mono text-xs text-emerald-300">
                {revealedKey.rawKey}
              </code>
              <button
                type="button"
                onClick={() => copyText(revealedKey.rawKey, "reveal-key")}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
              >
                {copiedId === "reveal-key" ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Đã copy
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setRevealedKey(null)}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
              >
                Tôi đã lưu lại khóa
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CONSOLIDATED PICKING LIST (BẢNG NHẶT HÀNG TỔNG HỢP THEO SKU) */}
      {pickingListOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPickingListOpen(false);
          }}
        >
          <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-5 py-3.5 print:hidden">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Bảng nhặt hàng tổng hợp (Picking List)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Gom từ <strong>{pickingListOrders.length}</strong> đơn Dropship · Tổng{" "}
                  <strong>
                    {pickingSummary.reduce((s, i) => s + i.totalQty, 0)}
                  </strong>{" "}
                  sản phẩm cần nhặt
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-bold text-white hover:bg-teal-700"
                >
                  <Printer className="h-3.5 w-3.5" />
                  In bảng nhặt
                </button>
                <button
                  type="button"
                  onClick={() => setPickingListOpen(false)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 text-xs">
              {pickingSummary.length === 0 ? (
                <div className="py-10 text-center text-slate-400">
                  Không có đơn nào cần nhặt hàng.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {pickingSummary.map((row, idx) => (
                    <div
                      key={row.sku}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <span className="w-5 text-center font-mono text-[11px] font-bold text-slate-400">
                          {idx + 1}
                        </span>
                        {row.imageUrl && (
                          <img
                            src={row.imageUrl}
                            alt={row.productName}
                            className="h-11 w-11 shrink-0 rounded-lg border border-slate-200 object-cover"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="font-mono text-[11px] font-bold text-teal-800">
                            {row.sku}
                          </div>
                          <div className="font-bold text-slate-900">
                            {row.productName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Phân loại: <strong>{row.variantName}</strong> · Đơn:{" "}
                            <span className="font-mono text-[10px]">
                              {row.orderCodes.join(", ")}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="shrink-0 rounded-xl bg-teal-700 px-3 py-1.5 text-sm font-extrabold tabular-nums text-white">
                        ×{row.totalQty}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: DROPSHIP PORTAL LOGIN ACCOUNT */}
      {accountPartner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl text-xs">
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {accountPartner.loginUser
                    ? "Quản lý tài khoản Cổng Dropship"
                    : "Cấp tài khoản đăng nhập Cổng Dropship"}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Đối tác: <strong>{accountPartner.name}</strong> ({accountPartner.code})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAccountPartner(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!accountPartner.loginUser ? (
              existingDealerMatch ? (
                <div className="space-y-3">
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950">
                    <div className="font-bold">
                      Phát hiện SĐT {existingDealerMatch.phone} đã có tài khoản Đại lý!
                    </div>
                    <div className="mt-1.5 space-y-0.5 text-[11px] text-amber-900">
                      <div>
                        Cửa hàng: <strong>{existingDealerMatch.shopName}</strong> · Chủ shop:{" "}
                        <strong>{existingDealerMatch.fullName}</strong>
                      </div>
                      {existingDealerMatch.address && (
                        <div>Địa chỉ: {existingDealerMatch.address}</div>
                      )}
                      <div>
                        Vai trò hiện tại:{" "}
                        <strong>
                          {existingDealerMatch.role === "CUSTOMER"
                            ? "Đại lý sỉ"
                            : existingDealerMatch.role}
                        </strong>{" "}
                        · Số đơn sỉ đã đặt:{" "}
                        <strong>{existingDealerMatch.orderCount}</strong>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block font-bold text-slate-800">
                      Chọn vai trò cho tài khoản sau khi đồng bộ hồ sơ:
                    </label>
                    <label
                      className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 ${
                        syncTargetRole === "DROPSHIP"
                          ? "border-teal-600 bg-teal-50/70"
                          : "border-slate-200 bg-white"
                      }`}
                    >
                      <input
                        type="radio"
                        name="syncTargetRole"
                        checked={syncTargetRole === "DROPSHIP"}
                        onChange={() => setSyncTargetRole("DROPSHIP")}
                        className="mt-0.5"
                      />
                      <div>
                        <div className="font-bold text-slate-900">
                          Chuyển thành tài khoản Dropship (Khuyến nghị)
                        </div>
                        <div className="text-[11px] text-slate-600">
                          Đồng bộ hồ sơ sang đối tác Dropship, đăng nhập vào thẳng /dropship (giữ nguyên toàn bộ lịch sử đơn sỉ cũ).
                        </div>
                      </div>
                    </label>

                    <label
                      className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 ${
                        syncTargetRole === "CUSTOMER"
                          ? "border-amber-600 bg-amber-50/70"
                          : "border-slate-200 bg-white"
                      }`}
                    >
                      <input
                        type="radio"
                        name="syncTargetRole"
                        checked={syncTargetRole === "CUSTOMER"}
                        onChange={() => setSyncTargetRole("CUSTOMER")}
                        className="mt-0.5"
                      />
                      <div>
                        <div className="font-bold text-slate-900">
                          Giữ nguyên là tài khoản Đại lý sỉ
                        </div>
                        <div className="text-[11px] text-slate-600">
                          Chỉ đồng bộ thông tin hồ sơ & liên kết với đối tác Dropship, tài khoản vẫn vào giao diện mua sỉ bình thường.
                        </div>
                      </div>
                    </label>
                  </div>

                  <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-2 text-[11px] font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={syncResetPassword}
                      onChange={(e) => setSyncResetPassword(e.target.checked)}
                    />
                    Đặt lại mật khẩu mới thành <code className="font-mono">{accPassword}</code> (bỏ tích để giữ nguyên mật khẩu cũ)
                  </label>

                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      disabled={savingAccount}
                      onClick={() => setExistingDealerMatch(null)}
                      className="rounded-xl border border-slate-200 px-3.5 py-2 font-bold text-slate-600"
                    >
                      Quay lại
                    </button>
                    <button
                      type="button"
                      disabled={savingAccount}
                      onClick={() =>
                        handleAccountSubmit("CREATE", { confirmSyncExisting: true })
                      }
                      className="rounded-xl bg-teal-700 px-4 py-2 font-bold text-white hover:bg-teal-800 disabled:opacity-50"
                    >
                      {savingAccount ? "Đang đồng bộ..." : "Xác nhận đồng bộ & Lưu"}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">
                      SĐT đăng nhập *
                    </label>
                    <input
                      type="text"
                      required
                      value={accPhone}
                      onChange={(e) => setAccPhone(e.target.value)}
                      placeholder="09xxxxxxxx"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
                    />
                    <p className="mt-1 text-[10px] text-slate-500">
                      Nếu SĐT này đã có tài khoản Đại lý, hệ thống sẽ tự nhận diện để đồng bộ hồ sơ và cho bạn chọn vai trò.
                    </p>
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">
                      Email đăng nhập (tùy chọn)
                    </label>
                    <input
                      type="email"
                      value={accEmail}
                      onChange={(e) => setAccEmail(e.target.value)}
                      placeholder="partner@shop.com"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">
                      Mật khẩu tạm (tối thiểu 8 ký tự) *
                    </label>
                    <input
                      type="text"
                      required
                      value={accPassword}
                      onChange={(e) => setAccPassword(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono font-bold"
                    />
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setAccountPartner(null)}
                      className="rounded-xl border border-slate-200 px-4 py-2 font-bold text-slate-600"
                    >
                      Hủy
                    </button>
                    <button
                      type="button"
                      disabled={savingAccount || accPhone.length < 8 || accPassword.length < 8}
                      onClick={() => handleAccountSubmit("CREATE")}
                      className="rounded-xl bg-teal-700 px-4 py-2 font-bold text-white hover:bg-teal-800 disabled:opacity-50"
                    >
                      {savingAccount ? "Đang kiểm tra..." : "Cấp tài khoản & Copy Zalo"}
                    </button>
                  </div>
                </div>
              )
            ) : (
              <div className="space-y-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1">
                  <div>
                    SĐT đăng nhập:{" "}
                    <strong className="font-mono text-slate-900">
                      {accountPartner.loginUser.phone}
                    </strong>
                  </div>
                  <div>
                    Vai trò hiện tại:{" "}
                    <strong
                      className={
                        accountPartner.loginUser.role === "CUSTOMER"
                          ? "text-amber-700"
                          : "text-teal-700"
                      }
                    >
                      {accountPartner.loginUser.role === "CUSTOMER"
                        ? "Đại lý sỉ (CUSTOMER)"
                        : "Đối tác Dropship (DROPSHIP)"}
                    </strong>
                  </div>
                  <div>
                    Trạng thái:{" "}
                    <strong
                      className={
                        accountPartner.loginUser.status === "ACTIVE"
                          ? "text-emerald-700"
                          : "text-rose-700"
                      }
                    >
                      {accountPartner.loginUser.status === "ACTIVE"
                        ? "Đang hoạt động"
                        : "Đang tạm khóa"}
                    </strong>
                  </div>
                  <div>
                    Đăng nhập gần nhất:{" "}
                    <strong>{fmtTime(accountPartner.loginUser.lastLoginAt)}</strong>
                  </div>
                </div>

                {/* Role switcher: Đại lý <-> Dropship */}
                <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-3">
                  <div className="mb-1.5 font-bold text-teal-950">
                    Chuyển đổi vai trò tài khoản (Đại lý ↔ Dropship)
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={
                        savingAccount || accountPartner.loginUser.role !== "CUSTOMER"
                      }
                      onClick={() =>
                        handleAccountSubmit("SWITCH_ROLE", { targetRole: "DROPSHIP" })
                      }
                      className={`h-8 rounded-lg text-[11px] font-bold ${
                        accountPartner.loginUser.role !== "CUSTOMER"
                          ? "bg-teal-700 text-white"
                          : "border border-teal-300 bg-white text-teal-800 hover:bg-teal-100"
                      }`}
                    >
                      {accountPartner.loginUser.role !== "CUSTOMER"
                        ? "✓ Đang là Dropship"
                        : "Chuyển sang Dropship"}
                    </button>
                    <button
                      type="button"
                      disabled={
                        savingAccount || accountPartner.loginUser.role === "CUSTOMER"
                      }
                      onClick={() =>
                        handleAccountSubmit("SWITCH_ROLE", { targetRole: "CUSTOMER" })
                      }
                      className={`h-8 rounded-lg text-[11px] font-bold ${
                        accountPartner.loginUser.role === "CUSTOMER"
                          ? "bg-amber-600 text-white"
                          : "border border-amber-300 bg-white text-amber-800 hover:bg-amber-50"
                      }`}
                    >
                      {accountPartner.loginUser.role === "CUSTOMER"
                        ? "✓ Đang là Đại lý"
                        : "Chuyển sang Đại lý"}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Đặt lại mật khẩu mới (tối thiểu 8 ký tự)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={accPassword}
                      onChange={(e) => setAccPassword(e.target.value)}
                      className="flex-1 rounded-xl border border-slate-200 px-3 py-2 font-mono font-bold"
                    />
                    <button
                      type="button"
                      disabled={savingAccount || accPassword.length < 8}
                      onClick={() => handleAccountSubmit("RESET_PASSWORD")}
                      className="rounded-xl bg-slate-900 px-3 py-2 font-bold text-white hover:bg-teal-700 disabled:opacity-50"
                    >
                      Đặt lại MK
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    disabled={savingAccount}
                    onClick={() =>
                      handleAccountSubmit("TOGGLE_STATUS", {
                        nextStatus:
                          accountPartner.loginUser?.status === "ACTIVE"
                            ? "SUSPENDED"
                            : "ACTIVE",
                      })
                    }
                    className={`rounded-xl px-3.5 py-2 font-bold ${
                      accountPartner.loginUser.status === "ACTIVE"
                        ? "border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-600 hover:text-white"
                        : "bg-emerald-600 text-white hover:bg-emerald-700"
                    }`}
                  >
                    {accountPartner.loginUser.status === "ACTIVE"
                      ? "Khóa tài khoản"
                      : "Mở khóa tài khoản"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAccountPartner(null)}
                    className="rounded-xl border border-slate-200 px-4 py-2 font-bold text-slate-600"
                  >
                    Đóng
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: RETURN INSPECTION & UNBOXING VIDEO UPLOAD */}
      {inspectOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectOrder(null);
          }}
        >
          <form
            onSubmit={handleSubmitInspection}
            className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 bg-rose-50/70 px-5 py-3.5">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Kiểm hàng hoàn & Video mở hàng — {inspectOrder.orderCode}
                </h3>
                <p className="text-[11px] text-slate-600">
                  Đối tác: <strong>{inspectOrder.dropshipPartner?.name}</strong> · Tiền hàng:{" "}
                  <strong>{fmtVnd(inspectOrder.subtotal ?? inspectOrder.totalAmount)}</strong> · Phí ĐG:{" "}
                  <strong>{fmtVnd(inspectOrder.packingFee ?? 0)}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectOrder(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
              {/* Seller Dispute Alert */}
              {inspectOrder.returnDisputeStatus === "DISPUTED" && (
                <div className="rounded-xl border border-orange-300 bg-orange-50 p-3 text-orange-950">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-extrabold text-orange-800">
                      <AlertTriangle className="h-4 w-4" />
                      Nhà bán hàng đang KHIẾU NẠI đơn hoàn này
                    </span>
                    <button
                      type="button"
                      disabled={savingInspect}
                      onClick={handleResolveDispute}
                      className="rounded-lg bg-orange-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-orange-700"
                    >
                      Đánh dấu đã giải quyết
                    </button>
                  </div>
                  <p className="mt-1.5 whitespace-pre-wrap text-[11px] text-orange-900">
                    {inspectOrder.returnDisputeNote}
                  </p>
                </div>
              )}

              {/* 1. Unboxing Video Upload (R2 Direct Presigned PUT, 15d TTL) */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900">
                      1. Video quay mở hàng hoàn (MP4 / MOV / WebM ≤ 50MB)
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Lưu trực tiếp trên R2 & tự động xóa sau 15 ngày để chống tràn bộ nhớ. Nhà bán hàng có thể xem & tải về khiếu nại sàn.
                    </div>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-[11px] font-bold text-white hover:bg-teal-700">
                    {videoUploading ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Đang tải video...
                      </>
                    ) : (
                      <>
                        <Upload className="h-3.5 w-3.5" />
                        {uploadedVideoKey ? "Thay video khác" : "Chọn video tải lên"}
                      </>
                    )}
                    <input
                      type="file"
                      accept="video/mp4,video/quicktime,video/webm"
                      className="hidden"
                      disabled={videoUploading}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadReturnVideo(f);
                      }}
                    />
                  </label>
                </div>
                {uploadedVideoKey && (
                  <div className="mt-2.5 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] text-emerald-900">
                    <span className="truncate font-semibold">
                      <Film className="mr-1 inline h-3.5 w-3.5" />
                      {uploadedVideoName || "Video đã tải lên"}
                    </span>
                    {inspectOrder.returnVideoStorageKey && (
                      <a
                        href={`/api/admin/dropship/orders/${inspectOrder.id}/return`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="shrink-0 font-bold text-emerald-700 underline"
                      >
                        Xem video
                      </a>
                    )}
                  </div>
                )}
              </div>

              {/* 2. Per-item Inspection */}
              <div>
                <div className="mb-1.5 font-bold text-slate-900">
                  2. Kiểm đếm từng sản phẩm trong đơn hoàn
                </div>
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {inspectItems.map((it, idx) => (
                    <div
                      key={`${it.sku}-${idx}`}
                      className="grid grid-cols-1 gap-2 p-3 sm:grid-cols-12 sm:items-center"
                    >
                      <div className="sm:col-span-6">
                        <div className="font-mono text-[10px] font-bold text-teal-800">
                          {it.sku} · Đặt: {it.orderedQty}
                        </div>
                        <div className="font-bold text-slate-900">
                          {it.productName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {it.variantName}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2 sm:col-span-6">
                        <div>
                          <label className="block text-[10px] font-bold text-emerald-700">
                            Nguyên vẹn (nhập kho)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={it.orderedQty}
                            value={it.goodQty}
                            onChange={(e) => {
                              const val = Math.max(
                                0,
                                Math.min(it.orderedQty, parseInt(e.target.value || "0", 10) || 0)
                              );
                              setInspectItems((prev) =>
                                prev.map((row, i) =>
                                  i === idx
                                    ? { ...row, goodQty: val, damagedQty: it.orderedQty - val }
                                    : row
                                )
                              );
                            }}
                            className="mt-0.5 w-full rounded-lg border border-emerald-200 px-2 py-1.5 font-bold tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-rose-700">
                            Hư hỏng / Mất
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={it.orderedQty}
                            value={it.damagedQty}
                            onChange={(e) => {
                              const val = Math.max(
                                0,
                                Math.min(it.orderedQty, parseInt(e.target.value || "0", 10) || 0)
                              );
                              setInspectItems((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, damagedQty: val } : row
                                )
                              );
                            }}
                            className="mt-0.5 w-full rounded-lg border border-rose-200 px-2 py-1.5 font-bold tabular-nums"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 3. Fault Attribution */}
              <div className="space-y-2">
                <div className="font-bold text-slate-900">
                  3. Xác định nguyên nhân / Lỗi đơn hoàn *
                </div>
                <label
                  className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 ${
                    inspectFault === "SELLER_OR_CARRIER"
                      ? "border-violet-600 bg-violet-50/70"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  <input
                    type="radio"
                    name="inspectFault"
                    checked={inspectFault === "SELLER_OR_CARRIER"}
                    onChange={() => setInspectFault("SELLER_OR_CARRIER")}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-bold text-slate-900">
                      Không phải lỗi kho (Khách bom / Hoàn sàn / Lỗi ĐVVC)
                    </div>
                    <div className="text-[11px] text-slate-600">
                      • Giữ nguyên phí đóng gói & tiền hàng đã ghi nợ.<br />
                      • Cộng số lượng <strong>Nguyên vẹn</strong> vào <strong>Kho riêng của nhà bán hàng</strong> (lần sau lên đơn lấy từ kho riêng sẽ tính tiền hàng = 0đ).
                    </div>
                  </div>
                </label>

                <label
                  className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 ${
                    inspectFault === "WAREHOUSE_FAULT"
                      ? "border-rose-600 bg-rose-50/70"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  <input
                    type="radio"
                    name="inspectFault"
                    checked={inspectFault === "WAREHOUSE_FAULT"}
                    onChange={() => setInspectFault("WAREHOUSE_FAULT")}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-bold text-rose-800">
                      Lỗi do Kho (Gửi nhầm mẫu / Thiếu hàng / Sản phẩm lỗi)
                    </div>
                    <div className="text-[11px] text-slate-600">
                      • Hoàn <strong>100% tiền hàng + 100% phí đóng gói</strong> vào sổ công nợ đối tác.<br />
                      • Không cộng vào Kho riêng seller.
                    </div>
                  </div>
                </label>

                {inspectFault === "WAREHOUSE_FAULT" && (
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-[11px] font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={inspectRestockMain}
                      onChange={(e) => setInspectRestockMain(e.target.checked)}
                    />
                    Nhập lại số lượng nguyên vẹn về Kho tổng bán sỉ
                  </label>
                )}
              </div>

              {/* 4. Return Note */}
              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Ghi chú tình trạng hàng hoàn (hiển thị cho nhà bán hàng)
                </label>
                <textarea
                  rows={2}
                  value={inspectNote}
                  onChange={(e) => setInspectNote(e.target.value)}
                  placeholder="VD: Đã quay video mở kiện, hàng còn nguyên tem mác, đã nhập kho riêng cho shop..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3">
              <button
                type="button"
                onClick={() => setInspectOrder(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={savingInspect || videoUploading}
                className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                {savingInspect
                  ? "Đang xác nhận..."
                  : "Xác nhận kiểm hàng hoàn"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: PARTNER CURATED DROP PRODUCTS LIST */}
      {dropCatalogPartner && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 backdrop-blur-xs sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDropCatalogPartner(null);
          }}
        >
          <div className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-xs shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 bg-violet-50/70 px-5 py-3.5">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Danh sách sản phẩm Drop — {dropCatalogPartner.name} ({dropCatalogPartner.code})
                </h3>
                <p className="text-[11px] text-slate-600">
                  Theo dõi các mã sản phẩm nhà bán hàng đang chọn bán, tồn kho khả dụng (tồn đệm: {dropCatalogPartner.safetyStockBuffer}) và sản lượng 30 ngày
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDropCatalogPartner(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {loadingDropCatalog || !dropCatalogData ? (
              <div className="flex flex-col items-center justify-center gap-2 py-16 text-slate-500">
                <Loader2 className="h-6 w-6 animate-spin text-teal-700" />
                Đang tải danh sách sản phẩm Drop...
              </div>
            ) : (
              <>
                {/* Stats & Filter Bar */}
                <div className="space-y-2.5 border-b border-slate-100 bg-slate-50/60 px-5 py-3">
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="rounded-lg bg-slate-900 px-2.5 py-1 font-bold text-white">
                      {dropCatalogData.stats.totalProducts} sản phẩm · {dropCatalogData.stats.totalSkus} SKU
                    </span>
                    <span className="rounded-lg bg-rose-100 px-2.5 py-1 font-bold text-rose-700">
                      Hết hàng: {dropCatalogData.stats.oosSkus} SKU
                    </span>
                    <span className="rounded-lg bg-amber-100 px-2.5 py-1 font-bold text-amber-800">
                      Sắp hết (≤5): {dropCatalogData.stats.lowSkus} SKU
                    </span>
                    {dropCatalogData.stats.totalPartnerStock > 0 && (
                      <span className="rounded-lg bg-violet-100 px-2.5 py-1 font-bold text-violet-800">
                        Kho riêng hoàn: {dropCatalogData.stats.totalPartnerStock} SP
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="search"
                      value={dropCatalogSearch}
                      onChange={(e) => setDropCatalogSearch(e.target.value)}
                      placeholder="Tìm mã SP, tên sản phẩm, mã SKU..."
                      className="h-8 min-w-[200px] flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs focus:border-teal-600 focus:outline-none"
                    />
                    <div className="flex flex-wrap gap-1">
                      {(
                        [
                          { id: "ALL", label: "Tất cả" },
                          { id: "IN_STOCK", label: "Còn hàng" },
                          { id: "LOW_STOCK", label: "Sắp hết" },
                          { id: "OUT_OF_STOCK", label: "Hết hàng" },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setDropCatalogFilter(f.id)}
                          className={`h-8 rounded-lg px-2.5 text-[11px] font-bold ${
                            dropCatalogFilter === f.id
                              ? "bg-teal-700 text-white"
                              : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Product List */}
                <div className="flex-1 space-y-3 overflow-y-auto p-5">
                  {(() => {
                    const q = dropCatalogSearch.trim().toLowerCase();
                    const filtered = dropCatalogData.products.filter((p) => {
                      const matchesSearch =
                        !q ||
                        p.code.toLowerCase().includes(q) ||
                        p.name.toLowerCase().includes(q) ||
                        p.variants.some(
                          (v) =>
                            v.sku.toLowerCase().includes(q) ||
                            v.variantName.toLowerCase().includes(q)
                        );
                      if (!matchesSearch) return false;
                      if (dropCatalogFilter === "IN_STOCK")
                        return p.variants.some((v) => v.availableQty > 5);
                      if (dropCatalogFilter === "LOW_STOCK")
                        return p.variants.some(
                          (v) => v.availableQty > 0 && v.availableQty <= 5
                        );
                      if (dropCatalogFilter === "OUT_OF_STOCK")
                        return p.variants.some((v) => v.availableQty <= 0);
                      return true;
                    });

                    if (dropCatalogData.products.length === 0) {
                      return (
                        <div className="rounded-xl border border-dashed border-slate-300 py-12 text-center text-slate-500">
                          Đối tác này chưa chọn sản phẩm nào vào danh mục Drop trên `/dropship`.
                        </div>
                      );
                    }
                    if (filtered.length === 0) {
                      return (
                        <div className="py-10 text-center text-slate-400">
                          Không tìm thấy sản phẩm Drop nào khớp bộ lọc.
                        </div>
                      );
                    }

                    return filtered.map((p) => (
                      <div
                        key={p.id}
                        className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 flex-1 items-start gap-3">
                            {p.imageUrl ? (
                              <img
                                src={p.imageUrl}
                                alt={p.name}
                                className="h-14 w-14 shrink-0 rounded-xl border border-slate-200 object-cover"
                              />
                            ) : (
                              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[10px] text-slate-400">
                                No img
                              </div>
                            )}
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {p.code && (
                                  <span className="rounded bg-teal-700 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                                    {p.code}
                                  </span>
                                )}
                                <h4 className="font-extrabold text-slate-900">
                                  {p.name}
                                </h4>
                                {!p.isActive && (
                                  <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                                    Đã ẩn SP
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                                <span>{p.categoryName}</span>
                                <span>·</span>
                                <span className="font-bold text-teal-800">
                                  Giá sỉ từ {fmtVnd(p.minPrice)}
                                </span>
                                <span>·</span>
                                <span>
                                  Bán 30d:{" "}
                                  <strong className="text-slate-900">
                                    {p.sold30d} SP
                                  </strong>
                                </span>
                                <span>·</span>
                                <span>Thêm lúc {fmtTime(p.addedAt)}</span>
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={removingDropProdId === p.id}
                            onClick={() =>
                              handleRemovePartnerDropProduct(p.id, p.name)
                            }
                            title="Gỡ khỏi danh mục Drop của đối tác này"
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="mt-2.5 grid grid-cols-2 gap-1.5 border-t border-slate-100 pt-2.5 sm:grid-cols-3 lg:grid-cols-4">
                          {p.variants.map((v) => (
                            <div
                              key={v.id}
                              className={`flex items-center justify-between gap-2 rounded-lg border px-2 py-1.5 text-[11px] ${
                                v.availableQty <= 0
                                  ? "border-rose-200 bg-rose-50/50"
                                  : v.availableQty <= 5
                                    ? "border-amber-200 bg-amber-50/40"
                                    : "border-slate-200 bg-slate-50/50"
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="truncate font-bold text-slate-900">
                                  {v.variantName || v.sku}
                                </div>
                                <div className="truncate font-mono text-[10px] text-slate-500">
                                  {v.sku} · {fmtVnd(v.wholesalePrice)}
                                </div>
                                <div className="flex flex-wrap gap-1 text-[9px]">
                                  {v.sold30d > 0 && (
                                    <span className="font-bold text-teal-700">
                                      Bán 30d: {v.sold30d}
                                    </span>
                                  )}
                                  {v.partnerStockQty > 0 && (
                                    <span className="font-bold text-violet-700">
                                      Kho riêng: {v.partnerStockQty}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <span
                                className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${
                                  v.availableQty <= 0
                                    ? "bg-rose-600 text-white"
                                    : v.availableQty <= 5
                                      ? "bg-amber-500 text-white"
                                      : "bg-emerald-100 text-emerald-800"
                                }`}
                              >
                                {v.availableQty}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ));
                  })()}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* MODAL: BARCODE / TRACKING SCANNER FOR FAST RETURN INSPECTION */}
      {scannerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setScannerOpen(false);
          }}
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white text-xs shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 bg-rose-50 px-4 py-3">
              <div className="flex items-center gap-2">
                <ScanLine className="h-4 w-4 text-rose-600" />
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Quét mã vận đơn kiểm hàng hoàn
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Đưa mã vạch tem hoàn vào camera hoặc quét súng USB
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setScannerOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 p-4">
              <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-slate-950">
                <video
                  ref={scannerVideoRef}
                  playsInline
                  muted
                  className="h-full w-full object-cover"
                />
                <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-rose-500/80 shadow-[0_0_8px_rgba(244,63,94,0.9)]" />
              </div>

              {scannerError && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900">
                  {scannerError}
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleMatchScannedCode(scanCode);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  autoFocus
                  value={scanCode}
                  onChange={(e) => {
                    setScanCode(e.target.value);
                    setScannerError("");
                  }}
                  placeholder="Quét súng USB hoặc nhập mã vận đơn / mã đơn..."
                  className="flex-1 rounded-xl border border-slate-200 px-3 py-2 font-mono font-bold"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-rose-600 px-3.5 py-2 font-bold text-white hover:bg-rose-700"
                >
                  Tìm & Kiểm
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: DEBT LEDGER & ZALO SETTLEMENT */}
      {debtPartner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-5 py-3.5">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Sổ công nợ & Ghi nhận thanh toán — {debtPartner.name}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Zalo: <strong>{debtPartner.zaloPhone}</strong> · Công nợ hiện tại:{" "}
                  <strong className="text-rose-700">
                    {fmtVnd(debtPartner.debtBalance)}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDebtPartner(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
              <form
                onSubmit={handleSubmitDebt}
                className="grid grid-cols-1 gap-2.5 rounded-xl border border-teal-200 bg-teal-50/40 p-3.5 sm:grid-cols-2"
              >
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Loại bút toán
                  </label>
                  <select
                    value={debtType}
                    onChange={(e) =>
                      setDebtType(
                        e.target.value as "PAYMENT_RECEIVED" | "MANUAL_ADJUSTMENT"
                      )
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-semibold"
                  >
                    <option value="PAYMENT_RECEIVED">
                      Thu tiền đối soát (giảm công nợ)
                    </option>
                    <option value="MANUAL_ADJUSTMENT">
                      Điều chỉnh công nợ (+ tăng / - giảm)
                    </option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Số tiền (VND) *
                  </label>
                  <input
                    type="number"
                    required
                    value={debtAmount}
                    onChange={(e) => setDebtAmount(e.target.value)}
                    placeholder="VD: 5000000"
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Mã giao dịch / Tham chiếu
                  </label>
                  <input
                    type="text"
                    value={debtRef}
                    onChange={(e) => setDebtRef(e.target.value)}
                    placeholder="VD: VCB-2312-9981"
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Ghi chú đối soát *
                  </label>
                  <input
                    type="text"
                    required
                    value={debtNote}
                    onChange={(e) => setDebtNote(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 sm:col-span-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        copyText(buildZaloDebtReportText(debtPartner), "copy-debt-msg")
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 font-bold text-blue-700 hover:bg-blue-100"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      {copiedId === "copy-debt-msg" ? "Đã copy!" : "Copy Zalo"}
                    </button>
                    <a
                      href={`/api/admin/dropship/debt/export?partnerId=${debtPartner.id}&range=7d`}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 font-bold text-emerald-800 hover:bg-emerald-100"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Excel 7d
                    </a>
                    <a
                      href={`/api/admin/dropship/debt/export?partnerId=${debtPartner.id}&range=month`}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 font-bold text-emerald-800 hover:bg-emerald-100"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Excel Tháng
                    </a>
                    <a
                      href={`/api/admin/dropship/debt/export?partnerId=${debtPartner.id}&range=all`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-bold text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Tất cả
                    </a>
                  </div>
                  <button
                    type="submit"
                    disabled={savingDebt}
                    className="rounded-lg bg-teal-700 px-4 py-2 font-bold text-white hover:bg-teal-800 disabled:opacity-50"
                  >
                    {savingDebt ? "Đang ghi sổ..." : "Xác nhận ghi sổ công nợ"}
                  </button>
                </div>
              </form>

              <div>
                <h4 className="mb-2 text-[11px] font-bold uppercase text-slate-500">
                  Lịch sử sổ cái công nợ ({debtLedger.length})
                </h4>
                {loadingLedger ? (
                  <div className="py-6 text-center text-slate-400">
                    Đang tải sổ cái...
                  </div>
                ) : debtLedger.length === 0 ? (
                  <div className="rounded-xl border border-slate-100 py-6 text-center text-slate-400">
                    Chưa có giao dịch công nợ nào.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {debtLedger.map((entry) => (
                      <div
                        key={entry.id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                entry.amount < 0
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-rose-100 text-rose-700"
                              }`}
                            >
                              {entry.type}
                            </span>
                            {entry.referenceCode && (
                              <span className="font-mono text-[10px] text-slate-500">
                                {entry.referenceCode}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-700">
                            {entry.note}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {fmtTime(entry.createdAt)}
                          </div>
                        </div>
                        <div className="shrink-0 text-right tabular-nums">
                          <div
                            className={`text-xs font-extrabold ${
                              entry.amount < 0
                                ? "text-emerald-700"
                                : "text-rose-700"
                            }`}
                          >
                            {entry.amount > 0 ? "+" : ""}
                            {fmtVnd(entry.amount)}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Dư nợ: {fmtVnd(entry.balanceAfter)}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
