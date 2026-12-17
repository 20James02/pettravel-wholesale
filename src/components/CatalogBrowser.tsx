"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  LayoutGrid,
  Table2,
  SlidersHorizontal,
  X,
  Lock,
  Minus,
  Plus,
  Check,
  ShoppingCart,
  Zap,
  Flame,
  Layers,
  ChevronDown,
  Images,
  Palette,
} from "lucide-react";
import type {
  CatalogProductDTO,
  CatalogResponseDTO,
  CatalogVariantDTO,
} from "@/types/wholesale";
import { useCartStore } from "@/store/cart-store";
import {
  cleanDimensionText,
  formatVnd,
  getEffectiveUnitPrice,
  normalizeOrderQuantity,
} from "@/lib/text";
import { QuickViewDrawer } from "@/components/QuickViewDrawer";
import { QuickLeadModal } from "@/components/QuickLeadModal";
import { useI18n } from "@/components/I18nProvider";
import { subscribeInventoryUpdates } from "@/lib/inventory-sync";
import { trackAnalyticsEvent } from "@/lib/analytics-client";
import { firePixelEvent } from "@/components/MarketingPixels";

interface CatalogBrowserProps {
  initialData: CatalogResponseDTO;
}

const PAGE_SIZE = 36;

function getProductOptions(
  product: CatalogProductDTO,
  fallbackColor = "Standard"
) {
  const sizes: string[] = [];
  const colors: string[] = [];
  for (const v of product.variants) {
    const s = v.size || v.variantName;
    if (!sizes.includes(s)) sizes.push(s);
    const c = v.color || fallbackColor;
    if (!colors.includes(c)) colors.push(c);
  }
  return { sizes, colors };
}

export function CatalogBrowser({ initialData }: CatalogBrowserProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { dict, ui, locale, tCategory, formatUsd } = useI18n();
  const {
    items: cartItems,
    addItem,
    addManyItems,
    updateQuantity,
    openCart,
    mergeTarget,
    clearMergeTarget,
  } = useCartStore();
  const cartQtyByVariant = useMemo(() => {
    const map = new Map<string, number>();
    for (const it of cartItems) {
      map.set(it.variantId, (map.get(it.variantId) || 0) + it.quantity);
    }
    return map;
  }, [cartItems]);

  const [viewMode, setViewMode] = useState<"table" | "grid">("table");
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [quickViewProduct, setQuickViewProduct] =
    useState<CatalogProductDTO | null>(null);
  const [quickLeadOpen, setQuickLeadOpen] = useState(false);
  const [flippingCardId, setFlippingCardId] = useState<string | null>(null);
  const [inlineQty, setInlineQty] = useState<Record<string, number>>({});
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  const justAddedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleOpenMobileCard = (product: CatalogProductDTO) => {
    setFlippingCardId(product.id);
    setTimeout(() => {
      setQuickViewProduct(product);
      setFlippingCardId(null);
    }, 110);
  };

  // Sync localized productName/variantName/packUnit into persisted cart items whenever catalog locale data changes
  useEffect(() => {
    if (!initialData.products.length) return;
    const localizedMap: Record<
      string,
      { productName: string; variantName: string; packUnit: string }
    > = {};
    for (const p of initialData.products) {
      for (const v of p.variants) {
        localizedMap[v.id] = {
          productName: p.name,
          variantName: v.variantName,
          packUnit: v.packUnit,
        };
      }
    }
    useCartStore.getState().syncLocaleNames(localizedMap);
  }, [initialData.products]);

  const getMobileCardBadge = (product: CatalogProductDTO) => {
    const hasIncoming = product.variants.some((v) => v.stockStatus === "INCOMING");
    const isNew = product.tags.some((t) => t.toLowerCase() === "new");
    const newTagFacet = initialData.facets.tags?.find(
      (t) => t.slug.toLowerCase() === "new"
    );
    if (product.totalStock <= 0) {
      if (hasIncoming) {
        return {
          label: ui.stockIncoming,
          cls: "bg-blue-600/85 text-white border-white/50",
        };
      }
      return {
        label: ui.stockOut,
        cls: "bg-rose-600/85 text-white border-white/50",
      };
    }
    if (product.totalStock < 15) {
      return {
        label: ui.stockLow,
        cls: "bg-amber-500/90 text-white border-white/50",
      };
    }
    if (isNew) {
      return {
        label: newTagFacet?.name || (locale === "vi" ? "Mới về" : "New"),
        cls: "bg-sky-600/85 text-white border-white/50",
      };
    }
    if (hasIncoming) {
      return {
        label: ui.stockIncoming,
        cls: "bg-blue-600/85 text-white border-white/50",
      };
    }
    return {
      label: ui.stockReady,
      cls: "bg-emerald-600/85 text-white border-white/50",
    };
  };

  // Locale-invariant selected variantId per product (preserves chosen SKU across language switches)
  const [selectedVariantById, setSelectedVariantById] = useState<
    Record<string, string>
  >({});
  const fallbackColorLabel = ui.variantStep;

  const activeQ = searchParams.get("q") || "";
  const activeCategory = searchParams.get("category") || "";
  const activeStock = searchParams.get("stock") || "";
  const activeTag = searchParams.get("tag") || "";
  const activeSort = searchParams.get("sort") || "relevance";

  // Track search queries (debounced + deduplicated) for Search Intelligence analytics
  const lastTrackedSearchRef = useRef<string>("");
  useEffect(() => {
    const q = activeQ.trim().toLowerCase();
    // Skip facet-filtered searches so category/stock filters never pollute zeroResultSearches
    if (q.length < 2 || activeCategory || activeStock || activeTag) return;
    if (lastTrackedSearchRef.current === q) {
      return;
    }
    const timer = setTimeout(() => {
      lastTrackedSearchRef.current = q;
      trackAnalyticsEvent({
        eventType: "SEARCH",
        path: window.location.pathname,
        searchQuery: q,
        resultCount: initialData.products.length,
      });
    }, 650);
    return () => clearTimeout(timer);
  }, [activeQ, activeCategory, activeStock, activeTag, initialData.products.length]);

  const activeFilterCount = [activeCategory, activeStock, activeTag].filter(
    Boolean
  ).length;
  const hasFilters = Boolean(activeQ || activeFilterCount > 0);

  const updateFilter = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams.toString());
    if (!value) {
      next.delete(key);
    } else {
      next.set(key, value);
    }
    setVisibleCount(PAGE_SIZE);
    const isCategoryRoute = pathname.startsWith("/danh-muc/");
    const targetPath = isCategoryRoute && key !== "category" ? pathname : "/";
    if (isCategoryRoute && key === "category") {
      next.delete("category");
      if (value) {
        const qs = next.toString();
        router.push(qs ? `/danh-muc/${encodeURIComponent(value)}?${qs}` : `/danh-muc/${encodeURIComponent(value)}`);
        return;
      }
    }
    const qs = next.toString();
    router.push(qs ? `${targetPath}?${qs}` : targetPath);
  };

  const clearAllFilters = () => {
    setVisibleCount(PAGE_SIZE);
    router.push(pathname.startsWith("/danh-muc/") ? pathname : "/");
  };

  const getActiveVariant = (product: CatalogProductDTO): CatalogVariantDTO => {
    const chosenId = selectedVariantById[product.id];
    if (chosenId) {
      const exact = product.variants.find((v) => v.id === chosenId);
      if (exact) return exact;
    }
    // Prefer first in-stock variant by default
    return (
      product.variants.find((v) => v.stockQty > 0) || product.variants[0]
    );
  };

  const setProductSelection = (
    product: CatalogProductDTO,
    nextSize?: string,
    nextColor?: string
  ) => {
    const current = getActiveVariant(product);
    const size = nextSize ?? (current.size || current.variantName);
    const color = nextColor ?? (current.color || fallbackColorLabel);
    const exact =
      product.variants.find(
        (v) =>
          (v.size || v.variantName) === size &&
          (v.color || fallbackColorLabel) === color
      ) ||
      (nextSize
        ? product.variants.find((v) => (v.size || v.variantName) === nextSize)
        : undefined) ||
      (nextColor
        ? product.variants.find(
            (v) => (v.color || fallbackColorLabel) === nextColor
          )
        : undefined) ||
      current;
    if (exact) {
      setSelectedVariantById((prev) => ({ ...prev, [product.id]: exact.id }));
    }
  };

  // Real-time inventory & wholesale price sync from /api/products/live-stock
  const [liveStockMap, setLiveStockMap] = useState<
    Record<
      string,
      {
        stockQty: number;
        stockStatus: string;
        wholesalePrice?: number;
        imageUrl?: string;
      }
    >
  >({});

  useEffect(() => {
    let active = true;
    const syncLiveStock = async () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      try {
        const res = await fetch("/api/products/live-stock", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (active && data?.variants) {
          setLiveStockMap(data.variants);
          useCartStore.getState().syncLiveStock(data.variants);
        }
      } catch {
        // Silent retry on next interval
      }
    };

    // Instant cross-tab sync when Admin updates inventory in another tab
    const unsubBroadcast = subscribeInventoryUpdates((variants) => {
      if (!active) return;
      if (variants) {
        setLiveStockMap((prev) => ({ ...prev, ...variants }));
        useCartStore.getState().syncLiveStock(variants);
      } else {
        syncLiveStock();
      }
    });

    if (!initialData.isAuthenticated) {
      return () => {
        active = false;
        unsubBroadcast();
      };
    }

    const interval = setInterval(syncLiveStock, 30_000);
    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        syncLiveStock();
      }
    };
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);

    return () => {
      active = false;
      unsubBroadcast();
      clearInterval(interval);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
    };
  }, []);

  const liveProducts = useMemo(() => {
    if (Object.keys(liveStockMap).length === 0) return initialData.products;
    return initialData.products.map((p) => {
      let changed = false;
      const nextVariants = p.variants.map((v) => {
        const live = liveStockMap[v.id];
        if (!live) return v;
        const nextPrice =
          initialData.isAuthenticated && live.wholesalePrice !== undefined
            ? live.wholesalePrice
            : v.wholesalePrice;
        const nextImg =
          initialData.isAuthenticated && live.imageUrl
            ? live.imageUrl
            : v.imageUrl;
        if (
          live.stockQty === v.stockQty &&
          live.stockStatus === v.stockStatus &&
          nextPrice === v.wholesalePrice &&
          nextImg === v.imageUrl
        ) {
          return v;
        }
        changed = true;
        return {
          ...v,
          stockQty: live.stockQty,
          stockStatus: live.stockStatus as CatalogVariantDTO["stockStatus"],
          wholesalePrice: nextPrice,
          imageUrl: nextImg,
        };
      });
      if (!changed) return p;
      const totalStock = nextVariants.reduce((sum, v) => sum + v.stockQty, 0);
      return { ...p, variants: nextVariants, totalStock };
    });
  }, [initialData.products, initialData.isAuthenticated, liveStockMap]);

  const visibleProducts = useMemo(
    () => liveProducts.slice(0, visibleCount),
    [liveProducts, visibleCount]
  );

  const totalVariantCount = useMemo(
    () => liveProducts.reduce((sum, p) => sum + p.variants.length, 0),
    [liveProducts]
  );

  const activeQuickViewProduct = useMemo(() => {
    if (!quickViewProduct) return null;
    return liveProducts.find((p) => p.id === quickViewProduct.id) || quickViewProduct;
  }, [liveProducts, quickViewProduct]);

  const pendingBulkEntries = useMemo(() => {
    const entries: Array<{
      product: CatalogProductDTO;
      variant: CatalogVariantDTO;
      qty: number;
    }> = [];
    for (const product of liveProducts) {
      for (const variant of product.variants) {
        const qty = inlineQty[variant.id] || 0;
        if (qty > 0) entries.push({ product, variant, qty });
      }
    }
    return entries;
  }, [liveProducts, inlineQty]);

  const handleAddSingleVariant = (
    product: CatalogProductDTO,
    variant: CatalogVariantDTO,
    customQty?: number
  ) => {
    if (variant.wholesalePrice === null || variant.stockQty <= 0) return;
    const typed = inlineQty[variant.id] || 0;
    const targetQty =
      customQty && customQty > 0
        ? customQty
        : typed > 0
          ? typed
          : variant.moq;
    if (targetQty <= 0) return;

    addItem(
      {
        variantId: variant.id,
        productId: product.id,
        productName: product.name,
        variantName: variant.variantName,
        sku: variant.sku,
        imageUrl: variant.imageUrl || product.imageUrl,
        packUnit: variant.packUnit,
        packSize: variant.packSize,
        moq: variant.moq,
        basePrice: variant.wholesalePrice,
        tierPrices: variant.tierPrices,
        stockQty: variant.stockQty,
      },
      targetQty
    );

    setJustAddedId(variant.id);
    if (justAddedTimerRef.current) {
      clearTimeout(justAddedTimerRef.current);
    }
    justAddedTimerRef.current = setTimeout(() => {
      setJustAddedId(null);
      justAddedTimerRef.current = null;
    }, 900);

    trackAnalyticsEvent({
      eventType: "ADD_TO_CART",
      productId: product.id,
      productCode: product.code,
      sku: variant.sku,
      value: targetQty,
    });
    firePixelEvent("AddToCart", {
      content_ids: [variant.sku],
      content_name: product.name,
      content_type: "product",
      value: (variant.wholesalePrice ?? 0) * targetQty,
      currency: "VND",
    });
    setInlineQty((prev) => {
      if (!(variant.id in prev)) return prev;
      const next = { ...prev };
      delete next[variant.id];
      return next;
    });
  };

  const handleAddAllPending = () => {
    if (pendingBulkEntries.length === 0) return;
    addManyItems(
      pendingBulkEntries
        .filter((e) => e.variant.wholesalePrice !== null)
        .map(({ product, variant, qty }) => ({
          item: {
            variantId: variant.id,
            productId: product.id,
            productName: product.name,
            variantName: variant.variantName,
            sku: variant.sku,
            imageUrl: variant.imageUrl || product.imageUrl,
            packUnit: variant.packUnit,
            packSize: variant.packSize,
            moq: variant.moq,
            basePrice: variant.wholesalePrice ?? 0,
            tierPrices: variant.tierPrices,
            stockQty: variant.stockQty,
          },
          qty,
        }))
    );
    setInlineQty({});
    openCart();
  };

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Active Merge-Into-Order Mode Banner */}
      {initialData.isAuthenticated && mergeTarget && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-teal-300 bg-teal-50/90 px-4 py-3 sm:px-5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white">
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-teal-950 sm:text-sm">
                {locale === "vi"
                  ? `Đang chọn thêm hàng để gộp vào đơn ${mergeTarget.orderCode}`
                  : `Selecting additional items to merge into ${mergeTarget.orderCode}`}
              </p>
              <p className="mt-0.5 text-[11px] text-teal-800">
                {locale === "vi"
                  ? "Thêm sản phẩm vào giỏ rồi bấm Đi gộp ngay — không giới hạn giá trị tối thiểu."
                  : "Add products to cart then proceed to merge — no minimum order required."}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/checkout"
              className="inline-flex min-h-[38px] items-center rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-800"
            >
              {locale === "vi" ? "Đi gộp ngay" : "Proceed to Merge"}
            </Link>
            <button
              type="button"
              onClick={clearMergeTarget}
              className="inline-flex min-h-[38px] items-center rounded-xl border border-teal-300 bg-white px-3 py-2 text-xs font-bold text-teal-800 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
            >
              {locale === "vi" ? "Hủy chế độ gộp" : "Cancel Merge"}
            </button>
          </div>
        </div>
      )}

      {/* Guest Notice Banner */}
      {!initialData.isAuthenticated && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 sm:px-5">
          <div className="flex items-start gap-3 sm:items-center">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
              <Lock className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-amber-950 sm:text-sm">
                {dict.catalog.guestBannerTitle}
              </p>
              {process.env.NODE_ENV !== "production" ? (
                <p className="mt-0.5 text-[11px] text-amber-900 sm:text-xs">
                  {dict.catalog.guestBannerDemo}:{" "}
                  <code className="rounded bg-amber-100 px-1 font-mono font-semibold">
                    0909123456
                  </code>{" "}
                  /{" "}
                  <code className="rounded bg-amber-100 px-1 font-mono font-semibold">
                    123456
                  </code>
                </p>
              ) : (
                <p className="mt-0.5 text-[11px] text-amber-900 sm:text-xs">
                  {ui.guestBannerSub}
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setQuickLeadOpen(true)}
              className="inline-flex min-h-[40px] items-center rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-teal-800"
            >
              {ui.register30s}
            </button>
            <Link
              href="/login"
              className="inline-flex min-h-[40px] items-center rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              {dict.catalog.loginToSeePrice}
            </Link>
          </div>
        </div>
      )}

      {/* ================= STICKY MOBILE FILTER BAR (< lg) ================= */}
      <div className="sticky top-[90px] z-30 -mx-3 border-b border-slate-200/80 bg-slate-50/95 px-3 py-2 shadow-[0_4px_12px_-6px_rgba(15,23,42,0.12)] backdrop-blur-md lg:hidden">
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pr-2 pb-1">
          <button
            type="button"
            onClick={() => setMobileFilterOpen(true)}
            className={`inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-bold transition-colors ${
              activeFilterCount > 0
                ? "border-teal-700 bg-teal-50 text-teal-800"
                : "border-slate-200 bg-white text-slate-700"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {ui.filterBtn}
            {activeFilterCount > 0 && (
              <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-teal-700 px-1 text-[10px] text-white">
                {activeFilterCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => updateFilter("category", "")}
            className={`min-h-[34px] shrink-0 rounded-xl border px-3 text-[11px] font-bold transition-colors ${
              !activeCategory
                ? "border-teal-700 bg-teal-700 text-white shadow-xs"
                : "border-slate-200 bg-white text-slate-700"
            }`}
          >
            {dict.catalog.all} ({initialData.total})
          </button>

          {initialData.facets.categories.map((cat) => {
            const active = activeCategory === cat.slug;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => updateFilter("category", active ? "" : cat.slug)}
                className={`min-h-[34px] shrink-0 rounded-xl border px-3 text-[11px] font-semibold transition-colors ${
                  active
                    ? "border-teal-700 bg-teal-700 text-white shadow-xs"
                    : "border-slate-200 bg-white text-slate-700"
                }`}
              >
                {tCategory(cat.slug, cat.name)}{" "}
                <span className={active ? "text-teal-100" : "text-slate-400"}>
                  ({cat.count})
                </span>
              </button>
            );
          })}
        </div>

        {/* Mobile Quick Tag & Stock Filter Strip */}
        <div className="no-scrollbar mt-1 flex items-center gap-1.5 overflow-x-auto">
          {hasFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-bold text-rose-700"
            >
              <X className="h-3 w-3" />
              {ui.clearFiltersBtn}
            </button>
          )}
          {(initialData.facets.tags || []).map((tag) => {
            const active = activeTag.toLowerCase() === tag.slug.toLowerCase();
            return (
              <button
                key={tag.id}
                type="button"
                onClick={() => updateFilter("tag", active ? "" : tag.slug)}
                className={`min-h-[28px] shrink-0 rounded-full border px-2.5 text-[11px] font-bold transition-colors ${
                  active
                    ? "border-slate-900 bg-slate-900 text-white shadow-2xs"
                    : "border-slate-200 bg-white/90 text-slate-700"
                }`}
              >
                #{tag.name}
                {tag.count > 0 ? ` (${tag.count})` : ""}
              </button>
            );
          })}
          {[
            { val: "in_stock", label: ui.stockReady },
            { val: "low_stock", label: ui.stockLow },
            { val: "incoming", label: ui.stockIncoming },
            { val: "out_of_stock", label: ui.stockOut },
          ].map((st) => {
            const active = activeStock === st.val;
            return (
              <button
                key={st.val}
                type="button"
                onClick={() => updateFilter("stock", active ? "" : st.val)}
                className={`min-h-[28px] shrink-0 rounded-full border px-2.5 text-[11px] font-bold transition-colors ${
                  active
                    ? "border-teal-700 bg-teal-50 text-teal-800"
                    : "border-slate-200 bg-slate-50 text-slate-600"
                }`}
              >
                {st.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        {/* ================= DESKTOP LEFT SIDEBAR ================= */}
        <aside className="hidden w-56 shrink-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-3.5 lg:sticky lg:top-[64px] lg:block lg:max-h-[calc(100dvh-5rem)] lg:overflow-y-auto xl:w-60 xl:p-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700">
              <SlidersHorizontal className="h-3.5 w-3.5 text-teal-700" />
              {dict.catalog.filterTitle}
            </h2>
            {hasFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="text-xs font-semibold text-teal-700 hover:underline"
              >
                {dict.catalog.reset}
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(initialData.facets.tags?.length
              ? initialData.facets.tags
              : [
                  {
                    id: "new",
                    slug: "new",
                    name: locale === "vi" ? "Mới về" : "New",
                    color: "blue",
                    count: 0,
                  },
                  { id: "bestseller", slug: "bestseller", name: dict.catalog.bestseller, color: "amber", count: 0 },
                  { id: "multisize", slug: "multisize", name: dict.catalog.multiSize, color: "teal", count: 0 },
                ]
            ).map((t) => {
              const active = activeTag.toLowerCase() === t.slug.toLowerCase();
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => updateFilter("tag", active ? "" : t.slug)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? "border-teal-700 bg-teal-50 text-teal-800"
                      : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                  }`}
                >
                  <Flame className="h-3 w-3 text-teal-600" />
                  {t.name}
                  {t.count > 0 && (
                    <span className="text-[10px] text-slate-400">({t.count})</span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="border-t border-slate-100 pt-3">
            <h3 className="mb-2 text-xs font-bold text-slate-900">
              {dict.catalog.productCategories}
            </h3>
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => updateFilter("category", "")}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                  !activeCategory
                    ? "bg-teal-50 font-bold text-teal-800"
                    : "text-slate-700 hover:bg-slate-50"
                }`}
              >
                <span>{dict.catalog.allCategories}</span>
              </button>
              {initialData.facets.categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() =>
                    updateFilter(
                      "category",
                      activeCategory === cat.slug ? "" : cat.slug
                    )
                  }
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                    activeCategory === cat.slug
                      ? "bg-teal-50 font-bold text-teal-800"
                      : "text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <span className="truncate">{tCategory(cat.slug, cat.name)}</span>
                  <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-slate-600">
                    {cat.count}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-100 pt-3">
            <h3 className="mb-2 text-xs font-bold text-slate-900">
              {dict.catalog.stockStatus}
            </h3>
            <div className="space-y-1">
              {[
                { val: "", label: dict.catalog.all },
                { val: "in_stock", label: dict.catalog.inStockOnly },
                { val: "low_stock", label: ui.stockLow },
                { val: "incoming", label: dict.catalog.incoming },
                { val: "out_of_stock", label: dict.catalog.outOfStock },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => updateFilter("stock", opt.val)}
                  className={`flex w-full items-center rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                    activeStock === opt.val
                      ? "bg-teal-50 font-bold text-teal-800"
                      : "text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl bg-slate-900 p-3.5 text-white">
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-400">
              <Zap className="h-3.5 w-3.5" />
              {dict.catalog.quickOrderCardTitle}
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
              {dict.catalog.quickOrderCardDesc}
            </p>
            <Link
              href="/quick-order"
              className="mt-2.5 block rounded-lg bg-teal-600 px-3 py-2 text-center text-xs font-bold text-white hover:bg-teal-500"
            >
              {dict.catalog.openQuickOrder}
            </Link>
          </div>
        </aside>

        {/* ================= MAIN CONTENT ================= */}
        <section className="min-w-0 flex-1 space-y-3">
          {/* Toolbar (Desktop & Tablet — sticky while scrolling, hidden on compact Mobile 6-card browse) */}
          <div className="hidden flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white/95 px-3.5 py-2.5 shadow-2xs backdrop-blur-md sm:px-4 sm:py-3 md:sticky md:top-[60px] md:z-20 md:flex">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-slate-900">
                {initialData.total} {dict.catalog.modelsCount}
              </span>
              <span className="text-xs text-slate-500">
                ({totalVariantCount} {dict.catalog.variantsCount})
              </span>
              {activeQ && (
                <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-800">
                  &ldquo;{activeQ}&rdquo;
                  <button
                    type="button"
                    aria-label={ui.clearQty}
                    onClick={() => updateFilter("q", "")}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <select
                aria-label="Sắp xếp sản phẩm"
                value={activeSort}
                onChange={(e) => updateFilter("sort", e.target.value)}
                className="min-h-[38px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 focus:border-teal-600 focus:outline-none"
              >
                <option value="relevance">{dict.catalog.sortDefault}</option>
                {initialData.isAuthenticated && (
                  <>
                    <option value="price_asc">{dict.catalog.sortPriceAsc}</option>
                    <option value="price_desc">{dict.catalog.sortPriceDesc}</option>
                  </>
                )}
                <option value="stock_desc">{dict.catalog.sortStockDesc}</option>
              </select>

              <div className="hidden rounded-lg border border-slate-200 bg-slate-50 p-0.5 md:flex">
                <button
                  type="button"
                  onClick={() => setViewMode("table")}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    viewMode === "table"
                      ? "bg-white text-teal-800 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Table2 className="h-3.5 w-3.5" />
                  {dict.catalog.tableView}
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    viewMode === "grid"
                      ? "bg-white text-teal-800 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  {dict.catalog.gridView}
                </button>
              </div>
            </div>
          </div>

          {/* Floating Bulk Add Bar */}
          {initialData.isAuthenticated && pendingBulkEntries.length > 0 && (
            <div className="sticky top-[68px] z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-700 px-4 py-2.5 text-white shadow-lg">
              <div className="text-xs font-medium">
                {ui.selectedLabel}:{" "}
                <strong className="font-bold">
                  {pendingBulkEntries.length} {ui.variantsUnit}
                </strong>{" "}
                ({pendingBulkEntries.reduce((sum, e) => sum + e.qty, 0)}{" "}
                {ui.pcsUnit})
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setInlineQty({})}
                  className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-teal-100 hover:bg-teal-600"
                >
                  {dict.catalog.cancel}
                </button>
                <button
                  type="button"
                  onClick={handleAddAllPending}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-1.5 text-xs font-bold text-teal-800 shadow-xs hover:bg-teal-50"
                >
                  <ShoppingCart className="h-3.5 w-3.5" />
                  {ui.addAllToCart}
                </button>
              </div>
            </div>
          )}

          {initialData.products.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center">
              <p className="text-sm font-bold text-slate-800">
                {dict.catalog.emptyTitle}
              </p>
              <button
                type="button"
                onClick={clearAllFilters}
                className="mt-4 min-h-[44px] rounded-xl bg-teal-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-teal-800"
              >
                {dict.catalog.viewFullCatalog}
              </button>
            </div>
          ) : (
            <>
              {/* ================= MOBILE 6-CARD LIQUID GLASS VISUAL GRID (< md) ================= */}
              <div className="grid grid-cols-2 gap-2.5 md:hidden">
                {visibleProducts.map((product) => {
                  const activeVar = getActiveVariant(product);
                  const badge = getMobileCardBadge(product);
                  const isFlipping = flippingCardId === product.id;

                  return (
                    <Link
                      key={product.id}
                      href={`/san-pham/${product.slug}`}
                      onClick={(e) => {
                        if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                          e.preventDefault();
                          handleOpenMobileCard(product);
                        }
                      }}
                      aria-label={`Xem chi tiết ${product.code} - ${product.name}`}
                      className={`liquid-glass-card group relative block aspect-square w-full overflow-hidden p-0 text-left focus:outline-none ${
                        isFlipping ? "animate-card-tap-flip" : ""
                      }`}
                    >
                      <img
                        src={activeVar.imageUrl || product.imageUrl}
                        alt={`${product.code} - ${product.name}`}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full rounded-[18px] bg-white object-cover transition-transform duration-300 group-active:scale-105"
                      />

                      {/* Top-Left: Status / Tag Pill (Liquid Glass) */}
                      <span
                        className={`liquid-glass-pill absolute left-2 top-2 z-10 rounded-full border px-2 py-0.5 text-[10px] font-extrabold leading-tight tracking-tight ${badge.cls}`}
                      >
                        {badge.label}
                      </span>

                      {/* Top-Right: Product Code Pill (Liquid Glass) */}
                      <span className="liquid-glass-pill absolute right-2 top-2 z-10 rounded-full border border-white/45 bg-slate-900/75 px-2 py-0.5 font-mono text-[10px] font-extrabold leading-tight text-white">
                        {product.code}
                      </span>
                    </Link>
                  );
                })}
              </div>

              {/* ================= DESKTOP TABLE VIEW (1 row per product + Color/Size pickers) ================= */}
              {viewMode === "table" ? (
                <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs md:block">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-600">
                        <tr>
                          <th className="whitespace-nowrap px-3 py-2.5">{dict.catalog.colProduct}</th>
                          <th className="whitespace-nowrap px-2.5 py-2.5">{dict.catalog.colVariant}</th>
                          <th className="whitespace-nowrap px-2.5 py-2.5">{dict.catalog.colPrice}</th>
                          <th className="whitespace-nowrap px-2.5 py-2.5 text-right">{dict.catalog.colStock}</th>
                          <th className="whitespace-nowrap px-3 py-2.5 text-right">{dict.catalog.colQuickAdd}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {visibleProducts.map((product) => {
                          const activeVar = getActiveVariant(product);
                          const { sizes, colors } = getProductOptions(
                            product,
                            fallbackColorLabel
                          );
                          const typedQty = inlineQty[activeVar.id] || 0;
                          const outOfStock = activeVar.stockQty <= 0;
                          const isJustAdded = justAddedId === activeVar.id;
                          const effectivePrice =
                            activeVar.wholesalePrice !== null
                              ? getEffectiveUnitPrice(
                                  activeVar.wholesalePrice,
                                  activeVar.tierPrices,
                                  typedQty > 0 ? typedQty : activeVar.moq
                                )
                              : null;

                          return (
                            <tr
                              key={product.id}
                              className={`transition-colors ${
                                typedQty > 0
                                  ? "bg-teal-50/40"
                                  : "hover:bg-slate-50/80"
                              }`}
                            >
                              <td className="px-3 py-2.5">
                                <div className="flex items-center gap-2.5">
                                  <Link
                                    href={`/san-pham/${product.slug}`}
                                    onClick={(e) => {
                                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                                        e.preventDefault();
                                        setQuickViewProduct(product);
                                      }
                                    }}
                                    className="relative shrink-0"
                                    aria-label={`Xem ảnh ${product.name}`}
                                  >
                                    <img
                                      src={activeVar.imageUrl || product.imageUrl}
                                      alt={`${product.name} - ${activeVar.variantName}`}
                                      loading="lazy"
                                      decoding="async"
                                      className="h-11 w-11 rounded-lg border border-slate-200 bg-slate-50 object-cover transition-transform hover:scale-105"
                                    />
                                  </Link>
                                  <div className="min-w-0 max-w-[165px] xl:max-w-[215px] 2xl:max-w-xs">
                                    <div className="flex flex-wrap items-center gap-1">
                                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-800">
                                        {product.code}
                                      </span>
                                      <span className="truncate text-[10px] font-semibold text-teal-700">
                                        {tCategory(product.category.slug, product.category.name)}
                                      </span>
                                      {product.images.length > 1 && (
                                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                          {product.images.length} {ui.photosUnit}
                                        </span>
                                      )}
                                    </div>
                                    <Link
                                      href={`/san-pham/${product.slug}`}
                                      onClick={(e) => {
                                        if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                                          e.preventDefault();
                                          setQuickViewProduct(product);
                                        }
                                      }}
                                      className="mt-0.5 block truncate text-left text-xs font-bold text-slate-900 hover:text-teal-700"
                                    >
                                      {product.name}
                                    </Link>
                                    {cleanDimensionText(activeVar.dimensions) && (
                                      <div className="mt-0.5 truncate text-[10px] text-slate-500">
                                        {ui.dimLabel}: {cleanDimensionText(activeVar.dimensions)} · {ui.totalStockLabel}:{" "}
                                        {product.totalStock}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </td>

                              {/* Color & Size Pickers */}
                              <td className="px-2.5 py-2.5 align-middle">
                                <div className="flex flex-nowrap items-center gap-1">
                                  {sizes.length > 1 ? (
                                    <select
                                      aria-label={`Chọn kích thước ${product.code}`}
                                      value={
                                        activeVar.size || activeVar.variantName
                                      }
                                      onChange={(e) =>
                                        setProductSelection(
                                          product,
                                          e.target.value,
                                          undefined
                                        )
                                      }
                                      className="h-7 w-[72px] shrink-0 truncate rounded-lg border border-slate-200 bg-white px-1.5 text-xs font-semibold text-slate-800 focus:border-teal-600 focus:outline-none xl:w-[80px] 2xl:w-[88px]"
                                    >
                                      {sizes.map((sz) => (
                                        <option key={sz} value={sz}>
                                          {sz}
                                        </option>
                                      ))}
                                    </select>
                                  ) : (
                                    <span className="inline-flex h-7 w-[72px] shrink-0 items-center justify-center truncate rounded-md bg-slate-100 px-1.5 text-[11px] font-semibold text-slate-700 xl:w-[80px] 2xl:w-[88px]">
                                      {sizes[0]}
                                    </span>
                                  )}

                                  {colors.length > 1 && (
                                    <select
                                      aria-label={`Chọn màu sắc ${product.code}`}
                                      value={activeVar.color || fallbackColorLabel}
                                      onChange={(e) =>
                                        setProductSelection(
                                          product,
                                          undefined,
                                          e.target.value
                                        )
                                      }
                                      className="h-7 w-[104px] shrink-0 truncate rounded-lg border border-slate-200 bg-white px-1.5 text-xs font-semibold text-slate-800 focus:border-teal-600 focus:outline-none xl:w-[124px] 2xl:w-[140px]"
                                    >
                                      {colors.map((cl) => {
                                        const match = product.variants.find(
                                          (v) =>
                                            (v.size || v.variantName) ===
                                              (activeVar.size ||
                                                activeVar.variantName) &&
                                            (v.color || fallbackColorLabel) === cl
                                        );
                                        const qty = match?.stockQty ?? 0;
                                        return (
                                          <option key={cl} value={cl}>
                                            {cl} ({qty > 0 ? `${ui.leftPrefix} ${qty}` : ui.outOfStockShort})
                                          </option>
                                        );
                                      })}
                                    </select>
                                  )}

                                  {product.variants.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setQuickViewProduct(product)
                                      }
                                      className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-teal-200 bg-teal-50/70 px-1.5 text-[10.5px] font-bold text-teal-800 hover:bg-teal-100"
                                      title="Mở bảng chọn nhiều màu & size cùng lúc"
                                    >
                                      <Layers className="h-3 w-3 shrink-0" />
                                      {product.variants.length} {ui.typesUnit}
                                    </button>
                                  )}
                                </div>
                                <div className="mt-1 font-mono text-[10px] text-slate-400">
                                  SKU: {activeVar.sku}
                                </div>
                              </td>

                              <td className="whitespace-nowrap px-2.5 py-2.5 align-middle">
                                {initialData.isAuthenticated &&
                                effectivePrice !== null ? (
                                  <div>
                                    <div className="text-xs font-bold tabular-nums text-teal-700 xl:text-sm">
                                      {formatVnd(effectivePrice)}
                                      <span className="text-[10px] font-normal text-slate-500">
                                        /{activeVar.packUnit}
                                      </span>
                                    </div>
                                    {formatUsd(effectivePrice) && (
                                      <div className="text-[10px] font-semibold tabular-nums text-slate-500">
                                        {formatUsd(effectivePrice)}
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <Link
                                    href="/login"
                                    className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                                  >
                                    <Lock className="h-3 w-3" /> {dict.catalog.loginToSeePrice}
                                  </Link>
                                )}
                              </td>

                              <td className="whitespace-nowrap px-2.5 py-2.5 text-right align-middle tabular-nums">
                                {outOfStock ? (
                                  <span className="inline-block rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                                    {activeVar.stockStatus === "INCOMING"
                                      ? dict.catalog.incoming
                                      : dict.catalog.outOfStock}
                                  </span>
                                ) : (
                                  <span
                                    className={`inline-block rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                                      activeVar.stockQty < 10
                                        ? "bg-amber-50 text-amber-800"
                                        : "bg-emerald-50 text-emerald-700"
                                    }`}
                                  >
                                    {ui.inStockPrefix} {activeVar.stockQty}
                                  </span>
                                )}
                              </td>

                              <td className="whitespace-nowrap px-3 py-2.5 text-right align-middle">
                                {initialData.isAuthenticated ? (
                                  <div className="inline-flex items-center gap-1">
                                    <input
                                      type="number"
                                      min={0}
                                      max={activeVar.stockQty}
                                      step={activeVar.packSize}
                                      disabled={outOfStock}
                                      aria-label={`Số lượng cho ${activeVar.sku}`}
                                      placeholder={String(activeVar.moq)}
                                      value={typedQty === 0 ? "" : typedQty}
                                      onChange={(e) => {
                                        const val = Math.max(
                                          0,
                                          parseInt(e.target.value || "0", 10)
                                        );
                                        setInlineQty((prev) => ({
                                          ...prev,
                                          [activeVar.id]: Math.min(
                                            activeVar.stockQty,
                                            val
                                          ),
                                        }));
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter" && !outOfStock) {
                                          e.preventDefault();
                                          handleAddSingleVariant(
                                            product,
                                            activeVar
                                          );
                                        }
                                      }}
                                      onBlur={() => {
                                        if (typedQty > 0) {
                                          const norm = Math.min(
                                            activeVar.stockQty,
                                            normalizeOrderQuantity(
                                              typedQty,
                                              activeVar.moq,
                                              activeVar.packSize
                                            )
                                          );
                                          setInlineQty((prev) => ({
                                            ...prev,
                                            [activeVar.id]: norm,
                                          }));
                                        }
                                      }}
                                      className="h-8 w-12 rounded-lg border border-slate-200 px-1.5 text-right text-xs font-bold tabular-nums text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-teal-600 focus:outline-none disabled:bg-slate-100 xl:w-14"
                                    />
                                    <button
                                      type="button"
                                      disabled={outOfStock}
                                      onClick={() =>
                                        handleAddSingleVariant(
                                          product,
                                          activeVar
                                        )
                                      }
                                      title={isJustAdded ? dict.catalog.added : dict.catalog.add}
                                      className={`inline-flex h-8 min-w-[54px] items-center justify-center gap-1 whitespace-nowrap rounded-lg px-2 text-xs font-bold tabular-nums transition-colors disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 ${
                                        isJustAdded
                                          ? "bg-emerald-600 text-white"
                                          : "bg-teal-700 text-white hover:bg-teal-800"
                                      }`}
                                    >
                                      {isJustAdded ? (
                                        <Check className="h-3.5 w-3.5 shrink-0" />
                                      ) : (
                                        <Plus className="h-3.5 w-3.5 shrink-0" />
                                      )}
                                      <span>
                                        {isJustAdded
                                          ? (cartQtyByVariant.get(activeVar.id) || activeVar.moq)
                                          : typedQty > 0
                                            ? `${typedQty}`
                                            : `${activeVar.moq}`}
                                      </span>
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setQuickViewProduct(product)}
                                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-teal-600 hover:text-teal-700"
                                  >
                                    {dict.catalog.viewImages}
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                /* ================= DESKTOP COMPACT 5-COLUMN GRID VIEW (>= md) ================= */
                <div className="hidden grid-cols-3 gap-2.5 md:grid lg:grid-cols-5">
                  {visibleProducts.map((product) => {
                    const activeVar = getActiveVariant(product);
                    const { sizes, colors } = getProductOptions(
                      product,
                      fallbackColorLabel
                    );
                    const isJustAdded = justAddedId === activeVar.id;
                    const outOfStock = activeVar.stockQty <= 0;

                    return (
                      <article
                        key={product.id}
                        className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs transition-all hover:-translate-y-0.5 hover:border-teal-300 hover:shadow-md"
                      >
                        <Link
                          href={`/san-pham/${product.slug}`}
                          onClick={(e) => {
                            if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                              e.preventDefault();
                              setQuickViewProduct(product);
                            }
                          }}
                          className="relative block aspect-square w-full overflow-hidden border-b border-slate-100 bg-slate-50"
                        >
                          <img
                            src={activeVar.imageUrl || product.imageUrl}
                            alt={`${product.name} - ${activeVar.variantName}`}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover transition-transform duration-200 hover:scale-105"
                          />
                          <span className="absolute left-1.5 top-1.5 rounded bg-slate-900/80 px-1.5 py-0.5 font-mono text-[9px] font-bold text-white">
                            {product.code}
                          </span>
                          {(cartQtyByVariant.get(activeVar.id) || 0) > 0 && (
                            <span className="absolute bottom-1.5 left-1.5 rounded bg-teal-600/95 px-1.5 py-0.5 text-[9px] font-bold text-white shadow-xs">
                              {dict.nav.cart}: {cartQtyByVariant.get(activeVar.id)}
                            </span>
                          )}
                          <span
                            className={`absolute right-1.5 top-1.5 rounded-full px-1.5 py-0.5 text-[9px] font-bold shadow-xs ${
                              outOfStock
                                ? "bg-rose-600 text-white"
                                : activeVar.stockQty < 10
                                ? "bg-amber-500 text-white"
                                : "bg-emerald-600 text-white"
                            }`}
                          >
                            {outOfStock
                              ? ui.outOfStockShort
                              : `${ui.inStockPrefix} ${activeVar.stockQty}`}
                          </span>
                        </Link>

                        <div className="flex flex-1 flex-col p-2.5">
                          <div className="truncate text-[10px] font-semibold text-teal-700">
                            {tCategory(product.category.slug, product.category.name)}
                          </div>
                          <Link
                            href={`/san-pham/${product.slug}`}
                            onClick={(e) => {
                              if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                                e.preventDefault();
                                setQuickViewProduct(product);
                              }
                            }}
                            className="mt-0.5 line-clamp-2 text-left text-xs font-bold leading-snug text-slate-900 hover:text-teal-700"
                          >
                            {product.name}
                          </Link>

                          {sizes.length > 1 && (
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {sizes.slice(0, 4).map((sz) => (
                                <button
                                  key={sz}
                                  type="button"
                                  onClick={() =>
                                    setProductSelection(product, sz, undefined)
                                  }
                                  className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                                    (activeVar.size || activeVar.variantName) ===
                                    sz
                                      ? "border-teal-700 bg-teal-50 text-teal-800"
                                      : "border-slate-200 text-slate-600 hover:border-slate-300"
                                  }`}
                                >
                                  {sz}
                                </button>
                              ))}
                              {sizes.length > 4 && (
                                <button
                                  type="button"
                                  onClick={() => setQuickViewProduct(product)}
                                  className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 hover:text-teal-700"
                                >
                                  +{sizes.length - 4}
                                </button>
                              )}
                            </div>
                          )}

                          {colors.length > 1 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {colors.slice(0, 4).map((cl) => {
                                const match = product.variants.find(
                                  (v) =>
                                    (v.size || v.variantName) ===
                                      (activeVar.size ||
                                        activeVar.variantName) &&
                                    (v.color || fallbackColorLabel) === cl
                                );
                                const colorOut = (match?.stockQty ?? 0) <= 0;
                                return (
                                  <button
                                    key={cl}
                                    type="button"
                                    onClick={() =>
                                      setProductSelection(
                                        product,
                                        undefined,
                                        cl
                                      )
                                    }
                                    className={`rounded border px-1.5 py-0.5 text-[9px] font-medium ${
                                      (activeVar.color || fallbackColorLabel) === cl
                                        ? "border-slate-900 bg-slate-900 text-white"
                                        : colorOut
                                        ? "border-slate-200 bg-slate-50 text-slate-400 line-through"
                                        : "border-slate-200 text-slate-600 hover:border-slate-300"
                                    }`}
                                  >
                                    {cl}
                                  </button>
                                );
                              })}
                              {colors.length > 4 && (
                                <button
                                  type="button"
                                  onClick={() => setQuickViewProduct(product)}
                                  className="rounded border border-slate-200 px-1.5 py-0.5 text-[9px] font-semibold text-slate-500 hover:text-teal-700"
                                >
                                  +{colors.length - 4}
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="mt-auto flex items-center justify-between gap-1.5 border-t border-slate-100 bg-slate-50/70 px-2.5 py-2">
                          <div className="min-w-0">
                            {initialData.isAuthenticated &&
                            activeVar.wholesalePrice !== null ? (
                              <div>
                                <div className="truncate text-xs font-bold tabular-nums text-teal-700">
                                  {formatVnd(activeVar.wholesalePrice)}
                                </div>
                                {formatUsd(activeVar.wholesalePrice) && (
                                  <div className="truncate text-[10px] font-semibold tabular-nums text-slate-500">
                                    {formatUsd(activeVar.wholesalePrice)}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <Link
                                href="/login"
                                className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-800 hover:underline"
                              >
                                <Lock className="h-3 w-3" /> {ui.wholesalePriceCol}
                              </Link>
                            )}
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                            {product.variants.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setQuickViewProduct(product)}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-teal-600 hover:text-teal-700"
                                title="Đặt đủ màu / size"
                              >
                                <Layers className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {initialData.isAuthenticated && (
                              <button
                                type="button"
                                disabled={outOfStock}
                                onClick={() =>
                                  handleAddSingleVariant(
                                    product,
                                    activeVar,
                                    activeVar.moq
                                  )
                                }
                                className={`inline-flex h-7 items-center gap-0.5 rounded-lg px-2 text-[11px] font-bold text-white disabled:bg-slate-300 ${
                                  isJustAdded
                                    ? "bg-emerald-600"
                                    : "bg-teal-700 hover:bg-teal-800"
                                }`}
                              >
                                {isJustAdded ? (
                                  <>
                                    <Check className="h-3.5 w-3.5" />
                                    {(cartQtyByVariant.get(activeVar.id) || 0) > 0 && (
                                      <span className="tabular-nums">
                                        {cartQtyByVariant.get(activeVar.id)}
                                      </span>
                                    )}
                                  </>
                                ) : (
                                  <>
                                    <Plus className="h-3 w-3" />
                                    {activeVar.moq}
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}

              {visibleCount < initialData.products.length && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-6 py-2.5 text-xs font-bold text-slate-800 shadow-xs hover:border-teal-600 hover:text-teal-800"
                  >
                    <ChevronDown className="h-4 w-4" />
                    {ui.loadMoreProducts} ({visibleCount}/
                    {initialData.products.length})
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {/* ================= MOBILE FILTER BOTTOM SHEET (< lg) ================= */}
      <AnimatePresence>
        {mobileFilterOpen && (
          <div className="fixed inset-0 z-50 flex items-end lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 bg-slate-900/45 backdrop-blur-[2px]"
              onClick={() => setMobileFilterOpen(false)}
            />
            <motion.div
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", stiffness: 360, damping: 34 }}
              className="relative z-10 max-h-[85dvh] w-full overflow-y-auto overscroll-contain rounded-t-3xl bg-white p-5 shadow-2xl"
            >
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-sm font-bold text-slate-900">
                {ui.filterSheetTitle}
              </h2>
              <button
                type="button"
                aria-label={dict.catalog.cancel}
                onClick={() => setMobileFilterOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <h3 className="mb-2 text-xs font-bold text-slate-800">
                  {ui.tagFilterTitle}
                </h3>
                <div className="flex flex-wrap gap-2">
                  {(initialData.facets.tags || []).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        updateFilter(
                          "tag",
                          activeTag.toLowerCase() === t.slug.toLowerCase()
                            ? ""
                            : t.slug
                        );
                        setMobileFilterOpen(false);
                      }}
                      className={`min-h-[38px] rounded-xl border px-3 text-xs font-semibold ${
                        activeTag.toLowerCase() === t.slug.toLowerCase()
                          ? "border-teal-700 bg-teal-50 text-teal-800"
                          : "border-slate-200 text-slate-700"
                      }`}
                    >
                      #{t.name} {t.count > 0 ? `(${t.count})` : ""}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-xs font-bold text-slate-800">
                  {ui.stockStatusTitle}
                </h3>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { val: "", label: ui.stockAll },
                    { val: "in_stock", label: ui.stockReady },
                    { val: "low_stock", label: ui.stockLow },
                    { val: "incoming", label: ui.stockIncoming },
                    { val: "out_of_stock", label: ui.stockOut },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => {
                        updateFilter("stock", opt.val);
                        setMobileFilterOpen(false);
                      }}
                      className={`min-h-[40px] rounded-xl border px-2 text-xs font-semibold ${
                        activeStock === opt.val
                          ? "border-teal-700 bg-teal-50 text-teal-800"
                          : "border-slate-200 text-slate-700"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                {hasFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      clearAllFilters();
                      setMobileFilterOpen(false);
                    }}
                    className="min-h-[44px] flex-1 rounded-xl border border-slate-200 text-xs font-bold text-slate-700"
                  >
                    {ui.clearFiltersBtn}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMobileFilterOpen(false)}
                  className="min-h-[44px] flex-1 rounded-xl bg-teal-700 text-xs font-bold text-white"
                >
                  {ui.showProductsBtn} ({initialData.total})
                </button>
              </div>
            </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Quick View Color x Size Matrix Drawer */}
      <QuickViewDrawer
        product={activeQuickViewProduct}
        isAuthenticated={initialData.isAuthenticated}
        onClose={() => setQuickViewProduct(null)}
      />
      <QuickLeadModal
        open={quickLeadOpen}
        onClose={() => setQuickLeadOpen(false)}
      />
    </div>
  );
}
