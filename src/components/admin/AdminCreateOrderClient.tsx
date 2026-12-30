"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Phone,
  Search,
  Plus,
  Trash2,
  UserCheck,
  UserPlus,
  CheckCircle2,
  ShoppingBag,
  AlertTriangle,
  Layers,
  X,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
} from "lucide-react";
import { formatVnd, normalizeVietnamese } from "@/lib/text";

export interface VariantPickerItem {
  id: string;
  sku: string;
  productCode: string;
  productName: string;
  variantName: string;
  color: string;
  size: string;
  packUnit: string;
  wholesalePrice: number;
  stockQty: number;
  stockStatus: string;
  imageUrl: string;
}

export interface PickerProductItem {
  id: string;
  code: string;
  name: string;
  imageUrl: string;
  categoryId: string;
  categoryName: string;
  totalStock: number;
  minPrice: number;
  variants: VariantPickerItem[];
}

export interface PickerCategoryItem {
  id: string;
  name: string;
  slug: string;
  count: number;
}

interface DraftLineItem {
  variant: VariantPickerItem;
  quantity: number;
  unitPrice: number;
  note: string;
}

interface PhoneLookupResult {
  valid: boolean;
  normalizedPhone?: string;
  customer: {
    id: string;
    fullName: string;
    shopName: string;
    phone: string;
    zaloPhone: string;
    address: string;
    defaultShippingMethod: string;
    busCargoNote: string;
  } | null;
  unlinkedOrdersCount: number;
}

const PAGE_SIZE = 20;

export function AdminCreateOrderClient({
  categories,
  products,
}: {
  categories: PickerCategoryItem[];
  products: PickerProductItem[];
}) {
  const router = useRouter();

  // Customer / Phone assignment state
  const [phone, setPhone] = useState("");
  const [lookup, setLookup] = useState<PhoneLookupResult | null>(null);
  const [lookingUp, setLookingUp] = useState(false);

  const [shippingName, setShippingName] = useState("");
  const [zaloPhone, setZaloPhone] = useState("");
  const [shippingAddress, setShippingAddress] = useState("");
  const [shippingMethod, setShippingMethod] = useState<"DELIVERY" | "BUS_CARGO">(
    "DELIVERY"
  );
  const [paymentMethod, setPaymentMethod] = useState<
    "COD" | "BANK_TRANSFER" | "DEPOSIT_300K"
  >("COD");
  const [paymentStatus, setPaymentStatus] = useState<
    "UNPAID" | "DEPOSIT_PAID" | "PAID"
  >("UNPAID");
  const [status, setStatus] = useState<
    "PENDING" | "CONFIRMED" | "PACKING" | "SHIPPED" | "COMPLETED"
  >("CONFIRMED");
  const [shippingFee, setShippingFee] = useState(0);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [note, setNote] = useState("");

  // Homepage-style Product Picker Filters
  const [skuSearch, setSkuSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [stockFilter, setStockFilter] = useState<"ALL" | "IN_STOCK" | "LOW_STOCK">("IN_STOCK");
  const [sortBy, setSortBy] = useState<"code" | "price_asc" | "price_desc" | "stock_desc">("code");
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);

  // Per-product active Color/Size selection & inline qty & multi-variant drawer
  const [selectedChoice, setSelectedChoice] = useState<
    Record<string, { color: string; size: string }>
  >({});
  const [inlineQty, setInlineQty] = useState<Record<string, number>>({});
  const [expandedProductId, setExpandedProductId] = useState<string | null>(null);

  // Draft Order Lines
  const [lines, setLines] = useState<DraftLineItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  // Quick Text List Import Modal state
  const [quickImportOpen, setQuickImportOpen] = useState(false);
  const [quickImportText, setQuickImportText] = useState("");
  const [quickImportReplace, setQuickImportReplace] = useState(false);

  const allVariantsBySku = useMemo(() => {
    const map = new Map<string, VariantPickerItem>();
    for (const p of products) {
      for (const v of p.variants) {
        map.set(v.sku.trim().toUpperCase(), v);
      }
    }
    return map;
  }, [products]);

  const quickImportParsed = useMemo(() => {
    const rawLines = quickImportText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const aggMatched = new Map<
      string,
      { variant: VariantPickerItem; requestedQty: number }
    >();
    const unmatched: Array<{ line: string; reason: string }> = [];

    for (const raw of rawLines) {
      // Skip common header/footer lines if customer copied full bill summary
      if (
        /^(tổng|thành tiền|ship|phí|địa chỉ|sđt|zalo|người nhận|---)/i.test(raw) &&
        !raw.includes("[")
      ) {
        continue;
      }

      let sku = "";
      let qty = 0;

      // Pattern 1: "1. [C002-KEM-L] Áo gile ... x 2 Cái = 90.000 ₫"
      const bracketMatch = raw.match(/\[([^\]]+)\]/);
      if (bracketMatch) {
        sku = bracketMatch[1].trim().toUpperCase();
        const afterBracket = raw.slice(
          (bracketMatch.index || 0) + bracketMatch[0].length
        );
        const qtyMatch =
          afterBracket.match(/(?:^|[\s)])[x×*]\s*(\d+)/i) ||
          afterBracket.match(/(?:sl|số lượng)\s*[:=]?\s*(\d+)/i);
        qty = qtyMatch ? parseInt(qtyMatch[1], 10) : 1;
      } else {
        // Pattern 2: "1. C002-KEM-L x 2" or "C002-KEM-L: 2" or "C002-KEM-L 2"
        const cleaned = raw.replace(/^\d+[\.\)\-]\s*/, "").trim();
        const m = cleaned.match(
          /^([A-Za-z0-9_-]{3,40})(?:\s*[x×*:,=\-]\s*|\s+)(\d+)/i
        );
        if (m) {
          sku = m[1].trim().toUpperCase();
          qty = parseInt(m[2], 10);
        }
      }

      if (!sku) {
        unmatched.push({ line: raw, reason: "Không nhận diện được mã SKU" });
        continue;
      }
      if (!qty || qty <= 0) {
        unmatched.push({ line: raw, reason: `Số lượng không hợp lệ (${sku})` });
        continue;
      }

      const variant = allVariantsBySku.get(sku);
      if (!variant) {
        unmatched.push({ line: raw, reason: `Không tìm thấy SKU "${sku}" trong kho` });
        continue;
      }

      const prev = aggMatched.get(variant.id);
      if (prev) {
        prev.requestedQty += qty;
      } else {
        aggMatched.set(variant.id, { variant, requestedQty: qty });
      }
    }

    const matched = Array.from(aggMatched.values()).map((item) => {
      const clampedQty =
        item.variant.stockQty > 0
          ? Math.min(item.requestedQty, item.variant.stockQty)
          : 0;
      return {
        ...item,
        clampedQty,
        outOfStock: item.variant.stockQty <= 0,
        trimmedByStock:
          item.variant.stockQty > 0 && item.requestedQty > item.variant.stockQty,
      };
    });

    const addable = matched.filter((m) => m.clampedQty > 0);
    const totalAddableUnits = addable.reduce((s, m) => s + m.clampedQty, 0);
    const totalAddableAmount = addable.reduce(
      (s, m) => s + m.clampedQty * m.variant.wholesalePrice,
      0
    );

    return {
      matched,
      addable,
      unmatched,
      totalAddableUnits,
      totalAddableAmount,
    };
  }, [quickImportText, allVariantsBySku]);

  const handleConfirmQuickImport = () => {
    if (quickImportParsed.addable.length === 0) return;
    setLines((prev) => {
      const base = quickImportReplace ? [] : [...prev];
      for (const item of quickImportParsed.addable) {
        const idx = base.findIndex((l) => l.variant.id === item.variant.id);
        if (idx >= 0) {
          base[idx] = {
            ...base[idx],
            quantity: Math.min(
              item.variant.stockQty,
              base[idx].quantity + item.clampedQty
            ),
          };
        } else {
          base.push({
            variant: item.variant,
            quantity: item.clampedQty,
            unitPrice: item.variant.wholesalePrice,
            note: "",
          });
        }
      }
      return base;
    });
    setQuickImportOpen(false);
    setQuickImportText("");
  };

  // Debounced phone lookup
  useEffect(() => {
    const clean = phone.replace(/\D/g, "");
    if (clean.length < 9) {
      setLookup(null);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLookingUp(true);
      try {
        const res = await fetch(
          `/api/admin/orders/lookup-phone?phone=${encodeURIComponent(phone.trim())}`,
          { cache: "no-store", signal: controller.signal }
        );
        if (res.ok) {
          const json: PhoneLookupResult = await res.json();
          setLookup(json);
          if (json.customer) {
            setShippingName((prev) =>
              prev.trim()
                ? prev
                : json.customer!.shopName || json.customer!.fullName
            );
            setZaloPhone((prev) =>
              prev.trim()
                ? prev
                : json.customer!.zaloPhone || json.customer!.phone
            );
            setShippingAddress((prev) =>
              prev.trim() ? prev : json.customer!.address
            );
            if (json.customer.defaultShippingMethod === "BUS_CARGO") {
              setShippingMethod("BUS_CARGO");
            }
          } else if (json.normalizedPhone) {
            setZaloPhone((prev) => (prev.trim() ? prev : json.normalizedPhone!));
          }
        }
      } catch {
        // ignore abort
      } finally {
        if (!controller.signal.aborted) setLookingUp(false);
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [phone]);

  // Filtered & sorted products (homepage-style)
  const filteredProducts = useMemo(() => {
    const q = normalizeVietnamese(skuSearch.trim());
    const list = products.filter((p) => {
      if (categoryFilter && p.categoryId !== categoryFilter) return false;
      if (stockFilter === "IN_STOCK" && p.totalStock <= 0) return false;
      if (
        stockFilter === "LOW_STOCK" &&
        !p.variants.some((v) => v.stockQty > 0 && v.stockQty <= 10)
      ) {
        return false;
      }
      if (!q) return true;
      const prodHay = normalizeVietnamese(
        `${p.code} ${p.name} ${p.categoryName}`
      );
      if (prodHay.includes(q)) return true;
      return p.variants.some((v) =>
        normalizeVietnamese(`${v.sku} ${v.color} ${v.size}`).includes(q)
      );
    });

    if (sortBy === "price_asc") {
      return [...list].sort((a, b) => a.minPrice - b.minPrice);
    }
    if (sortBy === "price_desc") {
      return [...list].sort((a, b) => b.minPrice - a.minPrice);
    }
    if (sortBy === "stock_desc") {
      return [...list].sort((a, b) => b.totalStock - a.totalStock);
    }
    return list;
  }, [products, skuSearch, categoryFilter, stockFilter, sortBy]);

  const visibleProducts = useMemo(
    () => filteredProducts.slice(0, visibleLimit),
    [filteredProducts, visibleLimit]
  );

  const lineQtyByVariant = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of lines) map.set(l.variant.id, l.quantity);
    return map;
  }, [lines]);

  const getActiveVariant = (p: PickerProductItem): VariantPickerItem => {
    const choice = selectedChoice[p.id];
    if (choice) {
      const exact = p.variants.find(
        (v) => v.color === choice.color && v.size === choice.size
      );
      if (exact) return exact;
      const byColor = p.variants.find((v) => v.color === choice.color);
      if (byColor) return byColor;
    }
    return p.variants.find((v) => v.stockQty > 0) || p.variants[0];
  };

  const addVariantLine = (v: VariantPickerItem, qtyToAdd = 1) => {
    if (v.stockQty <= 0 || qtyToAdd <= 0) return;
    setLines((prev) => {
      const idx = prev.findIndex((l) => l.variant.id === v.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = {
          ...copy[idx],
          quantity: Math.min(v.stockQty, copy[idx].quantity + qtyToAdd),
        };
        return copy;
      }
      return [
        ...prev,
        {
          variant: v,
          quantity: Math.min(v.stockQty, qtyToAdd),
          unitPrice: v.wholesalePrice,
          note: "",
        },
      ];
    });
  };

  const subtotal = useMemo(
    () => lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0),
    [lines]
  );
  const totalAmount = Math.max(0, subtotal - discountAmount + shippingFee);
  const totalUnits = useMemo(
    () => lines.reduce((s, l) => s + l.quantity, 0),
    [lines]
  );

  const hasActiveFilter = Boolean(
    skuSearch.trim() || categoryFilter || stockFilter !== "IN_STOCK" || sortBy !== "code"
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!phone.trim()) {
      setError("Vui lòng nhập số điện thoại khách hàng.");
      return;
    }
    if (lines.length === 0) {
      setError("Vui lòng chọn ít nhất 1 sản phẩm cho đơn hàng.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: phone.trim(),
          shippingName: shippingName.trim(),
          zaloPhone: zaloPhone.trim(),
          shippingAddress: shippingAddress.trim(),
          shippingMethod,
          paymentMethod,
          paymentStatus,
          status,
          shippingFee,
          discountAmount,
          note: note.trim(),
          items: lines.map((l) => ({
            variantId: l.variant.id,
            quantity: l.quantity,
            customUnitPrice: l.unitPrice,
            note: l.note,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Không thể tạo đơn hàng");
        return;
      }
      router.push(`/admin/orders/${json.order.id}`);
    } catch {
      setError("Lỗi kết nối máy chủ khi tạo đơn hàng");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/admin/orders"
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-teal-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Quay lại danh sách đơn hàng
          </Link>
          <h1 className="mt-1 text-xl font-bold text-slate-900">
            Tạo đơn hàng hộ khách (Gán theo SĐT)
          </h1>
          <p className="text-xs text-slate-500">
            Hỗ trợ tạo đơn kể cả khi khách chưa có tài khoản — sau này khi tạo tài khoản với cùng SĐT, đơn sẽ tự động gắn vào khách hàng đó.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setQuickImportOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-violet-700 px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-violet-800"
        >
          <ClipboardPaste className="h-4 w-4" />
          Nhập nhanh danh sách
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* LEFT COLUMN: Customer Phone + Homepage-style Product Picker */}
        <div className="space-y-5 lg:col-span-8">
          {/* 1. Customer Phone Lookup */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs shadow-xs">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Phone className="h-4 w-4 text-teal-700" />
              1. Thông tin khách hàng &amp; Số điện thoại gán đơn
            </h2>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Số điện thoại khách hàng *
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="VD: 0909123456"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm font-bold text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Tên khách / Tên Shop
                </label>
                <input
                  type="text"
                  value={shippingName}
                  onChange={(e) => setShippingName(e.target.value)}
                  placeholder="Để trống sẽ tự đặt theo SĐT"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  SĐT Zalo nhận báo giá / Bill
                </label>
                <input
                  type="tel"
                  value={zaloPhone}
                  onChange={(e) => setZaloPhone(e.target.value)}
                  placeholder="Mặc định giống SĐT chính"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
                />
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Hình thức giao hàng
                </label>
                <select
                  value={shippingMethod}
                  onChange={(e) =>
                    setShippingMethod(e.target.value as "DELIVERY" | "BUS_CARGO")
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-semibold"
                >
                  <option value="DELIVERY">Giao tận nơi / Ship nhanh</option>
                  <option value="BUS_CARGO">Gửi chành xe</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block font-bold text-slate-700">
                  Địa chỉ giao hàng / Nhà xe
                </label>
                <input
                  type="text"
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                  placeholder="Nhập địa chỉ hoặc tên chành xe..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
            </div>

            {lookingUp && (
              <div className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
                Đang kiểm tra số điện thoại trong hệ thống đại lý...
              </div>
            )}
            {!lookingUp && lookup?.valid && lookup.customer && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                <UserCheck className="h-4 w-4 shrink-0" />
                <span>
                  Đã khớp tài khoản đại lý: <b>{lookup.customer.shopName}</b> (
                  {lookup.customer.fullName}) — đơn sẽ gắn trực tiếp vào tài khoản này.
                </span>
              </div>
            )}
            {!lookingUp && lookup?.valid && !lookup.customer && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
                <UserPlus className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div>
                  <div>
                    SĐT{" "}
                    <span className="font-mono font-bold">
                      {lookup.normalizedPhone}
                    </span>{" "}
                    chưa có tài khoản — Đơn sẽ được lưu theo SĐT này và{" "}
                    <b>tự động gắn vào khách hàng</b> ngay khi Admin tạo tài khoản cho SĐT này sau này!
                  </div>
                  {lookup.unlinkedOrdersCount > 0 && (
                    <div className="mt-0.5 text-[11px] text-amber-700">
                      • Hiện đã có {lookup.unlinkedOrdersCount} đơn trước đó đang gắn chờ theo SĐT này.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* 2. Homepage-Style Product Picker */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <ShoppingBag className="h-4 w-4 text-teal-700" />
                2. Chọn sản phẩm lên đơn ({filteredProducts.length}/{products.length} mẫu)
              </h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setQuickImportOpen(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1 text-[11px] font-bold text-violet-800 hover:bg-violet-100"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  Nhập nhanh danh sách
                </button>
                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      setSkuSearch("");
                      setCategoryFilter("");
                      setStockFilter("IN_STOCK");
                      setSortBy("code");
                      setVisibleLimit(PAGE_SIZE);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-200"
                  >
                    <X className="h-3 w-3" /> Xóa bộ lọc
                  </button>
                )}
              </div>
            </div>

            {/* Category Pills (like Homepage) */}
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter("");
                  setVisibleLimit(PAGE_SIZE);
                }}
                className={`rounded-full px-3 py-1 text-[11px] font-bold transition-colors ${
                  categoryFilter === ""
                    ? "bg-teal-700 text-white"
                    : "border border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-600"
                }`}
              >
                Tất cả ({products.length})
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setCategoryFilter(cat.id);
                    setVisibleLimit(PAGE_SIZE);
                  }}
                  className={`rounded-full px-3 py-1 text-[11px] font-bold transition-colors ${
                    categoryFilter === cat.id
                      ? "bg-teal-700 text-white"
                      : "border border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-600"
                  }`}
                >
                  {cat.name} ({cat.count})
                </button>
              ))}
            </div>

            {/* Search + Stock Filter + Sort */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <div className="relative sm:col-span-6">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={skuSearch}
                  onChange={(e) => {
                    setSkuSearch(e.target.value);
                    setVisibleLimit(PAGE_SIZE);
                  }}
                  placeholder="Tìm mã SP (S01, C001), SKU, tên mẫu, màu, size..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs focus:border-teal-600 focus:bg-white focus:outline-none"
                />
              </div>
              <select
                aria-label="Lọc tình trạng kho"
                value={stockFilter}
                onChange={(e) => {
                  setStockFilter(e.target.value as typeof stockFilter);
                  setVisibleLimit(PAGE_SIZE);
                }}
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-700 sm:col-span-3"
              >
                <option value="IN_STOCK">Chỉ hàng còn kho</option>
                <option value="ALL">Tất cả (gồm hết hàng)</option>
                <option value="LOW_STOCK">Sắp hết (≤ 10)</option>
              </select>
              <select
                aria-label="Sắp xếp sản phẩm"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-700 sm:col-span-3"
              >
                <option value="code">Mã SP (A → Z)</option>
                <option value="price_asc">Giá sỉ tăng dần</option>
                <option value="price_desc">Giá sỉ giảm dần</option>
                <option value="stock_desc">Tồn kho nhiều nhất</option>
              </select>
            </div>

            {/* Grouped Product Picker List */}
            <div className="max-h-[460px] divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
              {visibleProducts.length === 0 ? (
                <div className="p-6 text-center text-slate-400">
                  Không có sản phẩm nào khớp bộ lọc hiện tại.
                </div>
              ) : (
                visibleProducts.map((product) => {
                  const activeVar = getActiveVariant(product);
                  const colors = Array.from(
                    new Set(product.variants.map((v) => v.color))
                  );
                  const sizesForColor = product.variants.filter(
                    (v) => v.color === activeVar.color
                  );
                  const sizes = Array.from(
                    new Set(sizesForColor.map((v) => v.size))
                  );
                  const qtyInput = inlineQty[activeVar.id] ?? 1;
                  const isExpanded = expandedProductId === product.id;
                  const addedCount = product.variants.reduce(
                    (s, v) => s + (lineQtyByVariant.get(v.id) || 0),
                    0
                  );

                  return (
                    <div key={product.id} className="bg-white">
                      <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-2.5 hover:bg-slate-50/70">
                        {/* Product info */}
                        <div className="flex min-w-[200px] flex-1 items-center gap-2.5">
                          <img
                            src={activeVar.imageUrl || product.imageUrl || "/brand-logo.png"}
                            alt={product.code}
                            loading="lazy"
                            className="h-11 w-11 shrink-0 rounded-lg border border-slate-200 bg-slate-50 object-cover"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-800">
                                {product.code}
                              </span>
                              <span className="text-[10px] font-semibold text-teal-700">
                                {product.categoryName}
                              </span>
                              {addedCount > 0 && (
                                <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                                  Đã chọn {addedCount}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 truncate font-bold text-slate-900">
                              {product.name}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              SKU: <span className="font-mono">{activeVar.sku}</span> ·{" "}
                              <b className="text-teal-700">
                                {formatVnd(activeVar.wholesalePrice)}
                              </b>{" "}
                              · Kho:{" "}
                              <b
                                className={
                                  activeVar.stockQty <= 0
                                    ? "text-rose-600"
                                    : "text-emerald-700"
                                }
                              >
                                {activeVar.stockQty}
                              </b>
                            </div>
                          </div>
                        </div>

                        {/* Inline Color + Size + Qty + Add */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          {colors.length > 1 && (
                            <select
                              aria-label={`Chọn màu ${product.code}`}
                              value={activeVar.color}
                              onChange={(e) => {
                                const nextColor = e.target.value;
                                const match =
                                  product.variants.find(
                                    (v) =>
                                      v.color === nextColor &&
                                      v.size === activeVar.size
                                  ) ||
                                  product.variants.find(
                                    (v) => v.color === nextColor
                                  );
                                setSelectedChoice((prev) => ({
                                  ...prev,
                                  [product.id]: {
                                    color: nextColor,
                                    size: match?.size || activeVar.size,
                                  },
                                }));
                              }}
                              className="h-7 w-[118px] truncate rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-800"
                            >
                              {colors.map((cl) => (
                                <option key={cl} value={cl}>
                                  {cl}
                                </option>
                              ))}
                            </select>
                          )}

                          {sizes.length > 1 ? (
                            <select
                              aria-label={`Chọn size ${product.code}`}
                              value={activeVar.size}
                              onChange={(e) =>
                                setSelectedChoice((prev) => ({
                                  ...prev,
                                  [product.id]: {
                                    color: activeVar.color,
                                    size: e.target.value,
                                  },
                                }))
                              }
                              className="h-7 w-[80px] truncate rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-800"
                            >
                              {sizes.map((sz) => (
                                <option key={sz} value={sz}>
                                  {sz}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="inline-flex h-7 items-center rounded-md bg-slate-100 px-2 text-[10px] font-semibold text-slate-600">
                              {activeVar.size}
                            </span>
                          )}

                          <input
                            type="number"
                            min={1}
                            max={Math.max(1, activeVar.stockQty)}
                            disabled={activeVar.stockQty <= 0}
                            value={qtyInput}
                            onChange={(e) =>
                              setInlineQty((prev) => ({
                                ...prev,
                                [activeVar.id]: Math.max(
                                  1,
                                  parseInt(e.target.value || "1", 10)
                                ),
                              }))
                            }
                            className="h-7 w-14 rounded-lg border border-slate-200 px-1.5 text-right font-mono text-xs font-bold"
                          />

                          <button
                            type="button"
                            disabled={activeVar.stockQty <= 0}
                            onClick={() => addVariantLine(activeVar, qtyInput)}
                            className="inline-flex h-7 items-center gap-1 rounded-lg bg-teal-700 px-2.5 text-[11px] font-bold text-white hover:bg-teal-800 disabled:bg-slate-200 disabled:text-slate-400"
                          >
                            <Plus className="h-3.5 w-3.5" /> Thêm
                          </button>

                          {product.variants.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedProductId(
                                  isExpanded ? null : product.id
                                )
                              }
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2 text-[10px] font-bold text-teal-800 hover:bg-teal-100"
                              title="Mở bảng chọn nhanh tất cả màu & size"
                            >
                              <Layers className="h-3 w-3" />
                              {product.variants.length} loại
                              {isExpanded ? (
                                <ChevronUp className="h-3 w-3" />
                              ) : (
                                <ChevronDown className="h-3 w-3" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Expandable Multi-Variant Quick Picker */}
                      {isExpanded && (
                        <div className="border-t border-slate-100 bg-slate-50/80 px-3 py-2">
                          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                            {product.variants.map((v) => {
                              const inOrder = lineQtyByVariant.get(v.id) || 0;
                              return (
                                <div
                                  key={v.id}
                                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px]"
                                >
                                  <div className="min-w-0">
                                    <div className="truncate font-bold text-slate-800">
                                      {v.color} · {v.size}
                                    </div>
                                    <div className="text-[10px] text-slate-500">
                                      {formatVnd(v.wholesalePrice)} · Kho:{" "}
                                      <b>{v.stockQty}</b>
                                      {inOrder > 0 && (
                                        <span className="ml-1 font-bold text-emerald-700">
                                          (đã chọn {inOrder})
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    disabled={v.stockQty <= 0}
                                    onClick={() => addVariantLine(v, 1)}
                                    className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-teal-700 px-2 py-1 text-[10px] font-bold text-white hover:bg-teal-800 disabled:bg-slate-200 disabled:text-slate-400"
                                  >
                                    <Plus className="h-3 w-3" /> 1
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {filteredProducts.length > visibleLimit && (
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((n) => n + PAGE_SIZE)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-1.5 text-xs font-bold text-slate-700 hover:border-teal-600 hover:text-teal-700"
                >
                  Xem thêm ({filteredProducts.length - visibleLimit} mẫu còn lại)
                </button>
              </div>
            )}

            {/* Selected Items Table */}
            {lines.length > 0 && (
              <div className="mt-4 overflow-x-auto rounded-xl border border-teal-200">
                <div className="flex items-center justify-between bg-teal-50 px-3 py-2 text-xs font-bold text-teal-900">
                  <span>
                    Danh sách sản phẩm trong đơn ({lines.length} SKU · {totalUnits} SP)
                  </span>
                  <button
                    type="button"
                    onClick={() => setLines([])}
                    className="text-[11px] font-semibold text-rose-600 hover:underline"
                  >
                    Xóa hết
                  </button>
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-teal-100 bg-teal-50/40 text-[10px] font-bold uppercase text-teal-900">
                    <tr>
                      <th className="px-3 py-2">Sản phẩm / SKU</th>
                      <th className="px-2 py-2 text-right">Đơn giá (VND)</th>
                      <th className="px-2 py-2 text-right">SL</th>
                      <th className="px-3 py-2 text-right">Thành tiền</th>
                      <th className="px-2 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {lines.map((line, idx) => (
                      <tr key={line.variant.id}>
                        <td className="px-3 py-2">
                          <div className="font-mono text-[11px] font-bold text-teal-800">
                            {line.variant.sku}
                          </div>
                          <div className="max-w-[220px] truncate text-[11px] text-slate-600">
                            {line.variant.productName} ({line.variant.color} ·{" "}
                            {line.variant.size})
                          </div>
                        </td>
                        <td className="px-2 py-2 text-right">
                          <input
                            type="number"
                            min={1000}
                            step={1000}
                            value={line.unitPrice}
                            onChange={(e) => {
                              const val = Math.max(
                                1000,
                                parseInt(e.target.value || "0", 10)
                              );
                              setLines((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, unitPrice: val } : it
                                )
                              );
                            }}
                            className="w-24 rounded-lg border border-slate-200 px-2 py-1 text-right font-mono font-bold"
                          />
                        </td>
                        <td className="px-2 py-2 text-right">
                          <input
                            type="number"
                            min={1}
                            max={line.variant.stockQty}
                            value={line.quantity}
                            onChange={(e) => {
                              const val = Math.min(
                                line.variant.stockQty,
                                Math.max(1, parseInt(e.target.value || "1", 10))
                              );
                              setLines((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, quantity: val } : it
                                )
                              );
                            }}
                            className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-right font-mono font-bold"
                          />
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right font-bold tabular-nums text-slate-900">
                          {formatVnd(line.quantity * line.unitPrice)}
                        </td>
                        <td className="px-2 py-2 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setLines((prev) =>
                                prev.filter((_, i) => i !== idx)
                              )
                            }
                            className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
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

        {/* RIGHT COLUMN: Order Summary & Submit */}
        <aside className="lg:col-span-4">
          <div className="sticky top-[76px] space-y-4 rounded-2xl border border-slate-200 bg-white p-4 text-xs shadow-xs">
            <h2 className="text-sm font-bold text-slate-900">
              3. Trạng thái &amp; Thanh toán
            </h2>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Trạng thái đơn ban đầu
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as typeof status)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-semibold"
                >
                  <option value="CONFIRMED">Đã xác nhận</option>
                  <option value="PENDING">Chờ xác nhận</option>
                  <option value="PACKING">Đang đóng gói</option>
                  <option value="SHIPPED">Đang giao hàng</option>
                  <option value="COMPLETED">Hoàn thành</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Phương thức TT
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) =>
                      setPaymentMethod(e.target.value as typeof paymentMethod)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 font-semibold"
                  >
                    <option value="COD">COD</option>
                    <option value="BANK_TRANSFER">Chuyển khoản</option>
                    <option value="DEPOSIT_300K">Đặt cọc</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Trạng thái TT
                  </label>
                  <select
                    value={paymentStatus}
                    onChange={(e) =>
                      setPaymentStatus(e.target.value as typeof paymentStatus)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 font-semibold"
                  >
                    <option value="UNPAID">Chưa thanh toán</option>
                    <option value="DEPOSIT_PAID">Đã nhận cọc</option>
                    <option value="PAID">Đã TT 100%</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Phí vận chuyển (VND)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={5000}
                    value={shippingFee}
                    onChange={(e) =>
                      setShippingFee(
                        Math.max(0, parseInt(e.target.value || "0", 10))
                      )
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Chiết khấu / Giảm (VND)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={10000}
                    value={discountAmount}
                    onChange={(e) =>
                      setDiscountAmount(
                        Math.max(0, parseInt(e.target.value || "0", 10))
                      )
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Ghi chú đơn hàng
                </label>
                <textarea
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Ghi chú màu sắc, đóng gói, nhà xe..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
            </div>

            <div className="space-y-1.5 border-t border-slate-100 pt-3">
              <div className="flex justify-between text-slate-600">
                <span>
                  Tạm tính ({totalUnits} SP / {lines.length} SKU):
                </span>
                <span className="font-bold tabular-nums">
                  {formatVnd(subtotal)}
                </span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-rose-600">
                  <span>Giảm giá:</span>
                  <span className="font-bold tabular-nums">
                    -{formatVnd(discountAmount)}
                  </span>
                </div>
              )}
              {shippingFee > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Phí vận chuyển:</span>
                  <span className="font-bold tabular-nums">
                    +{formatVnd(shippingFee)}
                  </span>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-100 pt-2 text-sm font-bold text-teal-800">
                <span>Tổng thanh toán:</span>
                <span className="tabular-nums">{formatVnd(totalAmount)}</span>
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || lines.length === 0}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
            >
              <CheckCircle2 className="h-4 w-4" />
              {submitting ? "Đang tạo đơn..." : "Tạo đơn hàng ngay"}
            </button>
          </div>
        </aside>
      </div>

      {/* MODAL: NHẬP NHANH DANH SÁCH SẢN PHẨM TỪ VĂN BẢN */}
      {quickImportOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 backdrop-blur-xs sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setQuickImportOpen(false);
          }}
        >
          <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-xs shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 bg-violet-50/70 px-5 py-3.5">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
                  <ClipboardPaste className="h-4 w-4 text-violet-700" />
                  Nhập nhanh danh sách sản phẩm
                </h3>
                <p className="text-[11px] text-slate-600">
                  Dán danh sách sản phẩm khách gửi (hỗ trợ dạng{" "}
                  <code className="rounded bg-white px-1 font-mono text-violet-800">
                    1. [C002-KEM-L] Tên SP x 2 Cái = 90.000 ₫
                  </code>{" "}
                  hoặc{" "}
                  <code className="rounded bg-white px-1 font-mono text-violet-800">
                    C002-KEM-L x 2
                  </code>
                  )
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQuickImportOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              <textarea
                rows={7}
                autoFocus
                value={quickImportText}
                onChange={(e) => setQuickImportText(e.target.value)}
                placeholder={`1. [C002-KEM-L] Áo gile lông cừu tai gấu 3D (Kem - L) x 1 Cái = 45.000 ₫\n2. [C002-KEM-M] Áo gile lông cừu tai gấu 3D (Kem - M) x 2 Cái = 90.000 ₫\n3. [C004-BE-M] Áo lông cừu đắp hình gấu trắng lớn (Be - M) x 2 Cái = 94.000 ₫`}
                className="w-full rounded-xl border border-slate-300 bg-slate-50/50 p-3 font-mono text-xs leading-relaxed text-slate-900 focus:border-violet-600 focus:bg-white focus:outline-none"
              />

              {/* Live Parsed Preview */}
              {quickImportText.trim() && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                    <div className="flex flex-wrap items-center gap-2 font-bold">
                      <span className="text-emerald-700">
                        Khớp: {quickImportParsed.addable.length} mã ({quickImportParsed.totalAddableUnits} SP)
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="text-teal-800 tabular-nums">
                        Tạm tính: {formatVnd(quickImportParsed.totalAddableAmount)}
                      </span>
                      {quickImportParsed.unmatched.length > 0 && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="text-rose-600">
                            Lỗi/Không khớp: {quickImportParsed.unmatched.length} dòng
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {quickImportParsed.matched.length > 0 && (
                    <div className="max-h-52 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-emerald-200 bg-white">
                      {quickImportParsed.matched.map((m) => (
                        <div
                          key={m.variant.id}
                          className={`flex items-center justify-between gap-2 px-3 py-2 ${
                            m.outOfStock ? "bg-rose-50/60" : ""
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-[11px] font-bold text-teal-800">
                                {m.variant.sku}
                              </span>
                              <span className="truncate font-bold text-slate-900">
                                {m.variant.productName}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {m.variant.variantName} · {formatVnd(m.variant.wholesalePrice)} · Tồn:{" "}
                              <strong
                                className={
                                  m.outOfStock ? "text-rose-600" : "text-emerald-700"
                                }
                              >
                                {m.variant.stockQty}
                              </strong>
                              {m.trimmedByStock && (
                                <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                  Đặt {m.requestedQty} → giảm còn {m.clampedQty} theo tồn kho
                                </span>
                              )}
                              {m.outOfStock && (
                                <span className="ml-1.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                                  Hết hàng (bỏ qua)
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="shrink-0 text-right tabular-nums">
                            <span
                              className={`rounded-lg px-2 py-0.5 font-extrabold ${
                                m.outOfStock
                                  ? "bg-rose-100 text-rose-700"
                                  : "bg-emerald-100 text-emerald-800"
                              }`}
                            >
                              ×{m.clampedQty}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {quickImportParsed.unmatched.length > 0 && (
                    <div className="max-h-32 space-y-1 overflow-y-auto rounded-xl border border-rose-200 bg-rose-50/70 p-2.5 text-[11px] text-rose-800">
                      <div className="font-bold">Dòng chưa khớp:</div>
                      {quickImportParsed.unmatched.map((u, i) => (
                        <div key={i} className="truncate">
                          • <strong>{u.reason}</strong>: <span className="font-mono">{u.line}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {lines.length > 0 && (
                <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-[11px] font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={quickImportReplace}
                    onChange={(e) => setQuickImportReplace(e.target.checked)}
                  />
                  Thay thế toàn bộ {lines.length} dòng sản phẩm đang có trong đơn (bỏ tích để cộng thêm)
                </label>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3">
              <button
                type="button"
                onClick={() => setQuickImportText("")}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-bold text-slate-600 hover:bg-slate-100"
              >
                Xóa trắng
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setQuickImportOpen(false)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 font-bold text-slate-600 hover:bg-slate-100"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  disabled={quickImportParsed.addable.length === 0}
                  onClick={handleConfirmQuickImport}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-violet-700 px-4 py-2 font-bold text-white shadow-xs hover:bg-violet-800 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Xác nhận thêm {quickImportParsed.addable.length} mã ({quickImportParsed.totalAddableUnits} SP)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}
