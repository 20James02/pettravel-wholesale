"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArchiveRestore,
  BarChart3,
  Bell,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Film,
  History,
  KeyRound,
  Layers,
  Loader2,
  LogOut,
  MessageCircle,
  Minus,
  Package,
  PlayCircle,
  Plus,
  PlusCircle,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Upload,
  Wallet,
  X,
} from "lucide-react";
import { getEffectiveUnitPrice, normalizeVietnamese } from "@/lib/text";

interface DropVariant {
  id: string;
  sku: string;
  variantName: string;
  color: string;
  size: string;
  imageUrl: string;
  packUnit: string;
  wholesalePrice: number;
  tierPrices?: Array<{ minQty: number; price: number }>;
  availableQty: number;
  partnerStockQty?: number;
  stockStatus: "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";
}

interface DropProduct {
  id: string;
  code: string;
  name: string;
  imageUrl: string;
  categoryId: string;
  categoryName: string;
  minPrice: number;
  totalStock: number;
  totalPartnerStock?: number;
  variants: DropVariant[];
}

interface PartnerStockItem {
  id: string;
  variantId: string;
  qty: number;
  sku: string;
  variantName: string;
  imageUrl: string;
  wholesalePrice: number;
  productId: string;
  productCode: string;
  productName: string;
  updatedAt: string;
  daysInStock?: number;
}

interface StockLogItem {
  id: string;
  variantId: string;
  sku: string;
  productName: string;
  variantName: string;
  type: string;
  qtyChange: number;
  qtyAfter: number;
  orderCode: string;
  note: string;
  createdAt: string;
}

interface WithdrawalItem {
  id: string;
  status: string;
  itemsJson: string;
  totalUnits: number;
  shippingAddress: string;
  trackingCode: string;
  note: string;
  adminNote: string;
  createdAt: string;
}

interface PortalNotification {
  id: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

interface SellerAnalytics {
  orders30d: number;
  totalUnits30d: number;
  productSpend30d: number;
  packingFees30d: number;
  returnedOrders30d: number;
  returnRate30d: number;
  warehouseFaultCount: number;
  sellerFaultCount: number;
  partnerStockTotalUnits: number;
  partnerStockValue: number;
  totalPackingFeesLedger: number;
  totalProductChargesLedger: number;
}

interface CatalogPickProduct {
  id: string;
  code: string;
  name: string;
  imageUrl: string;
  categoryId: string;
  categoryName: string;
  variantCount: number;
  minPrice: number;
  totalStock: number;
  inDropCatalog: boolean;
}

interface PortalOrder {
  id: string;
  orderCode: string;
  externalOrderCode: string | null;
  status: string;
  carrierName: string;
  trackingCode: string;
  shippingLabelFileName: string;
  hasShippingLabel: boolean;
  note: string;
  subtotal: number;
  packingFee: number;
  totalAmount: number;
  returnStatus: string;
  returnFaultParty: string;
  returnNote: string;
  hasReturnVideo: boolean;
  returnVideoFileName: string;
  returnVideoExpiresAt: string | null;
  videoDaysLeft?: number | null;
  returnItemsJson: string;
  returnDisputeStatus: string;
  returnDisputeNote: string;
  createdAt: string;
  items: Array<{
    id: string;
    variantId?: string | null;
    sku: string;
    productName: string;
    variantName: string;
    imageUrl: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    stockSource?: string;
  }>;
}

interface DebtEntry {
  id: string;
  type: string;
  amount: number;
  balanceAfter: number;
  referenceCode: string;
  note: string;
  createdAt: string;
}

interface PartnerProfile {
  id: string;
  code: string;
  name: string;
  contactName: string;
  zaloPhone: string;
  channels: string;
  billingNote: string;
  safetyStockBuffer: number;
  packingFeePerItem: number;
  creditLimit: number;
  debtBalance: number;
  totalOrderedAmount: number;
  totalPaidAmount: number;
  adminZaloPhone: string;
  adminZaloName: string;
}

const ORDER_STATUS_VI: Record<string, { label: string; cls: string }> = {
  PENDING: { label: "Chờ xử lý", cls: "bg-amber-100 text-amber-800" },
  CONFIRMED: { label: "Đã xác nhận", cls: "bg-blue-100 text-blue-800" },
  PACKING: { label: "Đang đóng gói", cls: "bg-violet-100 text-violet-800" },
  SHIPPED: { label: "Đang giao hàng", cls: "bg-teal-100 text-teal-800" },
  COMPLETED: { label: "Hoàn tất", cls: "bg-emerald-100 text-emerald-800" },
  RETURNED: { label: "Hoàn trả", cls: "bg-orange-100 text-orange-800" },
  CANCELLED: { label: "Đã hủy", cls: "bg-rose-100 text-rose-700" },
};

function fmtVnd(n: number) {
  return `${n.toLocaleString("vi-VN")} đ`;
}

function fmtTime(iso: string) {
  return new Date(iso).toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function DropshipPortalClient() {
  const router = useRouter();
  const [tab, setTab] = useState<
    "stock" | "private_stock" | "orders" | "debt" | "catalog"
  >("stock");
  const [privateStockSearch, setPrivateStockSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [partner, setPartner] = useState<PartnerProfile | null>(null);
  const [analytics, setAnalytics] = useState<SellerAnalytics | null>(null);
  const [dropProducts, setDropProducts] = useState<DropProduct[]>([]);
  const [partnerStocks, setPartnerStocks] = useState<PartnerStockItem[]>([]);
  const [stockLogs, setStockLogs] = useState<StockLogItem[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalItem[]>([]);
  const [notifications, setNotifications] = useState<PortalNotification[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);

  // Private Stock Withdrawal Modal state
  const [withdrawModalOpen, setWithdrawModalOpen] = useState(false);
  const [withdrawQtyMap, setWithdrawQtyMap] = useState<Record<string, number>>({});
  const [withdrawAddress, setWithdrawAddress] = useState("");
  const [withdrawNote, setWithdrawNote] = useState("");
  const [submittingWithdraw, setSubmittingWithdraw] = useState(false);
  const [orders, setOrders] = useState<PortalOrder[]>([]);
  const [debtLedger, setDebtLedger] = useState<DebtEntry[]>([]);
  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([]);
  const [fetchedAt, setFetchedAt] = useState<string>("");
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Return Video Modal & Dispute Modal state
  const [videoOrder, setVideoOrder] = useState<PortalOrder | null>(null);
  const [disputeOrder, setDisputeOrder] = useState<PortalOrder | null>(null);
  const [disputeNote, setDisputeNote] = useState("");
  const [sendingDispute, setSendingDispute] = useState(false);

  // Selected quantities from Seller's Private Return Stock (0đ product cost!)
  const [ownStockQtyMap, setOwnStockQtyMap] = useState<Record<string, number>>({});

  // Stock monitor filters
  const [stockSearch, setStockSearch] = useState("");
  const [stockCat, setStockCat] = useState("");
  const [stockStateFilter, setStockStateFilter] = useState<
    "" | "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK"
  >("");

  // Warehouse catalog picker state
  const [catalogList, setCatalogList] = useState<CatalogPickProduct[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [catSearch, setCatSearch] = useState("");
  const [catFilterId, setCatFilterId] = useState("");
  const [togglingProdId, setTogglingProdId] = useState<string | null>(null);

  // Orders filter
  const [orderStatusFilter, setOrderStatusFilter] = useState("");
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  // Quick Order Modal state
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [pickingProduct, setPickingProduct] = useState<DropProduct | null>(null);
  const [clientRequestId, setClientRequestId] = useState("");
  const [modalSearch, setModalSearch] = useState("");
  const [selectedQtyMap, setSelectedQtyMap] = useState<Record<string, number>>({});
  const [labelFile, setLabelFile] = useState<File | null>(null);
  const [autoDetectedHint, setAutoDetectedHint] = useState("");
  const [externalOrderCode, setExternalOrderCode] = useState("");
  const [carrierName, setCarrierName] = useState("");
  const [trackingCode, setTrackingCode] = useState("");
  const [orderNote, setOrderNote] = useState("");
  const [submittingOrder, setSubmittingOrder] = useState(false);

  // Alert banner & Change Password Modal state
  const [showAlertDetails, setShowAlertDetails] = useState(false);
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [curPw, setCurPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [savingPw, setSavingPw] = useState(false);
  const [pwError, setPwError] = useState("");

  const showToast = (type: "ok" | "err", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  };

  const loadPortal = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await fetch("/api/dropship/portal", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/login?next=/dropship");
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error || "Không thể tải dữ liệu Cổng Dropship");
        return;
      }
      setPartner(data.partner);
      setAnalytics(data.analytics || null);
      setDropProducts(data.dropProducts || []);
      setPartnerStocks(data.partnerStocks || []);
      setStockLogs(data.stockLogs || []);
      setWithdrawals(data.withdrawals || []);
      setNotifications(data.notifications || []);
      setOrders(data.orders || []);
      setDebtLedger(data.debtLedger || []);
      setCategories(data.categories || []);
      setFetchedAt(data.fetchedAt || new Date().toISOString());
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [router]);

  const loadWarehouseCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    try {
      const res = await fetch("/api/dropship/catalog", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setCatalogList(data.products || []);
      }
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    loadPortal();
  }, [loadPortal]);

  useEffect(() => {
    if (tab === "catalog" && catalogList.length === 0) {
      loadWarehouseCatalog();
    }
  }, [tab, catalogList.length, loadWarehouseCatalog]);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  const unreadNotifCount = notifications.filter((n) => !n.isRead).length;

  const handleMarkAllNotifsRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    await fetch("/api/account/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAllRead: true }),
    }).catch(() => {});
  };

  const openWithdrawModal = () => {
    const initial: Record<string, number> = {};
    for (const ps of partnerStocks) {
      if (ps.qty > 0) initial[ps.variantId] = ps.qty;
    }
    setWithdrawQtyMap(initial);
    setWithdrawAddress("");
    setWithdrawNote("");
    setWithdrawModalOpen(true);
  };

  const handleSubmitWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    const items = Object.entries(withdrawQtyMap)
      .filter(([, q]) => q > 0)
      .map(([variantId, qty]) => ({ variantId, qty }));
    if (items.length === 0) {
      showToast("err", "Vui lòng chọn ít nhất 1 sản phẩm cần rút");
      return;
    }
    setSubmittingWithdraw(true);
    try {
      const res = await fetch("/api/dropship/private-stock/withdraw", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items,
          shippingAddress: withdrawAddress,
          note: withdrawNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error || "Không thể gửi yêu cầu rút hàng");
        return;
      }
      setWithdrawModalOpen(false);
      showToast("ok", "Đã gửi phiếu yêu cầu rút hàng tồn kho riêng tới Admin!");
      await loadPortal(true);
    } finally {
      setSubmittingWithdraw(false);
    }
  };

  const handleToggleDropProduct = async (productId: string, currentlyIn: boolean) => {
    setTogglingProdId(productId);
    try {
      const res = currentlyIn
        ? await fetch(`/api/dropship/catalog?productId=${encodeURIComponent(productId)}`, {
            method: "DELETE",
          })
        : await fetch("/api/dropship/catalog", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ productId }),
          });
      if (res.ok) {
        setCatalogList((prev) =>
          prev.map((p) =>
            p.id === productId ? { ...p, inDropCatalog: !currentlyIn } : p
          )
        );
        await loadPortal(true);
        showToast(
          "ok",
          currentlyIn
            ? "Đã gỡ sản phẩm khỏi danh mục Drop"
            : "Đã thêm sản phẩm vào danh mục Drop!"
        );
      }
    } finally {
      setTogglingProdId(null);
    }
  };

  const openQuickOrderModal = (
    prefillProduct?: DropProduct,
    prefillOwnVariantId?: string
  ) => {
    setSelectedQtyMap({});
    setOwnStockQtyMap(prefillOwnVariantId ? { [prefillOwnVariantId]: 1 } : {});
    setLabelFile(null);
    setAutoDetectedHint("");
    setExternalOrderCode("");
    setCarrierName("");
    setTrackingCode("");
    setOrderNote("");
    setModalSearch("");
    setPickingProduct(prefillProduct || null);
    setClientRequestId(
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
    );
    setOrderModalOpen(true);
  };

  const handleSubmitDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeOrder || disputeNote.trim().length < 5) return;
    setSendingDispute(true);
    try {
      const res = await fetch(`/api/dropship/orders/${disputeOrder.id}/dispute`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: disputeNote.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error || "Không thể gửi phản hồi");
        return;
      }
      setDisputeOrder(null);
      setDisputeNote("");
      showToast("ok", "Đã gửi phản hồi / khiếu nại tới Admin phụ trách!");
      await loadPortal(true);
    } finally {
      setSendingDispute(false);
    }
  };

  /**
   * Auto-detect carrier, tracking code, and Shopee/TikTok order code from filename & PDF text stream.
   */
  const handleLabelFileSelected = async (file: File | null) => {
    setLabelFile(file);
    setAutoDetectedHint("");
    if (!file) return;
    try {
      let textPool = file.name.toUpperCase();
      if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
        const slice = await file.slice(0, 120_000).arrayBuffer();
        const latin = new TextDecoder("latin1").decode(slice);
        textPool += " " + latin.replace(/[^\x20-\x7E]+/g, " ");
      }

      let foundCarrier = "";
      let foundTracking = "";
      let foundExtCode = "";

      const spxMatch = textPool.match(/\b(SPXVN[A-Z0-9]{8,18})\b/);
      const ghtkMatch = textPool.match(/\b(S\d{6,10}\.[A-Z0-9.]{5,18})\b/);
      const ghnMatch = textPool.match(/\b(G[A-Z0-9]{7,12})\b/);
      const njvMatch = textPool.match(/\b(NJV[A-Z0-9]{8,16})\b/);
      const vtpMatch = textPool.match(/\b(VTP[A-Z0-9]{8,16})\b/);
      const shopeeOrdMatch = textPool.match(/\b(2[4-9][01]\d[0-3]\d[A-Z0-9]{8})\b/);

      if (spxMatch) {
        foundTracking = spxMatch[1];
        foundCarrier = "SPX Express";
      } else if (ghtkMatch) {
        foundTracking = ghtkMatch[1];
        foundCarrier = "GHTK";
      } else if (njvMatch) {
        foundTracking = njvMatch[1];
        foundCarrier = "Ninja Van";
      } else if (vtpMatch) {
        foundTracking = vtpMatch[1];
        foundCarrier = "Viettel Post";
      } else if (ghnMatch && textPool.includes("GHN")) {
        foundTracking = ghnMatch[1];
        foundCarrier = "GHN";
      } else if (textPool.includes("J&T") || textPool.includes("JT")) {
        foundCarrier = "J&T Express";
      }

      if (shopeeOrdMatch) {
        foundExtCode = shopeeOrdMatch[1];
      }

      if (foundTracking && !trackingCode) setTrackingCode(foundTracking);
      if (foundCarrier && !carrierName) setCarrierName(foundCarrier);
      if (foundExtCode && !externalOrderCode) setExternalOrderCode(foundExtCode);

      const hints = [foundCarrier, foundTracking, foundExtCode].filter(Boolean);
      if (hints.length > 0) {
        setAutoDetectedHint(`Tự nhận diện: ${hints.join(" · ")}`);
      }
    } catch {
      // Ignore parse errors; user can always enter manually
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError("");
    if (newPw.length < 8) {
      setPwError("Mật khẩu mới tối thiểu 8 ký tự (gồm chữ hoa, chữ thường, số)");
      return;
    }
    if (newPw !== confirmPw) {
      setPwError("Xác nhận mật khẩu chưa khớp");
      return;
    }
    setSavingPw(true);
    try {
      const res = await fetch("/api/account/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: curPw,
          newPassword: newPw,
          confirmPassword: confirmPw,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPwError(data.error || "Không thể đổi mật khẩu");
        return;
      }
      setPwModalOpen(false);
      setCurPw("");
      setNewPw("");
      setConfirmPw("");
      showToast("ok", "Đã đổi mật khẩu thành công!");
    } finally {
      setSavingPw(false);
    }
  };

  // Stock alerts for curated Drop SKUs (OOS and Low Stock <= 5)
  const stockAlerts = useMemo(() => {
    const oos: Array<{ sku: string; name: string; variant: string }> = [];
    const low: Array<{ sku: string; name: string; variant: string; qty: number }> = [];
    for (const p of dropProducts) {
      for (const v of p.variants) {
        if (v.availableQty <= 0) {
          oos.push({ sku: v.sku, name: p.name, variant: v.variantName });
        } else if (v.availableQty <= 5) {
          low.push({
            sku: v.sku,
            name: p.name,
            variant: v.variantName,
            qty: v.availableQty,
          });
        }
      }
    }
    return { oos, low };
  }, [dropProducts]);

  // All variants indexed for quick order summary (both Drop catalog & Seller's Private Return Stock)
  const allDropVariantsMap = useMemo(() => {
    const map = new Map<string, DropVariant & { productName: string; productCode: string }>();
    for (const p of dropProducts) {
      for (const v of p.variants) {
        map.set(v.id, { ...v, productName: p.name, productCode: p.code });
      }
    }
    for (const ps of partnerStocks) {
      if (!map.has(ps.variantId)) {
        map.set(ps.variantId, {
          id: ps.variantId,
          sku: ps.sku,
          variantName: ps.variantName,
          color: "",
          size: "",
          imageUrl: ps.imageUrl,
          packUnit: "Cái",
          wholesalePrice: ps.wholesalePrice,
          availableQty: 0,
          partnerStockQty: ps.qty,
          stockStatus: "OUT_OF_STOCK",
          productName: ps.productName,
          productCode: ps.productCode,
        });
      }
    }
    return map;
  }, [dropProducts, partnerStocks]);

  const selectedSummary = useMemo(() => {
    let totalUnits = 0;
    let subtotal = 0;
    const entries: Array<{
      key: string;
      variantId: string;
      sku: string;
      productName: string;
      variantName: string;
      quantity: number;
      unitPrice: number;
      stockSource: "MAIN_WAREHOUSE" | "PARTNER_RETURN_STOCK";
    }> = [];
    for (const [vid, qty] of Object.entries(selectedQtyMap)) {
      if (qty <= 0) continue;
      const v = allDropVariantsMap.get(vid);
      if (!v) continue;
      const effectiveUnitPrice = getEffectiveUnitPrice(
        v.wholesalePrice,
        v.tierPrices || [],
        qty
      );
      totalUnits += qty;
      subtotal += effectiveUnitPrice * qty;
      entries.push({
        key: `${vid}:MAIN`,
        variantId: vid,
        sku: v.sku,
        productName: v.productName,
        variantName: v.variantName,
        quantity: qty,
        unitPrice: effectiveUnitPrice,
        stockSource: "MAIN_WAREHOUSE",
      });
    }
    for (const [vid, qty] of Object.entries(ownStockQtyMap)) {
      if (qty <= 0) continue;
      const v = allDropVariantsMap.get(vid);
      if (!v) continue;
      totalUnits += qty;
      entries.push({
        key: `${vid}:OWN`,
        variantId: vid,
        sku: v.sku,
        productName: v.productName,
        variantName: v.variantName,
        quantity: qty,
        unitPrice: 0,
        stockSource: "PARTNER_RETURN_STOCK",
      });
    }
    const packingFee = totalUnits * Math.max(0, partner?.packingFeePerItem || 0);
    const totalAmount = subtotal + packingFee;
    return { totalUnits, subtotal, packingFee, totalAmount, entries };
  }, [selectedQtyMap, ownStockQtyMap, allDropVariantsMap, partner?.packingFeePerItem]);

  const handleSubmitQuickOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedSummary.entries.length === 0) {
      showToast("err", "Vui lòng chọn ít nhất 1 phân loại sản phẩm và số lượng");
      return;
    }
    if (!labelFile) {
      showToast("err", "Vui lòng tải lên file mã vận đơn PDF hoặc ảnh");
      return;
    }
    setSubmittingOrder(true);
    try {
      const fd = new FormData();
      fd.append("file", labelFile);
      if (clientRequestId) fd.append("clientRequestId", clientRequestId);
      fd.append(
        "itemsJson",
        JSON.stringify(
          selectedSummary.entries.map((x) => ({
            variantId: x.variantId,
            quantity: x.quantity,
            stockSource: x.stockSource,
          }))
        )
      );
      if (externalOrderCode.trim()) fd.append("externalOrderCode", externalOrderCode.trim());
      if (carrierName.trim()) fd.append("carrierName", carrierName.trim());
      if (trackingCode.trim()) fd.append("trackingCode", trackingCode.trim());
      if (orderNote.trim()) fd.append("note", orderNote.trim());

      const res = await fetch("/api/dropship/orders", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error || "Không thể tạo đơn Dropship");
        return;
      }
      setOrderModalOpen(false);
      setTab("orders");
      showToast(
        "ok",
        `Đã tạo đơn ${data.order?.orderCode} thành công! Kho đã nhận thông báo kèm file vận đơn.`
      );
      await loadPortal(true);
    } finally {
      setSubmittingOrder(false);
    }
  };

  const handleCancelOrder = async (order: PortalOrder) => {
    if (
      !window.confirm(
        `Hủy đơn ${order.orderCode}? Tồn kho và công nợ ${fmtVnd(order.totalAmount)} sẽ tự động hoàn lại ngay.`
      )
    ) {
      return;
    }
    setCancellingId(order.id);
    try {
      const res = await fetch(`/api/dropship/orders/${order.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Đối tác tự hủy trên Cổng Dropship" }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error || "Không thể hủy đơn");
        return;
      }
      showToast("ok", `Đã hủy đơn ${order.orderCode} và hoàn công nợ!`);
      await loadPortal(true);
    } finally {
      setCancellingId(null);
    }
  };

  const filteredDropProducts = useMemo(() => {
    const q = normalizeVietnamese(stockSearch.trim());
    return dropProducts.filter((p) => {
      if (stockCat && p.categoryId !== stockCat) return false;
      if (stockStateFilter === "OUT_OF_STOCK" && p.totalStock > 0) return false;
      if (stockStateFilter === "LOW_STOCK" && !(p.totalStock > 0 && p.totalStock <= 10))
        return false;
      if (stockStateFilter === "IN_STOCK" && p.totalStock <= 0) return false;
      if (q) {
        const hay = normalizeVietnamese(
          `${p.code} ${p.name} ${p.variants.map((v) => `${v.sku} ${v.variantName}`).join(" ")}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [dropProducts, stockSearch, stockCat, stockStateFilter]);

  const filteredCatalogList = useMemo(() => {
    const q = normalizeVietnamese(catSearch.trim());
    return catalogList.filter((p) => {
      if (catFilterId && p.categoryId !== catFilterId) return false;
      if (q) {
        const hay = normalizeVietnamese(`${p.code} ${p.name} ${p.categoryName}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [catalogList, catSearch, catFilterId]);

  const filteredModalProducts = useMemo(() => {
    const q = normalizeVietnamese(modalSearch.trim());
    if (!q) return dropProducts;
    return dropProducts.filter((p) => {
      const hay = normalizeVietnamese(
        `${p.code} ${p.name} ${p.variants.map((v) => `${v.sku} ${v.variantName}`).join(" ")}`
      );
      return hay.includes(q);
    });
  }, [dropProducts, modalSearch]);

  const filteredOrders = useMemo(() => {
    if (!orderStatusFilter) return orders;
    return orders.filter((o) => o.status === orderStatusFilter);
  }, [orders, orderStatusFilter]);

  if (loading && !partner) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-2 text-xs text-slate-500">
        <Loader2 className="h-6 w-6 animate-spin text-teal-700" />
        Đang tải Cổng đối tác Dropship...
      </div>
    );
  }

  const creditPct =
    partner && partner.creditLimit > 0
      ? Math.min(100, Math.round((partner.debtBalance / partner.creditLimit) * 100))
      : 0;

  return (
    <div className="space-y-4">
      {/* Dedicated Dropship Top Bar (No Cart, No Checkout!) */}
      <header className="sticky top-0 z-30 -mx-3 border-b border-slate-200 bg-slate-900 px-3 py-2.5 text-white shadow-sm sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-600 font-black text-white shadow-xs">
              DS
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-sm font-extrabold">
                  {partner?.name || "Dropship Portal"}
                </span>
                {partner?.code && (
                  <span className="rounded bg-teal-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-teal-300">
                    {partner.code}
                  </span>
                )}
              </div>
              <div className="text-[10px] text-slate-400">
                Cổng theo dõi tồn kho & lên đơn Dropship · LyePet WholeSale
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {partner && (
              <button
                type="button"
                onClick={() => setTab("debt")}
                className="hidden items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs sm:inline-flex"
              >
                <Wallet className="h-3.5 w-3.5 text-amber-400" />
                <span className="text-slate-300">Công nợ:</span>
                <strong className="tabular-nums text-amber-300">
                  {fmtVnd(partner.debtBalance)}
                </strong>
              </button>
            )}

            <button
              type="button"
              onClick={() => openQuickOrderModal()}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 text-xs font-bold text-white shadow-xs hover:bg-teal-500"
            >
              <Plus className="h-4 w-4" />
              Tạo đơn nhanh
            </button>

            <button
              type="button"
              onClick={() => loadPortal(true)}
              title="Cập nhật tồn kho trực tiếp"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
            </button>

            {/* Notification Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                title="Thông báo kho & đơn hoàn"
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
              >
                <Bell className="h-4 w-4" />
                {unreadNotifCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-extrabold text-white">
                    {unreadNotifCount > 9 ? "9+" : unreadNotifCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl sm:w-96">
                  <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs">
                    <span className="font-extrabold text-slate-900">
                      Thông báo ({unreadNotifCount} chưa đọc)
                    </span>
                    <div className="flex items-center gap-2">
                      {unreadNotifCount > 0 && (
                        <button
                          type="button"
                          onClick={handleMarkAllNotifsRead}
                          className="text-[11px] font-bold text-teal-700 hover:underline"
                        >
                          Đọc tất cả
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setNotifOpen(false)}
                        className="rounded p-0.5 text-slate-400 hover:bg-slate-200"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto text-xs">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-slate-400">
                        Chưa có thông báo nào.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className={`px-3.5 py-2.5 ${
                            n.isRead ? "bg-white" : "bg-teal-50/50"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="font-bold text-slate-900">{n.title}</div>
                            {!n.isRead && (
                              <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-teal-600" />
                            )}
                          </div>
                          {n.message && (
                            <div className="mt-0.5 text-[11px] text-slate-600">
                              {n.message}
                            </div>
                          )}
                          <div className="mt-1 text-[10px] text-slate-400">
                            {fmtTime(n.createdAt)}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setPwError("");
                setPwModalOpen(true);
              }}
              title="Đổi mật khẩu tài khoản"
              className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-2.5 text-xs font-semibold text-slate-300 hover:bg-slate-700 hover:text-white"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Đổi MK</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              title="Đăng xuất"
              className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-2.5 text-xs font-semibold text-slate-300 hover:bg-rose-600 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Thoát</span>
            </button>
          </div>
        </div>
      </header>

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

      {/* Modern Seller Analytics KPI Strip */}
      {analytics && partner && (
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
              <span>Đơn Drop (30 ngày)</span>
              <BarChart3 className="h-4 w-4 text-teal-600" />
            </div>
            <div className="mt-1 text-lg font-extrabold text-slate-900">
              {analytics.orders30d} đơn{" "}
              <span className="text-xs font-semibold text-slate-400">
                ({analytics.totalUnits30d} SP)
              </span>
            </div>
            <div className="mt-0.5 text-[10px] text-slate-500">
              Tiền hàng: <strong>{fmtVnd(analytics.productSpend30d)}</strong>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
              <span>Phí đóng gói (30 ngày)</span>
              <Package className="h-4 w-4 text-blue-600" />
            </div>
            <div className="mt-1 text-lg font-extrabold tabular-nums text-slate-900">
              {fmtVnd(analytics.packingFees30d)}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-500">
              Đơn giá: <strong>{fmtVnd(partner.packingFeePerItem)}/SP</strong>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setTab("private_stock")}
            className="rounded-2xl border border-violet-200 bg-violet-50/50 p-3.5 text-left shadow-2xs transition-colors hover:bg-violet-50"
          >
            <div className="flex items-center justify-between text-[11px] font-semibold text-violet-800">
              <span>Kho riêng (Hàng hoàn)</span>
              <ArchiveRestore className="h-4 w-4 text-violet-600" />
            </div>
            <div className="mt-1 text-lg font-extrabold tabular-nums text-violet-900">
              {analytics.partnerStockTotalUnits} SP
            </div>
            <div className="mt-0.5 text-[10px] text-violet-700">
              Xuất lại 0đ tiền hàng (≈ {fmtVnd(analytics.partnerStockValue)})
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setOrderStatusFilter("RETURNED");
              setTab("orders");
            }}
            className="rounded-2xl border border-orange-200 bg-orange-50/50 p-3.5 text-left shadow-2xs transition-colors hover:bg-orange-50"
          >
            <div className="flex items-center justify-between text-[11px] font-semibold text-orange-800">
              <span>Tỷ lệ hoàn (30 ngày)</span>
              <AlertTriangle className="h-4 w-4 text-orange-600" />
            </div>
            <div className="mt-1 text-lg font-extrabold tabular-nums text-orange-900">
              {analytics.returnRate30d}%{" "}
              <span className="text-xs font-semibold text-orange-700">
                ({analytics.returnedOrders30d} đơn)
              </span>
            </div>
            <div className="mt-0.5 text-[10px] text-orange-800">
              Lỗi kho: <strong>{analytics.warehouseFaultCount}</strong> · Khách/ĐVVC:{" "}
              <strong>{analytics.sellerFaultCount}</strong>
            </div>
          </button>
        </div>
      )}

      {/* Desktop Tabs */}
      <div className="hidden gap-1.5 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 text-xs sm:flex">
        {[
          { id: "stock", label: `Kho Drop (${dropProducts.length})`, icon: Layers },
          {
            id: "private_stock",
            label: `Lưu kho riêng (${partnerStocks.reduce((s, x) => s + x.qty, 0)} SP)`,
            icon: ArchiveRestore,
          },
          { id: "orders", label: `Đơn hàng (${orders.length})`, icon: ClipboardList },
          {
            id: "debt",
            label: `Công nợ (${partner ? fmtVnd(partner.debtBalance) : "0 đ"})`,
            icon: Wallet,
          },
          { id: "catalog", label: "Kho tổng — Thêm SP Drop", icon: PlusCircle },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 font-bold transition-colors ${
                active
                  ? t.id === "private_stock"
                    ? "bg-violet-700 text-white shadow-2xs"
                    : "bg-teal-700 text-white shadow-2xs"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: CURATED DROP CATALOG & LIVE STOCK MONITOR */}
      {tab === "stock" && (
        <div className="space-y-3">
          {/* Low Stock / Out-of-Stock Alert Banner for Partner's Drop SKUs */}
          {(stockAlerts.oos.length > 0 || stockAlerts.low.length > 0) && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/75 px-3.5 py-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-rose-900">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
                  <span>
                    Cảnh báo kho Drop:{" "}
                    {stockAlerts.oos.length > 0 && (
                      <span className="text-rose-700">
                        {stockAlerts.oos.length} SKU đã hết hàng
                      </span>
                    )}
                    {stockAlerts.oos.length > 0 && stockAlerts.low.length > 0 && " · "}
                    {stockAlerts.low.length > 0 && (
                      <span className="text-amber-800">
                        {stockAlerts.low.length} SKU sắp hết (≤ 5)
                      </span>
                    )}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAlertDetails((s) => !s)}
                  className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-rose-700 shadow-2xs hover:bg-rose-100"
                >
                  {showAlertDetails ? "Thu gọn" : "Xem chi tiết"}
                  {showAlertDetails ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
              {showAlertDetails && (
                <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-rose-200/70 pt-2.5">
                  {stockAlerts.oos.map((item) => (
                    <span
                      key={item.sku}
                      className="rounded-lg border border-rose-300 bg-white px-2 py-1 text-[11px] font-semibold text-rose-700"
                    >
                      <strong className="font-mono">{item.sku}</strong> · {item.variant} (Hết: 0)
                    </span>
                  ))}
                  {stockAlerts.low.map((item) => (
                    <span
                      key={item.sku}
                      className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-900"
                    >
                      <strong className="font-mono">{item.sku}</strong> · {item.variant} (Còn: {item.qty})
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Compact shortcut banner to dedicated Lưu kho riêng tab */}
          {partnerStocks.length > 0 && (
            <button
              type="button"
              onClick={() => setTab("private_stock")}
              className="flex w-full items-center justify-between gap-2 rounded-xl border border-violet-200 bg-violet-50/60 px-3.5 py-2.5 text-left text-xs transition-colors hover:bg-violet-50"
            >
              <div className="flex items-center gap-2 font-bold text-violet-950">
                <ArchiveRestore className="h-4 w-4 shrink-0 text-violet-700" />
                <span>
                  Bạn đang có{" "}
                  <strong className="text-violet-700">
                    {partnerStocks.reduce((s, x) => s + x.qty, 0)} SP
                  </strong>{" "}
                  hàng hoàn nguyên vẹn tại <strong>Lưu kho riêng</strong> (xuất lại 0đ tiền hàng)
                </span>
              </div>
              <span className="shrink-0 rounded-lg bg-violet-700 px-2.5 py-1 text-[10px] font-bold text-white">
                Mở kho riêng →
              </span>
            </button>
          )}

          {/* Compact Live Filter Bar */}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5 text-xs">
            <div className="relative min-w-[170px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={stockSearch}
                onChange={(e) => setStockSearch(e.target.value)}
                placeholder="Tìm mã SKU, tên SP trong danh mục Drop..."
                className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs focus:border-teal-600 focus:bg-white focus:outline-none"
              />
            </div>

            <select
              value={stockCat}
              onChange={(e) => setStockCat(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 font-semibold text-slate-700"
            >
              <option value="">Tất cả danh mục</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <div className="flex flex-wrap gap-1">
              {[
                { v: "", label: "Tất cả" },
                { v: "IN_STOCK", label: "Còn hàng" },
                { v: "LOW_STOCK", label: "Sắp hết" },
                { v: "OUT_OF_STOCK", label: "Hết hàng" },
              ].map((s) => (
                <button
                  key={s.v}
                  type="button"
                  onClick={() => setStockStateFilter(s.v as typeof stockStateFilter)}
                  className={`h-8 rounded-lg px-2.5 text-[11px] font-bold ${
                    stockStateFilter === s.v
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            {fetchedAt && (
              <span className="ml-auto text-[10px] text-slate-400">
                Cập nhật: {fmtTime(fetchedAt)}
              </span>
            )}
          </div>

          {dropProducts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <Package className="mx-auto h-9 w-9 text-slate-300" />
              <h3 className="mt-2 text-sm font-bold text-slate-900">
                Danh mục Drop của bạn chưa có sản phẩm nào
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Hãy vào mục <strong>Kho tổng</strong> để chọn các sản phẩm bạn muốn bán Dropship. Sau khi thêm, bạn có thể theo dõi tồn kho trực tiếp và lên đơn nhanh kèm file PDF vận đơn tại đây.
              </p>
              <button
                type="button"
                onClick={() => setTab("catalog")}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800"
              >
                <PlusCircle className="h-4 w-4" />
                Chọn sản phẩm từ Kho tổng
              </button>
            </div>
          ) : filteredDropProducts.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              Không có sản phẩm nào khớp bộ lọc.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredDropProducts.map((p) => (
                <div
                  key={p.id}
                  className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs sm:p-4"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      {p.imageUrl ? (
                        <img
                          src={p.imageUrl}
                          alt={p.name}
                          loading="lazy"
                          decoding="async"
                          className="h-20 w-20 shrink-0 rounded-xl border border-slate-200 object-cover sm:h-24 sm:w-24"
                        />
                      ) : (
                        <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[10px] text-slate-400">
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
                          <h3 className="text-sm font-bold text-slate-900">
                            {p.name}
                          </h3>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-600">
                            {p.categoryName}
                          </span>
                          <span className="rounded bg-teal-50 px-2 py-0.5 font-bold text-teal-800 tabular-nums">
                            Giá sỉ từ {fmtVnd(p.minPrice)}
                          </span>
                          <span
                            className={`rounded px-2 py-0.5 font-bold tabular-nums ${
                              p.totalStock <= 0
                                ? "bg-rose-100 text-rose-700"
                                : p.totalStock <= 10
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-emerald-100 text-emerald-800"
                            }`}
                          >
                            {p.totalStock <= 0
                              ? "Hết hàng (0)"
                              : `Tổng tồn: ${p.totalStock.toLocaleString("vi-VN")}`}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={p.totalStock <= 0}
                        onClick={() => openQuickOrderModal(p)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-teal-700 px-3 text-[11px] font-bold text-white hover:bg-teal-800 disabled:opacity-45"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Tạo đơn SP này
                      </button>
                      <button
                        type="button"
                        disabled={togglingProdId === p.id}
                        onClick={() => handleToggleDropProduct(p.id, true)}
                        title="Gỡ khỏi danh mục Drop"
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-[11px] font-bold text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Live Variant Stock Grid */}
                  <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 sm:grid-cols-3 lg:grid-cols-4">
                    {p.variants.map((v) => (
                      <div
                        key={v.id}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-xs ${
                          v.availableQty <= 0
                            ? "border-rose-200/70 bg-rose-50/40"
                            : v.availableQty <= 10
                              ? "border-amber-200/80 bg-amber-50/30"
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
                          {(v.partnerStockQty || 0) > 0 && (
                            <div className="mt-0.5 text-[10px] font-bold text-violet-700">
                              Kho riêng: {v.partnerStockQty} (0đ)
                            </div>
                          )}
                        </div>
                        <span
                          className={`shrink-0 rounded-lg px-2 py-1 text-[11px] font-extrabold tabular-nums ${
                            v.availableQty <= 0
                              ? "bg-rose-600 text-white"
                              : v.availableQty <= 10
                                ? "bg-amber-500 text-white"
                                : "bg-emerald-600 text-white"
                          }`}
                        >
                          {v.availableQty}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ORDERS LIST */}
      {tab === "orders" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-2.5 text-xs">
            <div className="flex flex-wrap gap-1">
              {[
                { v: "", label: `Tất cả (${orders.length})` },
                { v: "PENDING", label: "Chờ xử lý" },
                { v: "CONFIRMED", label: "Đã xác nhận" },
                { v: "PACKING", label: "Đang đóng gói" },
                { v: "SHIPPED", label: "Đang giao" },
                { v: "COMPLETED", label: "Hoàn tất" },
                { v: "RETURNED", label: "Hoàn trả" },
                { v: "CANCELLED", label: "Đã hủy" },
              ].map((st) => (
                <button
                  key={st.v}
                  type="button"
                  onClick={() => setOrderStatusFilter(st.v)}
                  className={`h-8 rounded-lg px-2.5 text-[11px] font-bold ${
                    orderStatusFilter === st.v
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => openQuickOrderModal()}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-teal-700 px-3 text-[11px] font-bold text-white hover:bg-teal-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Tạo đơn mới
            </button>
          </div>

          {filteredOrders.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              Chưa có đơn hàng nào.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredOrders.map((o) => {
                const stMeta = ORDER_STATUS_VI[o.status] || {
                  label: o.status,
                  cls: "bg-slate-100 text-slate-700",
                };
                return (
                  <div
                    key={o.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 text-xs shadow-2xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-extrabold text-teal-800">
                            {o.orderCode}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${stMeta.cls}`}
                          >
                            {stMeta.label}
                          </span>
                          {o.externalOrderCode && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                              Mã sàn: {o.externalOrderCode}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 text-[11px] text-slate-500">
                          Tạo lúc {fmtTime(o.createdAt)}
                          {o.trackingCode ? ` · Vận đơn: ${o.trackingCode}` : ""}
                          {o.carrierName ? ` (${o.carrierName})` : ""}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="mr-1 text-sm font-extrabold tabular-nums text-slate-900">
                          {fmtVnd(o.totalAmount)}
                        </span>
                        {o.hasShippingLabel && (
                          <a
                            href={`/api/dropship/orders/${o.id}/shipping-label`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2.5 text-[11px] font-bold text-violet-800 hover:bg-violet-100"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            File vận đơn
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                        {o.status === "PENDING" && (
                          <button
                            type="button"
                            disabled={cancellingId === o.id}
                            onClick={() => handleCancelOrder(o)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-bold text-rose-700 hover:bg-rose-600 hover:text-white disabled:opacity-50"
                          >
                            {cancellingId === o.id ? "Đang hủy..." : "Hủy đơn"}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="mt-2.5 space-y-1.5">
                      {o.items.map((it) => (
                        <div
                          key={it.id}
                          className="flex items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="min-w-0 truncate text-slate-700">
                            <span className="font-mono font-bold text-teal-800">
                              {it.sku}
                            </span>{" "}
                            · <strong>{it.productName}</strong> ({it.variantName})
                            {it.stockSource === "PARTNER_RETURN_STOCK" && (
                              <span className="ml-1.5 rounded bg-violet-100 px-1.5 py-0.5 text-[9px] font-bold text-violet-800">
                                Kho riêng (0đ)
                              </span>
                            )}
                          </div>
                          <div className="shrink-0 font-bold tabular-nums text-slate-900">
                            ×{it.quantity} = {fmtVnd(it.lineTotal)}
                          </div>
                        </div>
                      ))}
                      {o.packingFee > 0 && (
                        <div className="flex items-center justify-between border-t border-dashed border-slate-100 pt-1 text-[11px] text-slate-500">
                          <span>Phí đóng gói & in đơn:</span>
                          <strong className="tabular-nums text-slate-800">
                            +{fmtVnd(o.packingFee)}
                          </strong>
                        </div>
                      )}
                      {o.note && (
                        <div className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600">
                          Ghi chú: {o.note}
                        </div>
                      )}

                      {/* Return Inspection Result + Unboxing Video Evidence + Dispute */}
                      {(o.status === "RETURNED" || o.returnStatus !== "NONE") && (
                        <div className="mt-2 space-y-2 rounded-xl border border-orange-200 bg-orange-50/70 p-3 text-[11px]">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded bg-orange-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                {o.returnStatus === "RETURN_INSPECTED"
                                  ? "Đã kiểm hàng hoàn"
                                  : "Đơn hoàn — Chờ kho kiểm"}
                              </span>
                              {o.returnFaultParty === "WAREHOUSE_FAULT" && (
                                <span className="rounded bg-emerald-100 px-2 py-0.5 font-bold text-emerald-800">
                                  Lỗi do Kho · Đã hoàn 100% tiền hàng & phí đóng gói
                                </span>
                              )}
                              {o.returnFaultParty === "SELLER_OR_CARRIER" && (
                                <span className="rounded bg-amber-100 px-2 py-0.5 font-bold text-amber-900">
                                  Không phải lỗi kho · Hàng tốt đã nhập Kho riêng, giữ phí đóng gói
                                </span>
                              )}
                              {o.returnDisputeStatus === "DISPUTED" && (
                                <span className="rounded bg-rose-100 px-2 py-0.5 font-bold text-rose-700">
                                  Đang chờ Admin phản hồi khiếu nại
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              {o.hasReturnVideo && (
                                <button
                                  type="button"
                                  onClick={() => setVideoOrder(o)}
                                  className="inline-flex h-7 items-center gap-1 rounded-lg bg-slate-900 px-2.5 text-[10px] font-bold text-white hover:bg-teal-700"
                                >
                                  <PlayCircle className="h-3.5 w-3.5" />
                                  Xem / Tải Video mở hàng
                                </button>
                              )}
                              {o.returnStatus === "RETURN_INSPECTED" &&
                                o.returnFaultParty === "SELLER_OR_CARRIER" &&
                                o.returnDisputeStatus !== "DISPUTED" && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDisputeOrder(o);
                                      setDisputeNote("");
                                    }}
                                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-rose-300 bg-white px-2.5 text-[10px] font-bold text-rose-700 hover:bg-rose-50"
                                  >
                                    Khiếu nại / Phản hồi
                                  </button>
                                )}
                            </div>
                          </div>
                          {o.returnNote && (
                            <div className="text-slate-700">
                              Biên bản kiểm hoàn: <strong>{o.returnNote}</strong>
                            </div>
                          )}
                          {o.returnDisputeNote && (
                            <div className="text-rose-700">
                              Phản hồi của bạn: <strong>{o.returnDisputeNote}</strong>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: DEBT & RECONCILIATION */}
      {tab === "debt" && partner && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            <div className="rounded-2xl border border-rose-200 bg-rose-50/60 p-4">
              <div className="text-[11px] font-semibold text-rose-700">
                Công nợ hiện tại
              </div>
              <div className="mt-1 text-xl font-extrabold tabular-nums text-rose-700">
                {fmtVnd(partner.debtBalance)}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-[11px] font-semibold text-slate-500">
                Hạn mức công nợ
              </div>
              <div className="mt-1 text-xl font-extrabold tabular-nums text-slate-900">
                {partner.creditLimit > 0 ? fmtVnd(partner.creditLimit) : "Không giới hạn"}
              </div>
              {partner.creditLimit > 0 && (
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`h-full rounded-full ${
                      creditPct >= 90 ? "bg-rose-600" : "bg-teal-600"
                    }`}
                    style={{ width: `${creditPct}%` }}
                  />
                </div>
              )}
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-[11px] font-semibold text-slate-500">
                Tổng phát sinh đơn
              </div>
              <div className="mt-1 text-xl font-extrabold tabular-nums text-slate-900">
                {fmtVnd(partner.totalOrderedAmount)}
              </div>
            </div>
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
              <div className="text-[11px] font-semibold text-emerald-700">
                Đã thanh toán
              </div>
              <div className="mt-1 text-xl font-extrabold tabular-nums text-emerald-700">
                {fmtVnd(partner.totalPaidAmount)}
              </div>
            </div>
          </div>

          {partner.adminZaloPhone && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50/70 p-4 text-xs">
              <div>
                <div className="font-bold text-blue-950">
                  Đối soát & Thanh toán công nợ qua Zalo ({partner.adminZaloName})
                </div>
                <p className="mt-0.5 text-[11px] text-blue-800">
                  {partner.billingNote ||
                    "Liên hệ trực tiếp Admin phụ trách qua Zalo để xác nhận đối soát và thanh toán công nợ."}
                </p>
              </div>
              <a
                href={`https://zalo.me/${partner.adminZaloPhone.replace(/[^0-9]/g, "")}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-blue-600 px-4 text-xs font-bold text-white hover:bg-blue-700"
              >
                <MessageCircle className="h-4 w-4" />
                Nhắn Zalo Admin ({partner.adminZaloPhone})
              </a>
            </div>
          )}

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-700">
              Lịch sử sổ cái công nợ ({debtLedger.length})
            </div>
            <div className="divide-y divide-slate-100">
              {debtLedger.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  Chưa có phát sinh công nợ nào.
                </div>
              ) : (
                debtLedger.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-xs"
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
                          {entry.type === "ORDER_CHARGE"
                            ? "Tiền hàng"
                            : entry.type === "PACKING_FEE"
                              ? "Phí đóng gói"
                              : entry.type === "ORDER_CANCEL_REFUND"
                                ? "Hoàn công nợ"
                                : entry.type === "PAYMENT_RECEIVED"
                                  ? "Đã thanh toán"
                                  : "Điều chỉnh"}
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
                          entry.amount < 0 ? "text-emerald-700" : "text-rose-700"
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
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: WAREHOUSE CATALOG — ADD TO DROP LIST */}
      {tab === "catalog" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5 text-xs">
            <div className="relative min-w-[170px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={catSearch}
                onChange={(e) => setCatSearch(e.target.value)}
                placeholder="Tìm sản phẩm trong kho tổng để thêm vào danh mục Drop..."
                className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs focus:border-teal-600 focus:bg-white focus:outline-none"
              />
            </div>
            <select
              value={catFilterId}
              onChange={(e) => setCatFilterId(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 font-semibold text-slate-700"
            >
              <option value="">Tất cả danh mục</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {loadingCatalog ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
              <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-teal-700" />
              Đang tải kho tổng sản phẩm...
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {filteredCatalogList.map((p) => (
                <div
                  key={p.id}
                  className={`flex flex-col overflow-hidden rounded-2xl border bg-white shadow-2xs transition-all ${
                    p.inDropCatalog
                      ? "border-teal-500 ring-1 ring-teal-500/20"
                      : "border-slate-200"
                  }`}
                >
                  <div className="relative aspect-square w-full bg-slate-50">
                    {p.imageUrl ? (
                      <img
                        src={p.imageUrl}
                        alt={p.name}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-xs text-slate-400">
                        No img
                      </div>
                    )}
                    {p.code && (
                      <span className="absolute left-2 top-2 rounded bg-slate-900/85 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                        {p.code}
                      </span>
                    )}
                    <span
                      className={`absolute bottom-2 right-2 rounded px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                        p.totalStock <= 0
                          ? "bg-rose-600 text-white"
                          : "bg-emerald-600 text-white"
                      }`}
                    >
                      Tồn: {p.totalStock}
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-2.5 text-xs">
                    <div>
                      <div className="line-clamp-2 font-bold leading-snug text-slate-900">
                        {p.name}
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[11px]">
                        <span className="font-extrabold text-teal-700 tabular-nums">
                          {fmtVnd(p.minPrice)}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {p.variantCount} loại
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={togglingProdId === p.id}
                      onClick={() =>
                        handleToggleDropProduct(p.id, p.inDropCatalog)
                      }
                      className={`mt-2.5 inline-flex h-8 w-full items-center justify-center gap-1 rounded-xl text-[11px] font-bold transition-colors ${
                        p.inDropCatalog
                          ? "border border-teal-200 bg-teal-50 text-teal-800 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200"
                          : "bg-slate-900 text-white hover:bg-teal-700"
                      }`}
                    >
                      {p.inDropCatalog ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Đang Drop
                        </>
                      ) : (
                        <>
                          <Plus className="h-3.5 w-3.5" />
                          Thêm vào Drop
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 1B: DEDICATED PRIVATE RETURN STORAGE (LƯU KHO RIÊNG) */}
      {tab === "private_stock" && (() => {
        const q = privateStockSearch.trim().toLowerCase();
        const filteredPrivateStocks = partnerStocks.filter(
          (ps) =>
            !q ||
            ps.sku.toLowerCase().includes(q) ||
            ps.productName.toLowerCase().includes(q) ||
            ps.productCode.toLowerCase().includes(q) ||
            ps.variantName.toLowerCase().includes(q)
        );
        const totalUnits = partnerStocks.reduce((s, x) => s + x.qty, 0);
        const totalValue = partnerStocks.reduce(
          (s, x) => s + x.qty * x.wholesalePrice,
          0
        );
        const returnedOrders = orders.filter(
          (o) => o.status === "RETURNED" || (o.returnStatus && o.returnStatus !== "NONE")
        );

        return (
          <div className="space-y-4">
            {/* Hero Summary Card */}
            <div className="rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50 via-white to-teal-50/40 p-4 shadow-2xs sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-bold text-violet-800">
                    <ArchiveRestore className="h-3.5 w-3.5" />
                    Lưu kho riêng của {partner?.name}
                  </div>
                  <h2 className="text-base font-extrabold text-slate-900 sm:text-lg">
                    Hàng hoàn ký gửi nguyên vẹn tại kho
                  </h2>
                  <p className="max-w-2xl text-xs leading-relaxed text-slate-600">
                    Sản phẩm từ các đơn hoàn (không phải lỗi kho) sau khi kho quay video kiểm tra nguyên vẹn sẽ được lưu riêng cho shop tại đây. Khi lên đơn mới chọn xuất từ <strong>Kho riêng</strong>, tiền hàng được tính <strong>0đ</strong> (chỉ áp dụng phí đóng gói{" "}
                    <strong>{fmtVnd(partner?.packingFeePerItem || 0)}/SP</strong>).
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2.5">
                  <div className="rounded-xl border border-violet-200 bg-white px-3.5 py-2.5 text-right shadow-2xs">
                    <div className="text-[10px] font-semibold uppercase text-slate-500">
                      Đang lưu kho
                    </div>
                    <div className="text-xl font-extrabold tabular-nums text-violet-800">
                      {totalUnits} SP
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {partnerStocks.length} SKU · ≈ {fmtVnd(totalValue)}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Search & Quick Action */}
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5 text-xs">
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={privateStockSearch}
                  onChange={(e) => setPrivateStockSearch(e.target.value)}
                  placeholder="Tìm mã SKU, tên sản phẩm, phân loại trong kho riêng..."
                  className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs focus:border-violet-600 focus:bg-white focus:outline-none"
                />
              </div>
              <button
                type="button"
                disabled={totalUnits <= 0}
                onClick={openWithdrawModal}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-violet-300 bg-violet-50 px-3 text-xs font-bold text-violet-800 hover:bg-violet-100 disabled:opacity-45"
              >
                <Send className="h-3.5 w-3.5" />
                Rút hàng về shop
              </button>
              <button
                type="button"
                disabled={totalUnits <= 0}
                onClick={() => openQuickOrderModal()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-violet-700 px-3.5 text-xs font-bold text-white hover:bg-violet-800 disabled:opacity-45"
              >
                <Plus className="h-3.5 w-3.5" />
                Lên đơn xuất kho riêng
              </button>
            </div>

            {/* Private Stock Grid */}
            {partnerStocks.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-violet-300 bg-white p-10 text-center">
                <ArchiveRestore className="mx-auto h-10 w-10 text-violet-300" />
                <h3 className="mt-2.5 text-sm font-bold text-slate-900">
                  Hiện chưa có sản phẩm nào trong Kho riêng
                </h3>
                <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
                  Khi có đơn hàng hoàn về được kho xác nhận nguyên vẹn (không phải lỗi kho), số lượng sẽ tự động hiển thị tại đây để bạn tái xuất 0đ tiền hàng cho đơn tiếp theo.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setOrderStatusFilter("RETURNED");
                    setTab("orders");
                  }}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  <ClipboardList className="h-3.5 w-3.5" />
                  Xem danh sách đơn hoàn trả
                </button>
              </div>
            ) : filteredPrivateStocks.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
                Không tìm thấy sản phẩm nào khớp từ khóa &ldquo;{privateStockSearch}&rdquo;.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {filteredPrivateStocks.map((ps) => (
                  <div
                    key={ps.id}
                    className="flex flex-col justify-between rounded-2xl border border-violet-200 bg-white p-3.5 shadow-2xs transition-shadow hover:shadow-sm"
                  >
                    <div className="flex items-start gap-3">
                      {ps.imageUrl ? (
                        <img
                          src={ps.imageUrl}
                          alt={ps.productName}
                          loading="lazy"
                          decoding="async"
                          className="h-20 w-20 shrink-0 rounded-xl border border-slate-200 object-cover"
                        />
                      ) : (
                        <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[10px] text-slate-400">
                          No img
                        </div>
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-1.5">
                          {ps.productCode && (
                            <span className="rounded bg-violet-700 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                              {ps.productCode}
                            </span>
                          )}
                          <span className="truncate font-mono text-[10px] font-bold text-slate-500">
                            {ps.sku}
                          </span>
                        </div>
                        <h3 className="line-clamp-2 text-xs font-extrabold leading-snug text-slate-900">
                          {ps.productName}
                        </h3>
                        <div className="text-[11px] font-semibold text-slate-600">
                          Phân loại: <strong className="text-slate-900">{ps.variantName}</strong>
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                      <div>
                        <div className="flex items-baseline gap-1.5">
                          <span className="rounded-lg bg-violet-700 px-2.5 py-0.5 text-sm font-extrabold tabular-nums text-white">
                            Tồn: {ps.qty}
                          </span>
                          <span className="text-[11px] font-bold text-emerald-700">
                            Xuất: 0đ
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-400">
                          <span>Giá trị sỉ: {fmtVnd(ps.wholesalePrice)}/SP</span>
                          {(ps.daysInStock ?? 0) >= 30 ? (
                            <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 font-bold text-amber-800">
                              <Clock className="h-2.5 w-2.5" />
                              Lưu kho {ps.daysInStock} ngày (nên rút/xả)
                            </span>
                          ) : (
                            <span>· Lưu {ps.daysInStock ?? 0} ngày</span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => openQuickOrderModal(undefined, ps.variantId)}
                        className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl bg-slate-900 px-3 text-[11px] font-bold text-white hover:bg-violet-700"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Lên đơn
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Recent Return Inspections & Unboxing Videos linked to Private Storage */}
            {returnedOrders.length > 0 && (
              <div className="space-y-2.5 pt-2">
                <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-600">
                  <Film className="h-3.5 w-3.5 text-violet-700" />
                  Đơn hoàn gần đây & Video mở hàng đối chiếu ({returnedOrders.length})
                </h3>
                <div className="space-y-2">
                  {returnedOrders.slice(0, 8).map((o) => (
                    <div
                      key={o.id}
                      className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-extrabold text-teal-800">
                            {o.orderCode}
                          </span>
                          {o.returnFaultParty === "WAREHOUSE_FAULT" ? (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                              Lỗi kho (Đã hoàn 100%)
                            </span>
                          ) : o.returnFaultParty === "SELLER_OR_CARRIER" ? (
                            <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-800">
                              Đã nhập Kho riêng
                            </span>
                          ) : (
                            <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-bold text-orange-800">
                              Đang kiểm hoàn
                            </span>
                          )}
                          <span className="text-[10px] text-slate-400">
                            {fmtTime(o.createdAt)}
                          </span>
                        </div>
                        {o.returnNote && (
                          <div className="mt-0.5 truncate text-[11px] text-slate-600">
                            {o.returnNote}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {o.hasReturnVideo && (
                          <button
                            type="button"
                            onClick={() => setVideoOrder(o)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-violet-700 px-2.5 text-[11px] font-bold text-white hover:bg-violet-800"
                          >
                            <Film className="h-3.5 w-3.5" />
                            Xem Video
                            {o.videoDaysLeft !== null && o.videoDaysLeft !== undefined && (
                              <span className="rounded bg-white/20 px-1 text-[9px]">
                                {o.videoDaysLeft}d
                              </span>
                            )}
                          </button>
                        )}
                        {o.returnStatus === "RETURN_INSPECTED" &&
                          o.returnDisputeStatus !== "DISPUTED" && (
                            <button
                              type="button"
                              onClick={() => {
                                setDisputeOrder(o);
                                setDisputeNote("");
                              }}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                            >
                              Khiếu nại
                            </button>
                          )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Withdrawal Requests Tracker */}
            {withdrawals.length > 0 && (
              <div className="space-y-2.5 pt-2">
                <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-600">
                  <Send className="h-3.5 w-3.5 text-teal-700" />
                  Phiếu yêu cầu rút hàng về shop ({withdrawals.length})
                </h3>
                <div className="space-y-2">
                  {withdrawals.map((w) => {
                    const stMap: Record<string, { label: string; cls: string }> = {
                      REQUESTED: { label: "Chờ Admin duyệt", cls: "bg-amber-100 text-amber-800" },
                      APPROVED: { label: "Đã duyệt — Đang gom", cls: "bg-blue-100 text-blue-800" },
                      SHIPPED: { label: "Đã gửi về shop", cls: "bg-emerald-100 text-emerald-800" },
                      REJECTED: { label: "Từ chối (Đã hoàn tồn)", cls: "bg-rose-100 text-rose-700" },
                    };
                    const st = stMap[w.status] || { label: w.status, cls: "bg-slate-100 text-slate-700" };
                    return (
                      <div
                        key={w.id}
                        className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${st.cls}`}>
                              {st.label}
                            </span>
                            <strong className="text-slate-900">{w.totalUnits} SP</strong>
                            <span className="text-[10px] text-slate-400">{fmtTime(w.createdAt)}</span>
                          </div>
                          {w.trackingCode && (
                            <span className="font-mono text-[11px] font-bold text-teal-800">
                              MVĐ: {w.trackingCode}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 text-[11px] text-slate-600">
                          Địa chỉ: {w.shippingAddress}
                          {w.adminNote && <> · <strong>Kho phản hồi:</strong> {w.adminNote}</>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Private Stock Movement Ledger (Sổ Xuất/Nhập Kho riêng) */}
            <div className="space-y-2.5 pt-2">
              <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-600">
                <History className="h-3.5 w-3.5 text-violet-700" />
                Sổ lịch sử Xuất / Nhập Kho riêng ({stockLogs.length})
              </h3>
              {stockLogs.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-400">
                  Chưa có giao dịch xuất/nhập kho riêng nào.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white text-xs">
                  {stockLogs.map((lg) => {
                    const typeVi: Record<string, string> = {
                      RETURN_IN: "Nhập từ đơn hoàn",
                      ORDER_OUT: "Xuất lên đơn (0đ)",
                      ORDER_CANCEL_RESTORE: "Hoàn do hủy đơn",
                      DISPUTE_REVERSAL: "Thu hồi (Lỗi kho)",
                      WITHDRAW_OUT: "Rút hàng về shop",
                      WITHDRAW_REJECT_RESTORE: "Hoàn từ chối rút",
                    };
                    return (
                      <div
                        key={lg.id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                lg.qtyChange > 0
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-violet-100 text-violet-800"
                              }`}
                            >
                              {typeVi[lg.type] || lg.type}
                            </span>
                            <span className="font-mono text-[10px] font-bold text-slate-700">
                              {lg.sku}
                            </span>
                            {lg.orderCode && (
                              <span className="font-mono text-[10px] text-teal-700">
                                #{lg.orderCode}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 truncate font-semibold text-slate-800">
                            {lg.productName} {lg.variantName ? `— ${lg.variantName}` : ""}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {fmtTime(lg.createdAt)} {lg.note ? `· ${lg.note}` : ""}
                          </div>
                        </div>
                        <div className="shrink-0 text-right tabular-nums">
                          <div
                            className={`text-sm font-extrabold ${
                              lg.qtyChange > 0 ? "text-emerald-700" : "text-violet-700"
                            }`}
                          >
                            {lg.qtyChange > 0 ? `+${lg.qtyChange}` : lg.qtyChange}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Còn: {lg.qtyAfter}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* MOBILE BOTTOM NAV (Dedicated Dropship — No Cart!) */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm sm:hidden">
        {[
          { id: "stock", label: "Kho Drop", icon: Layers, badge: 0 },
          {
            id: "private_stock",
            label: "Kho riêng",
            icon: ArchiveRestore,
            badge: partnerStocks.reduce((s, x) => s + x.qty, 0),
          },
          { id: "orders", label: "Đơn hàng", icon: ClipboardList, badge: 0 },
          { id: "debt", label: "Công nợ", icon: Wallet, badge: 0 },
          { id: "catalog", label: "Thêm SP", icon: PlusCircle, badge: 0 },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`relative flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-bold ${
                active
                  ? item.id === "private_stock"
                    ? "text-violet-700"
                    : "text-teal-700"
                  : "text-slate-500"
              }`}
            >
              <span className="relative">
                <Icon className="h-4 w-4" />
                {item.badge > 0 && (
                  <span className="absolute -right-2.5 -top-1.5 rounded-full bg-violet-700 px-1 py-0.2 text-[9px] font-extrabold leading-none text-white">
                    {item.badge > 99 ? "99+" : item.badge}
                  </span>
                )}
              </span>
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* QUICK ORDER MODAL: SELECT FROM DROP LIST + UPLOAD SHIPPING LABEL PDF */}
      {orderModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/65 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submittingOrder) {
              setOrderModalOpen(false);
            }
          }}
        >
          <form
            onSubmit={handleSubmitQuickOrder}
            className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-3.5 sm:px-5">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Tạo đơn Dropship nhanh
                </h3>
                <p className="text-[11px] text-slate-500">
                  Chọn mã & số lượng trong danh mục Drop → Tải file mã vận đơn PDF → Bấm tạo đơn
                </p>
              </div>
              <button
                type="button"
                disabled={submittingOrder}
                onClick={() => setOrderModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs sm:p-5">
              {/* STEP 1: Pick SKUs & Quantities from Drop Catalog */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900">
                    1. Chọn mã & số lượng trong danh mục Drop ({dropProducts.length} SP)
                  </span>
                  {selectedSummary.totalUnits > 0 && (
                    <span className="rounded-full bg-teal-100 px-2 py-0.5 text-[11px] font-bold text-teal-800">
                      Đã chọn {selectedSummary.totalUnits} SP ·{" "}
                      {fmtVnd(selectedSummary.totalAmount)}
                    </span>
                  )}
                </div>

                {dropProducts.length === 0 ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900">
                    Bạn chưa thêm sản phẩm nào vào danh mục Drop. Vui lòng vào tab{" "}
                    <strong>Kho tổng</strong> để thêm sản phẩm trước.
                  </div>
                ) : (
                  <>
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="search"
                        value={modalSearch}
                        onChange={(e) => setModalSearch(e.target.value)}
                        placeholder="Lọc nhanh mã SP, tên sản phẩm, SKU..."
                        className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs focus:border-teal-600 focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div className="max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/50 p-2.5">
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                        {filteredModalProducts.map((p) => {
                          const pickedCount = p.variants.reduce(
                            (sum, v) => sum + (selectedQtyMap[v.id] || 0),
                            0
                          );
                          const isOut = p.totalStock <= 0;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => setPickingProduct(p)}
                              className={`group relative flex flex-col overflow-hidden rounded-xl border text-left transition-all ${
                                pickedCount > 0
                                  ? "border-teal-600 bg-teal-50/40 ring-2 ring-teal-500/25"
                                  : isOut
                                    ? "border-slate-200 bg-slate-100/80 opacity-65"
                                    : "border-slate-200 bg-white hover:border-teal-500 hover:shadow-xs"
                              }`}
                            >
                              <div className="relative aspect-square w-full overflow-hidden bg-slate-100">
                                {p.imageUrl ? (
                                  <img
                                    src={p.imageUrl}
                                    alt={p.name}
                                    loading="lazy"
                                    decoding="async"
                                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                                  />
                                ) : (
                                  <div className="flex h-full w-full items-center justify-center text-[10px] text-slate-400">
                                    No img
                                  </div>
                                )}
                                {p.code && (
                                  <span className="absolute left-1.5 top-1.5 rounded bg-slate-900/85 px-1.5 py-0.5 font-mono text-[9px] font-bold text-white">
                                    {p.code}
                                  </span>
                                )}
                                {pickedCount > 0 && (
                                  <span className="absolute right-1.5 top-1.5 rounded-full bg-teal-600 px-2 py-0.5 text-[10px] font-extrabold text-white shadow-xs">
                                    ×{pickedCount}
                                  </span>
                                )}
                                <span
                                  className={`absolute bottom-1.5 right-1.5 rounded px-1.5 py-0.5 text-[9px] font-bold tabular-nums ${
                                    isOut
                                      ? "bg-rose-600 text-white"
                                      : "bg-emerald-600/90 text-white"
                                  }`}
                                >
                                  Tồn: {p.totalStock}
                                </span>
                              </div>
                              <div className="p-2">
                                <div className="line-clamp-2 text-[11px] font-bold leading-snug text-slate-900">
                                  {p.name}
                                </div>
                                <div className="mt-1 flex items-center justify-between text-[10px]">
                                  <span className="font-extrabold text-teal-700 tabular-nums">
                                    {fmtVnd(p.minPrice)}
                                  </span>
                                  <span className="text-slate-400">
                                    {p.variants.length} loại
                                  </span>
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Selected Items Summary Strip */}
                    {selectedSummary.entries.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 rounded-xl border border-teal-200 bg-teal-50/50 p-2">
                        {selectedSummary.entries.map((entry) => (
                          <span
                            key={entry.key}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                              entry.stockSource === "PARTNER_RETURN_STOCK"
                                ? "border-violet-300 bg-violet-50 text-violet-900"
                                : "border-teal-200 bg-white text-slate-800"
                            }`}
                          >
                            <strong className="font-mono text-teal-800">
                              {entry.sku}
                            </strong>
                            <span className="max-w-[100px] truncate text-slate-500">
                              {entry.variantName}
                            </span>
                            {entry.stockSource === "PARTNER_RETURN_STOCK" && (
                              <span className="rounded bg-violet-600 px-1 py-0.5 text-[9px] font-bold text-white">
                                Kho riêng 0đ
                              </span>
                            )}
                            <strong className="text-teal-700">×{entry.quantity}</strong>
                            <button
                              type="button"
                              onClick={() => {
                                if (entry.stockSource === "PARTNER_RETURN_STOCK") {
                                  setOwnStockQtyMap((prev) => {
                                    const next = { ...prev };
                                    delete next[entry.variantId];
                                    return next;
                                  });
                                } else {
                                  setSelectedQtyMap((prev) => {
                                    const next = { ...prev };
                                    delete next[entry.variantId];
                                    return next;
                                  });
                                }
                              }}
                              className="ml-0.5 rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* STEP 2: Upload Shipping Label PDF/Image */}
              <div className="space-y-2">
                <label className="block font-bold text-slate-900">
                  2. Tải lên file mã vận đơn PDF / Ảnh (Bắt buộc) *
                </label>
                <label
                  className={`flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed p-4 text-center transition-colors ${
                    labelFile
                      ? "border-emerald-400 bg-emerald-50/60 text-emerald-900"
                      : "border-slate-300 bg-slate-50 text-slate-600 hover:border-teal-500 hover:bg-teal-50/40"
                  }`}
                >
                  <Upload className="h-5 w-5" />
                  {labelFile ? (
                    <>
                      <span className="font-bold">{labelFile.name}</span>
                      <span className="text-[11px] text-emerald-700">
                        {(labelFile.size / 1024).toFixed(1)} KB · Bấm để đổi file khác
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="font-bold">
                        Bấm chọn file phiếu vận đơn (PDF, PNG, JPG, WebP ≤ 5MB)
                      </span>
                      <span className="text-[11px] text-slate-400">
                        Không cần nhập tay tên/địa chỉ khách — kho sẽ in trực tiếp từ file này
                      </span>
                    </>
                  )}
                  <input
                    type="file"
                    accept="application/pdf,image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => handleLabelFileSelected(e.target.files?.[0] || null)}
                  />
                </label>
                {autoDetectedHint && (
                  <div className="rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
                    ✓ {autoDetectedHint}
                  </div>
                )}
              </div>

              {/* Optional metadata */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input
                  type="text"
                  value={externalOrderCode}
                  onChange={(e) => setExternalOrderCode(e.target.value)}
                  placeholder="Mã đơn sàn (tùy chọn)"
                  className="h-9 rounded-xl border border-slate-200 px-3 font-mono"
                />
                <input
                  type="text"
                  value={trackingCode}
                  onChange={(e) => setTrackingCode(e.target.value)}
                  placeholder="Mã vận đơn (tùy chọn)"
                  className="h-9 rounded-xl border border-slate-200 px-3 font-mono"
                />
                <input
                  type="text"
                  value={carrierName}
                  onChange={(e) => setCarrierName(e.target.value)}
                  placeholder="ĐVVC: SPX, GHN... (tùy chọn)"
                  className="h-9 rounded-xl border border-slate-200 px-3"
                />
                <input
                  type="text"
                  value={orderNote}
                  onChange={(e) => setOrderNote(e.target.value)}
                  placeholder="Ghi chú đóng gói cho kho (tùy chọn)"
                  className="h-9 rounded-xl border border-slate-200 px-3 sm:col-span-3"
                />
              </div>
            </div>

            {/* Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-4 py-3 sm:px-5">
              <div className="text-xs">
                <div className="text-[11px] text-slate-500">
                  Tiền hàng: <strong>{fmtVnd(selectedSummary.subtotal)}</strong>
                  {selectedSummary.packingFee > 0 && (
                    <>
                      {" "}
                      + Phí đóng gói:{" "}
                      <strong className="text-blue-700">
                        {fmtVnd(selectedSummary.packingFee)}
                      </strong>
                    </>
                  )}
                </div>
                <div>
                  <span className="text-slate-600">Tổng ghi nợ: </span>
                  <strong className="text-sm font-extrabold tabular-nums text-teal-800">
                    {fmtVnd(selectedSummary.totalAmount)}
                  </strong>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={submittingOrder}
                  onClick={() => setOrderModalOpen(false)}
                  className="h-9 rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-600"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={
                    submittingOrder ||
                    selectedSummary.entries.length === 0 ||
                    !labelFile
                  }
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-teal-700 px-4 text-xs font-bold text-white shadow-xs hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submittingOrder ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Đang tạo đơn...
                    </>
                  ) : (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Tạo đơn ngay ({selectedSummary.totalUnits} SP)
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* SUB-POPUP: VARIANT & QUANTITY PICKER FOR CLICKED PRODUCT */}
      {orderModalOpen && pickingProduct && (
        <div
          className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-950/70 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPickingProduct(null);
          }}
        >
          <div className="flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-4 py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                {pickingProduct.imageUrl && (
                  <img
                    src={pickingProduct.imageUrl}
                    alt={pickingProduct.name}
                    className="h-11 w-11 shrink-0 rounded-xl border border-slate-200 object-cover"
                  />
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    {pickingProduct.code && (
                      <span className="rounded bg-teal-700 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                        {pickingProduct.code}
                      </span>
                    )}
                    <span className="text-[11px] font-semibold text-slate-500">
                      Chọn phân loại & số lượng
                    </span>
                  </div>
                  <h4 className="truncate text-xs font-extrabold text-slate-900 sm:text-sm">
                    {pickingProduct.name}
                  </h4>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPickingProduct(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto p-4 text-xs">
              {/* Auto-prioritize Private Return Stock Banner */}
              {pickingProduct.variants.some((v) => (v.partnerStockQty || 0) > 0) && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-300 bg-violet-50 px-3 py-2 text-[11px] text-violet-950">
                  <div className="font-semibold">
                    <ArchiveRestore className="mr-1 inline h-3.5 w-3.5 text-violet-700" />
                    Sản phẩm này đang có sẵn trong <strong>Kho riêng của bạn (0đ)</strong>!
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setOwnStockQtyMap((prev) => {
                        const next = { ...prev };
                        for (const v of pickingProduct.variants) {
                          if ((v.partnerStockQty || 0) > 0 && !next[v.id]) {
                            next[v.id] = 1;
                          }
                        }
                        return next;
                      });
                    }}
                    className="rounded-lg bg-violet-700 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-violet-800"
                  >
                    Ưu tiên chọn Kho riêng (0đ)
                  </button>
                </div>
              )}
              {pickingProduct.variants.map((v) => {
                const qty = selectedQtyMap[v.id] || 0;
                const ownQty = ownStockQtyMap[v.id] || 0;
                const ownAvail = v.partnerStockQty || 0;
                const disabled = v.availableQty <= 0;
                return (
                  <div
                    key={v.id}
                    className={`space-y-2 rounded-xl border p-2.5 transition-colors ${
                      qty > 0 || ownQty > 0
                        ? "border-teal-500 bg-teal-50/50"
                        : disabled && ownAvail <= 0
                          ? "border-slate-100 bg-slate-50 opacity-60"
                          : "border-slate-200 bg-white"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2.5">
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        {v.imageUrl && (
                          <img
                            src={v.imageUrl}
                            alt={v.variantName}
                            className="h-11 w-11 shrink-0 rounded-lg border border-slate-200 object-cover"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-bold text-slate-900">
                            {v.variantName || v.sku}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            <span className="font-mono">{v.sku}</span> ·{" "}
                            <strong className="text-teal-800">
                              {fmtVnd(v.wholesalePrice)}
                            </strong>{" "}
                            · Kho tổng:{" "}
                            <strong
                              className={
                                disabled ? "text-rose-600" : "text-emerald-700"
                              }
                            >
                              {v.availableQty}
                            </strong>
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={disabled || qty <= 0}
                          onClick={() =>
                            setSelectedQtyMap((prev) => ({
                              ...prev,
                              [v.id]: Math.max(0, (prev[v.id] || 0) - 1),
                            }))
                          }
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <input
                          type="number"
                          min={0}
                          max={v.availableQty}
                          disabled={disabled}
                          value={qty}
                          onChange={(e) => {
                            const val = Math.max(
                              0,
                              Math.min(
                                v.availableQty,
                                parseInt(e.target.value || "0", 10) || 0
                              )
                            );
                            setSelectedQtyMap((prev) => ({
                              ...prev,
                              [v.id]: val,
                            }));
                          }}
                          className="h-8 w-12 rounded-lg border border-slate-200 bg-white text-center font-bold tabular-nums"
                        />
                        <button
                          type="button"
                          disabled={disabled || qty >= v.availableQty}
                          onClick={() =>
                            setSelectedQtyMap((prev) => ({
                              ...prev,
                              [v.id]: Math.min(
                                v.availableQty,
                                (prev[v.id] || 0) + 1
                              ),
                            }))
                          }
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Private Seller Return Stock row (0đ product cost!) */}
                    {ownAvail > 0 && (
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-violet-200 bg-violet-50/80 px-2.5 py-1.5">
                        <div className="text-[11px] font-bold text-violet-900">
                          Lấy từ Kho riêng hàng hoàn (0đ tiền hàng) · Còn:{" "}
                          <span className="text-violet-700">{ownAvail}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            disabled={ownQty <= 0}
                            onClick={() =>
                              setOwnStockQtyMap((prev) => ({
                                ...prev,
                                [v.id]: Math.max(0, (prev[v.id] || 0) - 1),
                              }))
                            }
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-violet-200 bg-white text-violet-800 disabled:opacity-40"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <input
                            type="number"
                            min={0}
                            max={ownAvail}
                            value={ownQty}
                            onChange={(e) => {
                              const val = Math.max(
                                0,
                                Math.min(
                                  ownAvail,
                                  parseInt(e.target.value || "0", 10) || 0
                                )
                              );
                              setOwnStockQtyMap((prev) => ({
                                ...prev,
                                [v.id]: val,
                              }));
                            }}
                            className="h-7 w-11 rounded-lg border border-violet-200 bg-white text-center font-bold tabular-nums text-violet-900"
                          />
                          <button
                            type="button"
                            disabled={ownQty >= ownAvail}
                            onClick={() =>
                              setOwnStockQtyMap((prev) => ({
                                ...prev,
                                [v.id]: Math.min(ownAvail, (prev[v.id] || 0) + 1),
                              }))
                            }
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-violet-200 bg-white text-violet-800 disabled:opacity-40"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-4 py-3 text-xs">
              <span className="font-semibold text-slate-600">
                Tổng đã chọn:{" "}
                <strong className="text-teal-800">
                  {pickingProduct.variants.reduce(
                    (s, v) => s + (selectedQtyMap[v.id] || 0),
                    0
                  )}{" "}
                  SP
                </strong>
              </span>
              <button
                type="button"
                onClick={() => setPickingProduct(null)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-teal-700 px-5 text-xs font-bold text-white hover:bg-teal-800"
              >
                <Check className="h-4 w-4" />
                Xác nhận chọn
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RETURN UNBOXING VIDEO PLAYER MODAL */}
      {videoOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setVideoOrder(null);
          }}
        >
          <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-3 text-xs">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Video mở hàng hoàn — {videoOrder.orderCode}
                </h3>
                {videoOrder.returnVideoExpiresAt && (
                  <p className="text-[11px] text-amber-700">
                    Lưu trữ tự động đến {fmtTime(videoOrder.returnVideoExpiresAt)} (hãy tải về máy nếu cần lưu lâu hơn để khiếu nại sàn)
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setVideoOrder(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="bg-black">
              <video
                src={`/api/dropship/orders/${videoOrder.id}/return-video`}
                controls
                playsInline
                className="max-h-[65dvh] w-full"
              />
            </div>
            <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs">
              <span className="truncate text-slate-500">
                {videoOrder.returnNote || "Tư liệu mở hàng kiểm tra tại kho LyePet"}
              </span>
              <a
                href={`/api/dropship/orders/${videoOrder.id}/return-video`}
                download={videoOrder.returnVideoFileName || `return-${videoOrder.orderCode}.mp4`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 font-bold text-white hover:bg-teal-800"
              >
                <Download className="h-3.5 w-3.5" />
                Tải video về máy
              </a>
            </div>
          </div>
        </div>
      )}

      {/* SELLER RETURN DISPUTE / FEEDBACK MODAL */}
      {disputeOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget && !sendingDispute) {
              setDisputeOrder(null);
            }
          }}
        >
          <form
            onSubmit={handleSubmitDispute}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-xs shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="text-sm font-bold text-slate-900">
                Gửi phản hồi / Khiếu nại đơn hoàn {disputeOrder.orderCode}
              </h3>
              <button
                type="button"
                onClick={() => setDisputeOrder(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mb-2 text-[11px] text-slate-600">
              Nếu bạn cho rằng đơn hoàn là do lỗi kho (gửi nhầm mẫu/size hoặc hàng lỗi), hãy mô tả chi tiết để Admin xem lại video và cập nhật lại công nợ cho bạn.
            </p>
            <textarea
              required
              minLength={5}
              rows={4}
              value={disputeNote}
              onChange={(e) => setDisputeNote(e.target.value)}
              placeholder="VD: Trên video mở hàng thấy kho giao nhầm màu xanh thay vì hồng..."
              className="w-full rounded-xl border border-slate-200 p-3 text-xs focus:border-teal-600 focus:outline-none"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDisputeOrder(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 font-bold text-slate-600"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={sendingDispute || disputeNote.trim().length < 5}
                className="rounded-xl bg-rose-600 px-4 py-2 font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {sendingDispute ? "Đang gửi..." : "Gửi khiếu nại tới Admin"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PRIVATE STOCK WITHDRAWAL REQUEST MODAL */}
      {withdrawModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submittingWithdraw)
              setWithdrawModalOpen(false);
          }}
        >
          <form
            onSubmit={handleSubmitWithdraw}
            className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-xs shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 bg-violet-50 px-4 py-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Yêu cầu rút hàng tồn kho riêng về shop
                </h3>
                <p className="text-[11px] text-slate-600">
                  Chọn số lượng hàng hoàn muốn kho gom đóng kiện gửi trả về địa chỉ của bạn.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWithdrawModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {partnerStocks.map((ps) => {
                  const q = withdrawQtyMap[ps.variantId] || 0;
                  return (
                    <div
                      key={ps.id}
                      className="flex items-center justify-between gap-2 px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-bold text-slate-900">
                          {ps.productName}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          <span className="font-mono font-bold text-violet-700">
                            {ps.sku}
                          </span>{" "}
                          · {ps.variantName} · Tồn: <strong>{ps.qty}</strong>
                        </div>
                      </div>
                      <input
                        type="number"
                        min={0}
                        max={ps.qty}
                        value={q}
                        onChange={(e) => {
                          const val = Math.max(
                            0,
                            Math.min(ps.qty, parseInt(e.target.value || "0", 10) || 0)
                          );
                          setWithdrawQtyMap((prev) => ({
                            ...prev,
                            [ps.variantId]: val,
                          }));
                        }}
                        className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-center font-bold tabular-nums"
                      />
                    </div>
                  );
                })}
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Địa chỉ nhận hàng gửi về shop *
                </label>
                <input
                  type="text"
                  required
                  value={withdrawAddress}
                  onChange={(e) => setWithdrawAddress(e.target.value)}
                  placeholder="Số nhà, đường, quận/huyện, tỉnh/thành + SĐT người nhận..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Ghi chú cho kho (tùy chọn)
                </label>
                <input
                  type="text"
                  value={withdrawNote}
                  onChange={(e) => setWithdrawNote(e.target.value)}
                  placeholder="VD: Gửi GHTK người nhận trả cước, hoặc gửi chành xe..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 px-4 py-3">
              <button
                type="button"
                onClick={() => setWithdrawModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 font-bold text-slate-600"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={submittingWithdraw}
                className="rounded-xl bg-violet-700 px-4 py-2 font-bold text-white hover:bg-violet-800 disabled:opacity-50"
              >
                {submittingWithdraw ? "Đang gửi..." : "Gửi yêu cầu rút hàng"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CHANGE PASSWORD MODAL FOR DROPSHIP PARTNER */}
      {pwModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingPw) setPwModalOpen(false);
          }}
        >
          <form
            onSubmit={handleChangePassword}
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 text-xs shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="text-sm font-bold text-slate-900">
                Đổi mật khẩu tài khoản
              </h3>
              <button
                type="button"
                onClick={() => setPwModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {pwError && (
              <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 font-semibold text-rose-700">
                {pwError}
              </div>
            )}
            <div className="space-y-3">
              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Mật khẩu hiện tại *
                </label>
                <input
                  type="password"
                  required
                  value={curPw}
                  onChange={(e) => setCurPw(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Mật khẩu mới (≥ 8 ký tự, chữ hoa, thường, số) *
                </label>
                <input
                  type="password"
                  required
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Nhập lại mật khẩu mới *
                </label>
                <input
                  type="password"
                  required
                  value={confirmPw}
                  onChange={(e) => setConfirmPw(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPwModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 font-bold text-slate-600"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={savingPw}
                className="rounded-xl bg-teal-700 px-4 py-2 font-bold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                {savingPw ? "Đang lưu..." : "Lưu mật khẩu"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
