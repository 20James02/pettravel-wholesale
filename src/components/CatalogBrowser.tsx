"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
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
import { useI18n } from "@/components/I18nProvider";
import { subscribeInventoryUpdates } from "@/lib/inventory-sync";

interface CatalogBrowserProps {
  initialData: CatalogResponseDTO;
}

const PAGE_SIZE = 36;

function getProductOptions(product: CatalogProductDTO) {
  const sizes: string[] = [];
  const colors: string[] = [];
  for (const v of product.variants) {
    const s = v.size || v.variantName;
    if (!sizes.includes(s)) sizes.push(s);
    const c = v.color || "Mặc định";
    if (!colors.includes(c)) colors.push(c);
  }
  return { sizes, colors };
}

export function CatalogBrowser({ initialData }: CatalogBrowserProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { dict, tCategory } = useI18n();
  const { items: cartItems, addItem, addManyItems, updateQuantity, openCart } =
    useCartStore();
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
  const [inlineQty, setInlineQty] = useState<Record<string, number>>({});
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  // Selected (size, color) per product
  const [selectedChoice, setSelectedChoice] = useState<
    Record<string, { size: string; color: string }>
  >({});

  const activeQ = searchParams.get("q") || "";
  const activeCategory = searchParams.get("category") || "";
  const activeStock = searchParams.get("stock") || "";
  const activeTag = searchParams.get("tag") || "";
  const activeSort = searchParams.get("sort") || "relevance";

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
    const qs = next.toString();
    router.push(qs ? `/?${qs}` : "/");
  };

  const clearAllFilters = () => {
    setVisibleCount(PAGE_SIZE);
    router.push("/");
  };

  const getActiveVariant = (product: CatalogProductDTO): CatalogVariantDTO => {
    const choice = selectedChoice[product.id];
    if (choice) {
      const exact = product.variants.find(
        (v) =>
          (v.size || v.variantName) === choice.size &&
          (v.color || "Mặc định") === choice.color
      );
      if (exact) return exact;
      const bySize = product.variants.find(
        (v) => (v.size || v.variantName) === choice.size
      );
      if (bySize) return bySize;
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
    const color = nextColor ?? (current.color || "Mặc định");
    setSelectedChoice((prev) => ({ ...prev, [product.id]: { size, color } }));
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

    const interval = setInterval(syncLiveStock, 15_000);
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
        const nextImg = live.imageUrl || v.imageUrl;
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
    const targetQty = customQty ?? inlineQty[variant.id] ?? variant.moq;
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
    setInlineQty((prev) => ({ ...prev, [variant.id]: 0 }));
    setTimeout(() => setJustAddedId(null), 900);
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
                  Đăng nhập bằng SĐT đại lý hoặc liên hệ Zalo Admin để mở khóa toàn bộ bảng giá sỉ.
                </p>
              )}
            </div>
          </div>
          <Link
            href="/login"
            className="inline-flex min-h-[40px] items-center rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
          >
            {dict.catalog.loginToSeePrice}
          </Link>
        </div>
      )}

      {/* ================= MOBILE HORIZONTAL CATEGORY STRIP (< lg) ================= */}
      <div className="-mx-3 px-3 lg:hidden">
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setMobileFilterOpen(true)}
            className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors ${
              activeFilterCount > 0
                ? "border-teal-700 bg-teal-50 text-teal-800"
                : "border-slate-200 bg-white text-slate-700"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Lọc
            {activeFilterCount > 0 && (
              <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-teal-700 px-1 text-[10px] text-white">
                {activeFilterCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => updateFilter("category", "")}
            className={`min-h-[40px] shrink-0 rounded-xl border px-3.5 text-xs font-semibold transition-colors ${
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
                className={`min-h-[40px] shrink-0 rounded-xl border px-3.5 text-xs font-semibold transition-colors ${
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
      </div>

      <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
        {/* ================= DESKTOP LEFT SIDEBAR ================= */}
        <aside className="hidden w-64 shrink-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 lg:sticky lg:top-20 lg:block">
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
            {[
              { id: "bestseller", label: dict.catalog.bestseller, icon: Flame },
              { id: "multisize", label: dict.catalog.multiSize, icon: Layers },
              { id: "multicolor", label: dict.catalog.multiColor, icon: Palette },
            ].map((t) => {
              const Icon = t.icon;
              const active = activeTag === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => updateFilter("tag", active ? "" : t.id)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? "border-teal-700 bg-teal-50 text-teal-800"
                      : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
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
                { val: "incoming", label: dict.catalog.incoming },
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
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 sm:px-4 sm:py-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-slate-900">
                {initialData.total} {dict.catalog.modelsCount}
              </span>
              <span className="text-xs text-slate-500">
                ({totalVariantCount} {dict.catalog.variantsCount})
              </span>
              {activeQ && (
                <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-800">
                  Tìm: &ldquo;{activeQ}&rdquo;
                  <button
                    type="button"
                    aria-label="Xóa từ khóa"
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
                Đang nhập SL cho{" "}
                <strong className="font-bold">
                  {pendingBulkEntries.length} phân loại
                </strong>{" "}
                (tổng {pendingBulkEntries.reduce((sum, e) => sum + e.qty, 0)}{" "}
                cái)
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setInlineQty({})}
                  className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-teal-100 hover:bg-teal-600"
                >
                  Hủy chọn
                </button>
                <button
                  type="button"
                  onClick={handleAddAllPending}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-1.5 text-xs font-bold text-teal-800 shadow-xs hover:bg-teal-50"
                >
                  <ShoppingCart className="h-3.5 w-3.5" />
                  Thêm tất cả vào giỏ
                </button>
              </div>
            </div>
          )}

          {initialData.products.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center">
              <p className="text-sm font-bold text-slate-800">
                Không tìm thấy sản phẩm phù hợp
              </p>
              <button
                type="button"
                onClick={clearAllFilters}
                className="mt-4 min-h-[44px] rounded-xl bg-teal-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-teal-800"
              >
                Xem toàn bộ bảng giá sỉ
              </button>
            </div>
          ) : (
            <>
              {/* ================= MOBILE OPTIMIZED WHOLESALE CARDS (< md) ================= */}
              <div className="space-y-3 md:hidden">
                {visibleProducts.map((product) => {
                  const activeVar = getActiveVariant(product);
                  const { sizes, colors } = getProductOptions(product);
                  const isJustAdded = justAddedId === activeVar.id;
                  const outOfStock = activeVar.stockQty <= 0;

                  return (
                    <article
                      key={product.id}
                      className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
                    >
                      <div className="flex gap-3 p-3.5">
                        <button
                          type="button"
                          onClick={() => setQuickViewProduct(product)}
                          className="relative shrink-0"
                          aria-label={`Xem chi tiết ${product.name}`}
                        >
                          <img
                            src={activeVar.imageUrl || product.imageUrl}
                            alt={`${product.name} - ${activeVar.variantName}`}
                            loading="lazy"
                            decoding="async"
                            className="h-20 w-20 rounded-xl border border-slate-200 bg-slate-50 object-cover"
                          />
                          {product.images.length > 1 && (
                            <span className="absolute bottom-1 right-1 inline-flex items-center gap-0.5 rounded-md bg-slate-900/75 px-1.5 py-0.5 text-[10px] font-bold text-white">
                              <Images className="h-2.5 w-2.5" />
                              {product.images.length}
                            </span>
                          )}
                        </button>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                              {product.code}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                outOfStock
                                  ? "bg-rose-50 text-rose-700"
                                  : activeVar.stockQty < 10
                                  ? "bg-amber-50 text-amber-800"
                                  : "bg-emerald-50 text-emerald-700"
                              }`}
                            >
                              {outOfStock
                                ? activeVar.stockStatus === "INCOMING"
                                  ? "Đang về"
                                  : "Tạm hết"
                                : `Còn ${activeVar.stockQty}`}
                            </span>
                            {(cartQtyByVariant.get(activeVar.id) || 0) > 0 && (
                              <span className="rounded-full bg-teal-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                Trong giỏ: {cartQtyByVariant.get(activeVar.id)}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setQuickViewProduct(product)}
                            className="mt-1 line-clamp-2 text-left text-sm font-bold leading-snug text-slate-900"
                          >
                            {product.name}
                          </button>
                          {cleanDimensionText(activeVar.dimensions) && (
                            <div className="mt-0.5 truncate text-[11px] text-slate-600">
                              KT: {cleanDimensionText(activeVar.dimensions)}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Size & Color Selectors on Mobile */}
                      <div className="space-y-2 px-3.5 pb-3">
                        {sizes.length > 1 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-bold uppercase text-slate-400">
                              Size:
                            </span>
                            {sizes.map((sz) => {
                              const active =
                                (activeVar.size || activeVar.variantName) === sz;
                              return (
                                <button
                                  key={sz}
                                  type="button"
                                  onClick={() =>
                                    setProductSelection(product, sz, undefined)
                                  }
                                  className={`min-h-[32px] rounded-lg border px-2.5 text-xs font-semibold ${
                                    active
                                      ? "border-teal-700 bg-teal-50 text-teal-800"
                                      : "border-slate-200 bg-white text-slate-700"
                                  }`}
                                >
                                  {sz}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {colors.length > 1 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-bold uppercase text-slate-400">
                              Màu:
                            </span>
                            {colors.map((cl) => {
                              const active =
                                (activeVar.color || "Mặc định") === cl;
                              const matchVar = product.variants.find(
                                (v) =>
                                  (v.size || v.variantName) ===
                                    (activeVar.size || activeVar.variantName) &&
                                  (v.color || "Mặc định") === cl
                              );
                              const colorOut = (matchVar?.stockQty ?? 0) <= 0;
                              return (
                                <button
                                  key={cl}
                                  type="button"
                                  onClick={() =>
                                    setProductSelection(product, undefined, cl)
                                  }
                                  className={`min-h-[32px] rounded-lg border px-2.5 text-xs font-medium ${
                                    active
                                      ? "border-slate-900 bg-slate-900 text-white"
                                      : colorOut
                                      ? "border-slate-200 bg-slate-50 text-slate-400 line-through"
                                      : "border-slate-200 bg-white text-slate-700"
                                  }`}
                                >
                                  {cl}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Mobile Footer */}
                      <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/80 px-3.5 py-2.5">
                        <div>
                          {initialData.isAuthenticated &&
                          activeVar.wholesalePrice !== null ? (
                            <div className="text-base font-bold tabular-nums text-teal-700">
                              {formatVnd(activeVar.wholesalePrice)}
                              <span className="text-[11px] font-normal text-slate-500">
                                /{activeVar.packUnit}
                              </span>
                            </div>
                          ) : (
                            <Link
                              href="/login"
                              className="inline-flex items-center gap-1 text-xs font-bold text-amber-800"
                            >
                              <Lock className="h-3.5 w-3.5" /> Xem giá sỉ
                            </Link>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          {product.variants.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setQuickViewProduct(product)}
                              className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-700 hover:border-teal-600 hover:text-teal-700"
                            >
                              <Layers className="h-3.5 w-3.5" />
                              Đặt đủ màu
                            </button>
                          )}
                          {initialData.isAuthenticated &&
                            (() => {
                              const inCartQty =
                                cartQtyByVariant.get(activeVar.id) || 0;
                              if (inCartQty > 0 && !outOfStock) {
                                return (
                                  <div className="flex items-center gap-1 rounded-xl border border-teal-300 bg-teal-50/70 p-0.5">
                                    <button
                                      type="button"
                                      aria-label="Giảm số lượng"
                                      onClick={() =>
                                        updateQuantity(
                                          activeVar.id,
                                          inCartQty - activeVar.packSize
                                        )
                                      }
                                      className="flex h-9 w-8 items-center justify-center rounded-lg bg-white text-teal-800 shadow-2xs active:bg-slate-100"
                                    >
                                      <Minus className="h-3.5 w-3.5" />
                                    </button>
                                    <input
                                      type="number"
                                      min={0}
                                      max={activeVar.stockQty}
                                      value={inCartQty}
                                      onChange={(e) => {
                                        const val = parseInt(
                                          e.target.value || "0",
                                          10
                                        );
                                        if (!Number.isNaN(val)) {
                                          updateQuantity(
                                            activeVar.id,
                                            Math.min(activeVar.stockQty, Math.max(0, val))
                                          );
                                        }
                                      }}
                                      className="h-9 w-11 bg-transparent text-center text-sm font-bold tabular-nums text-teal-900 focus:outline-none"
                                    />
                                    <button
                                      type="button"
                                      aria-label="Tăng số lượng"
                                      onClick={() =>
                                        updateQuantity(
                                          activeVar.id,
                                          Math.min(
                                            activeVar.stockQty,
                                            inCartQty + activeVar.packSize
                                          )
                                        )
                                      }
                                      className="flex h-9 w-8 items-center justify-center rounded-lg bg-teal-700 text-white active:bg-teal-800"
                                    >
                                      <Plus className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                );
                              }
                              return (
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
                                  className={`inline-flex min-h-[40px] items-center gap-1 rounded-xl px-4 text-xs font-bold text-white transition-colors disabled:bg-slate-300 ${
                                    isJustAdded
                                      ? "bg-emerald-600"
                                      : "bg-teal-700 active:bg-teal-800"
                                  }`}
                                >
                                  {isJustAdded ? (
                                    <>
                                      <Check className="h-4 w-4" /> Đã thêm
                                    </>
                                  ) : outOfStock ? (
                                    "Tạm hết"
                                  ) : (
                                    <>
                                      <Plus className="h-4 w-4" /> Thêm
                                    </>
                                  )}
                                </button>
                              );
                            })()}
                        </div>
                      </div>
                    </article>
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
                          <th className="px-4 py-3">{dict.catalog.colProduct}</th>
                          <th className="px-3 py-3">{dict.catalog.colVariant}</th>
                          <th className="px-3 py-3">{dict.catalog.colPrice}</th>
                          <th className="px-3 py-3 text-right">{dict.catalog.colStock}</th>
                          <th className="px-4 py-3 text-right">{dict.catalog.colQuickAdd}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {visibleProducts.map((product) => {
                          const activeVar = getActiveVariant(product);
                          const { sizes, colors } = getProductOptions(product);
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
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-3">
                                  <button
                                    type="button"
                                    onClick={() => setQuickViewProduct(product)}
                                    className="relative shrink-0"
                                    aria-label={`Xem ảnh ${product.name}`}
                                  >
                                    <img
                                      src={activeVar.imageUrl || product.imageUrl}
                                      alt={`${product.name} - ${activeVar.variantName}`}
                                      loading="lazy"
                                      decoding="async"
                                      className="h-12 w-12 rounded-lg border border-slate-200 bg-slate-50 object-cover transition-transform hover:scale-105"
                                    />
                                  </button>
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-800">
                                        {product.code}
                                      </span>
                                      <span className="text-[10px] font-semibold text-teal-700">
                                        {product.category.name}
                                      </span>
                                      {product.images.length > 1 && (
                                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                          {product.images.length} ảnh
                                        </span>
                                      )}
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setQuickViewProduct(product)
                                      }
                                      className="mt-0.5 block max-w-xs truncate text-left text-xs font-bold text-slate-900 hover:text-teal-700"
                                    >
                                      {product.name}
                                    </button>
                                    {cleanDimensionText(activeVar.dimensions) && (
                                      <div className="mt-0.5 text-[10px] text-slate-500">
                                        KT: {cleanDimensionText(activeVar.dimensions)} · Tổng kho:{" "}
                                        {product.totalStock}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </td>

                              {/* Color & Size Pickers */}
                              <td className="px-3 py-3">
                                <div className="flex flex-wrap items-center gap-1.5">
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
                                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-800 focus:border-teal-600 focus:outline-none"
                                    >
                                      {sizes.map((sz) => (
                                        <option key={sz} value={sz}>
                                          {sz}
                                        </option>
                                      ))}
                                    </select>
                                  ) : (
                                    <span className="rounded-md bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700">
                                      {sizes[0]}
                                    </span>
                                  )}

                                  {colors.length > 1 && (
                                    <select
                                      aria-label={`Chọn màu sắc ${product.code}`}
                                      value={activeVar.color || "Mặc định"}
                                      onChange={(e) =>
                                        setProductSelection(
                                          product,
                                          undefined,
                                          e.target.value
                                        )
                                      }
                                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-800 focus:border-teal-600 focus:outline-none"
                                    >
                                      {colors.map((cl) => {
                                        const match = product.variants.find(
                                          (v) =>
                                            (v.size || v.variantName) ===
                                              (activeVar.size ||
                                                activeVar.variantName) &&
                                            (v.color || "Mặc định") === cl
                                        );
                                        const qty = match?.stockQty ?? 0;
                                        return (
                                          <option key={cl} value={cl}>
                                            {cl} ({qty > 0 ? `còn ${qty}` : "hết"})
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
                                      className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50/70 px-2 py-1 text-[11px] font-bold text-teal-800 hover:bg-teal-100"
                                      title="Mở bảng chọn nhiều màu & size cùng lúc"
                                    >
                                      <Layers className="h-3 w-3" />
                                      {product.variants.length} loại
                                    </button>
                                  )}
                                </div>
                                <div className="mt-1 font-mono text-[10px] text-slate-400">
                                  SKU: {activeVar.sku}
                                </div>
                              </td>

                              <td className="px-3 py-3">
                                {initialData.isAuthenticated &&
                                effectivePrice !== null ? (
                                  <div className="text-sm font-bold tabular-nums text-teal-700">
                                    {formatVnd(effectivePrice)}
                                    <span className="text-[10px] font-normal text-slate-500">
                                      /{activeVar.packUnit}
                                    </span>
                                  </div>
                                ) : (
                                  <Link
                                    href="/login"
                                    className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                                  >
                                    <Lock className="h-3 w-3" /> Xem giá sỉ
                                  </Link>
                                )}
                              </td>

                              <td className="px-3 py-3 text-right tabular-nums">
                                {outOfStock ? (
                                  <span className="inline-block rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                                    {activeVar.stockStatus === "INCOMING"
                                      ? "Đang về"
                                      : "Tạm hết"}
                                  </span>
                                ) : (
                                  <span
                                    className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                      activeVar.stockQty < 10
                                        ? "bg-amber-50 text-amber-800"
                                        : "bg-emerald-50 text-emerald-700"
                                    }`}
                                  >
                                    Còn {activeVar.stockQty}
                                  </span>
                                )}
                              </td>

                              <td className="px-4 py-3 text-right">
                                {initialData.isAuthenticated ? (
                                  <div className="inline-flex items-center gap-1.5">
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
                                      className="w-16 rounded-lg border border-slate-200 px-2 py-1.5 text-right text-xs font-bold tabular-nums text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-teal-600 focus:outline-none disabled:bg-slate-100"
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
                                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 ${
                                        isJustAdded
                                          ? "bg-emerald-600 text-white"
                                          : "bg-teal-700 text-white hover:bg-teal-800"
                                      }`}
                                    >
                                      {isJustAdded ? (
                                        <Check className="h-3.5 w-3.5" />
                                      ) : (
                                        <Plus className="h-3.5 w-3.5" />
                                      )}
                                      <span>
                                        {isJustAdded
                                          ? "Đã thêm"
                                          : typedQty > 0
                                          ? "Thêm"
                                          : `+${activeVar.moq}`}
                                      </span>
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setQuickViewProduct(product)}
                                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-teal-600 hover:text-teal-700"
                                  >
                                    Xem ảnh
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
                /* ================= DESKTOP GRID VIEW (>= md) ================= */
                <div className="hidden grid-cols-2 gap-4 md:grid xl:grid-cols-3">
                  {visibleProducts.map((product) => {
                    const activeVar = getActiveVariant(product);
                    const { sizes, colors } = getProductOptions(product);
                    const isJustAdded = justAddedId === activeVar.id;
                    const outOfStock = activeVar.stockQty <= 0;

                    return (
                      <article
                        key={product.id}
                        className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs transition-shadow hover:shadow-md"
                      >
                        <button
                          type="button"
                          onClick={() => setQuickViewProduct(product)}
                          className="relative aspect-[4/3] w-full overflow-hidden border-b border-slate-100 bg-slate-50"
                        >
                          <img
                            src={activeVar.imageUrl || product.imageUrl}
                            alt={`${product.name} - ${activeVar.variantName}`}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-contain p-2 transition-transform duration-200 hover:scale-105"
                          />
                          <span className="absolute left-2.5 top-2.5 rounded-md bg-slate-900/80 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                            {product.code}
                          </span>
                          {(cartQtyByVariant.get(activeVar.id) || 0) > 0 && (
                            <span className="absolute left-2.5 bottom-2 rounded-md bg-teal-600/95 px-2 py-0.5 text-[10px] font-bold text-white shadow-xs">
                              Trong giỏ: {cartQtyByVariant.get(activeVar.id)}
                            </span>
                          )}
                          <span
                            className={`absolute right-2.5 top-2.5 rounded-full px-2 py-0.5 text-[10px] font-bold shadow-xs ${
                              outOfStock
                                ? "bg-rose-600 text-white"
                                : activeVar.stockQty < 10
                                ? "bg-amber-500 text-white"
                                : "bg-emerald-600 text-white"
                            }`}
                          >
                            {outOfStock
                              ? "Tạm hết"
                              : `Kho: ${activeVar.stockQty}`}
                          </span>
                          {product.images.length > 1 && (
                            <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-white/90 px-2 py-0.5 text-[10px] font-bold text-slate-700 shadow-xs">
                              <Images className="h-3 w-3 text-teal-700" />
                              {product.images.length} ảnh
                            </span>
                          )}
                        </button>

                        <div className="flex flex-1 flex-col p-4">
                          <div className="text-[11px] font-semibold text-teal-700">
                            {product.category.name}
                          </div>
                          <button
                            type="button"
                            onClick={() => setQuickViewProduct(product)}
                            className="mt-0.5 line-clamp-2 text-left text-sm font-bold text-slate-900 hover:text-teal-700"
                          >
                            {product.name}
                          </button>
                          {activeVar.dimensions && (
                            <div className="mt-1 truncate text-[11px] text-slate-600">
                              KT: {activeVar.dimensions}
                            </div>
                          )}

                          {sizes.length > 1 && (
                            <div className="mt-2 flex flex-wrap gap-1">
                              {sizes.map((sz) => (
                                <button
                                  key={sz}
                                  type="button"
                                  onClick={() =>
                                    setProductSelection(product, sz, undefined)
                                  }
                                  className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                                    (activeVar.size || activeVar.variantName) ===
                                    sz
                                      ? "border-teal-700 bg-teal-50 text-teal-800"
                                      : "border-slate-200 text-slate-600 hover:border-slate-300"
                                  }`}
                                >
                                  {sz}
                                </button>
                              ))}
                            </div>
                          )}

                          {colors.length > 1 && (
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {colors.map((cl) => {
                                const match = product.variants.find(
                                  (v) =>
                                    (v.size || v.variantName) ===
                                      (activeVar.size ||
                                        activeVar.variantName) &&
                                    (v.color || "Mặc định") === cl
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
                                    className={`rounded-md border px-2 py-0.5 text-[10px] font-medium ${
                                      (activeVar.color || "Mặc định") === cl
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
                            </div>
                          )}
                        </div>

                        <div className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-3">
                          <div>
                            {initialData.isAuthenticated &&
                            activeVar.wholesalePrice !== null ? (
                              <div>
                                <div className="text-sm font-bold tabular-nums text-teal-700">
                                  {formatVnd(activeVar.wholesalePrice)}
                                  <span className="text-[10px] font-normal text-slate-500">
                                    /{activeVar.packUnit}
                                  </span>
                                </div>
                                {activeVar.tierPrices.length > 0 && (
                                  <div className="mt-0.5 flex flex-wrap gap-1">
                                    {activeVar.tierPrices.slice(0, 2).map((t) => (
                                      <span
                                        key={t.minQty}
                                        className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-emerald-800"
                                      >
                                        {t.minQty}+: {Math.round(t.price / 1000)}k
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <Link
                                href="/login"
                                className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 hover:underline"
                              >
                                <Lock className="h-3.5 w-3.5" /> Xem giá sỉ
                              </Link>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            {product.variants.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setQuickViewProduct(product)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-teal-600 hover:text-teal-700"
                              >
                                <Layers className="h-3.5 w-3.5" />
                                Bảng kho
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
                                className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold text-white disabled:bg-slate-300 ${
                                  isJustAdded
                                    ? "bg-emerald-600"
                                    : "bg-teal-700 hover:bg-teal-800"
                                }`}
                              >
                                {isJustAdded ? (
                                  <>
                                    <Check className="h-3.5 w-3.5" /> Đã thêm
                                  </>
                                ) : (
                                  <>
                                    <Plus className="h-3.5 w-3.5" /> +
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
                    Xem thêm sản phẩm ({visibleCount}/
                    {initialData.products.length})
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {/* ================= MOBILE FILTER BOTTOM SHEET (< lg) ================= */}
      {mobileFilterOpen && (
        <div className="fixed inset-0 z-50 flex items-end lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-[1px]"
            onClick={() => setMobileFilterOpen(false)}
          />
          <div className="relative z-10 max-h-[85dvh] w-full overflow-y-auto overscroll-contain rounded-t-2xl bg-white p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-sm font-bold text-slate-900">
                Bộ lọc sản phẩm
              </h2>
              <button
                type="button"
                aria-label="Đóng bộ lọc"
                onClick={() => setMobileFilterOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <h3 className="mb-2 text-xs font-bold text-slate-800">
                  Nhóm nổi bật
                </h3>
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: "bestseller", label: "Bán chạy" },
                    { id: "multisize", label: "Nhiều size" },
                    { id: "multicolor", label: "Nhiều màu" },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        updateFilter("tag", activeTag === t.id ? "" : t.id);
                        setMobileFilterOpen(false);
                      }}
                      className={`min-h-[40px] rounded-xl border px-3.5 text-xs font-semibold ${
                        activeTag === t.id
                          ? "border-teal-700 bg-teal-50 text-teal-800"
                          : "border-slate-200 text-slate-700"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-xs font-bold text-slate-800">
                  Tình trạng kho
                </h3>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { val: "", label: "Tất cả" },
                    { val: "in_stock", label: "Sẵn hàng" },
                    { val: "incoming", label: "Đang về" },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => {
                        updateFilter("stock", opt.val);
                        setMobileFilterOpen(false);
                      }}
                      className={`min-h-[42px] rounded-xl border px-2 text-xs font-semibold ${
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
                    Xóa bộ lọc
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMobileFilterOpen(false)}
                  className="min-h-[44px] flex-1 rounded-xl bg-teal-700 text-xs font-bold text-white"
                >
                  Xem {initialData.total} sản phẩm
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick View Color x Size Matrix Drawer */}
      <QuickViewDrawer
        product={activeQuickViewProduct}
        isAuthenticated={initialData.isAuthenticated}
        onClose={() => setQuickViewProduct(null)}
      />
    </div>
  );
}
