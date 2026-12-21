"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  Minus,
  Package,
  Plus,
  Search,
  ShoppingBag,
  X,
} from "lucide-react";
import { formatVnd, normalizeVietnamese } from "@/lib/text";
import type {
  CatalogProductDTO,
  CatalogVariantDTO,
  FacetOption,
} from "@/types/wholesale";

export interface PickerSelection {
  variant: CatalogVariantDTO;
  variantIndex: number;
  quantity: number;
}

interface AdminOrderProductPickerModalProps {
  open: boolean;
  /** When set, opens directly into this product's variant selector; when null, opens the square-grid catalog browser */
  initialProductTarget: {
    productId?: string | null;
    productCode?: string;
    productName?: string;
  } | null;
  /** Map of variantId -> current quantity in the order, so Admin sees what's already ordered */
  existingQtyByVariantId: Map<string, number>;
  /** Map of productId -> total quantity in the order, for square-card badges */
  existingQtyByProductId: Map<string, number>;
  onClose: () => void;
  onAddSelections: (
    product: CatalogProductDTO,
    selections: PickerSelection[]
  ) => void;
}

// Module-level cache so re-opening the modal during an editing session is instant
let cachedCatalog: {
  products: CatalogProductDTO[];
  categories: FacetOption[];
  fetchedAt: number;
} | null = null;

export function AdminOrderProductPickerModal({
  open,
  initialProductTarget,
  existingQtyByVariantId,
  existingQtyByProductId,
  onClose,
  onAddSelections,
}: AdminOrderProductPickerModalProps) {
  const [products, setProducts] = useState<CatalogProductDTO[]>(
    cachedCatalog?.products || []
  );
  const [categories, setCategories] = useState<FacetOption[]>(
    cachedCatalog?.categories || []
  );
  const [loadingCatalog, setLoadingCatalog] = useState(false);

  // Catalog browse state (preserved when diving into product detail and returning)
  const [activeCategorySlug, setActiveCategorySlug] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedProduct, setSelectedProduct] =
    useState<CatalogProductDTO | null>(null);
  const [startedInSingleMode, setStartedInSingleMode] = useState(false);

  // Per-variant draft quantities inside product detail view
  const [draftQty, setDraftQty] = useState<Record<string, number>>({});
  const [toastMsg, setToastMsg] = useState("");

  // Scroll position memory for returning to exact position in catalog grid
  const listScrollRef = useRef<HTMLDivElement>(null);
  const savedScrollTopRef = useRef<number>(0);

  // Load full catalog once (or refresh if older than 2 minutes)
  useEffect(() => {
    if (!open) return;
    const isFresh =
      cachedCatalog && Date.now() - cachedCatalog.fetchedAt < 120_000;
    if (isFresh && cachedCatalog) {
      setProducts(cachedCatalog.products);
      setCategories(cachedCatalog.categories);
      return;
    }
    let cancelled = false;
    setLoadingCatalog(true);
    fetch("/api/products?raw=1&limit=500", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data?.products) return;
        const prods: CatalogProductDTO[] = data.products;
        const cats: FacetOption[] = data.facets?.categories || [];
        cachedCatalog = { products: prods, categories: cats, fetchedAt: Date.now() };
        setProducts(prods);
        setCategories(cats);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingCatalog(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  // Resolve initial mode when modal opens or catalog finishes loading
  useEffect(() => {
    if (!open) {
      setSelectedProduct(null);
      setDraftQty({});
      setToastMsg("");
      return;
    }
    if (initialProductTarget) {
      setStartedInSingleMode(true);
      if (products.length > 0) {
        const match =
          (initialProductTarget.productId
            ? products.find((p) => p.id === initialProductTarget.productId)
            : undefined) ||
          (initialProductTarget.productCode
            ? products.find(
                (p) =>
                  p.code.toLowerCase() ===
                  initialProductTarget.productCode!.toLowerCase()
              )
            : undefined) ||
          (initialProductTarget.productName
            ? products.find(
                (p) =>
                  p.name.toLowerCase() ===
                  initialProductTarget.productName!.toLowerCase()
              )
            : undefined) ||
          null;
        setSelectedProduct(match);
        setDraftQty({});
      }
    } else {
      setStartedInSingleMode(false);
      setSelectedProduct(null);
      setDraftQty({});
    }
  }, [open, initialProductTarget, products]);

  // Restore exact scroll position when returning to the square-grid catalog view
  useEffect(() => {
    if (open && !selectedProduct && listScrollRef.current) {
      const targetTop = savedScrollTopRef.current;
      requestAnimationFrame(() => {
        if (listScrollRef.current) {
          listScrollRef.current.scrollTop = targetTop;
        }
      });
    }
  }, [open, selectedProduct]);

  // Lock body scroll while modal is open
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  const filteredProducts = useMemo(() => {
    const normQ = normalizeVietnamese(searchQuery.trim());
    return products.filter((p) => {
      if (
        activeCategorySlug !== "ALL" &&
        p.category.slug !== activeCategorySlug
      ) {
        return false;
      }
      if (!normQ) return true;
      return (
        normalizeVietnamese(p.name).includes(normQ) ||
        normalizeVietnamese(p.code).includes(normQ) ||
        p.variants.some(
          (v) =>
            v.sku.toLowerCase().includes(normQ) ||
            normalizeVietnamese(v.variantName).includes(normQ)
        )
      );
    });
  }, [products, activeCategorySlug, searchQuery]);

  if (!open) return null;

  const openProductDetail = (p: CatalogProductDTO) => {
    if (listScrollRef.current) {
      savedScrollTopRef.current = listScrollRef.current.scrollTop;
    }
    setSelectedProduct(p);
    setDraftQty({});
  };

  const returnToCatalogGrid = () => {
    setSelectedProduct(null);
    setDraftQty({});
  };

  const adjustDraftQty = (variantId: string, delta: number) => {
    setDraftQty((prev) => {
      const next = Math.max(0, (prev[variantId] || 0) + delta);
      if (next === 0) {
        const copy = { ...prev };
        delete copy[variantId];
        return copy;
      }
      return { ...prev, [variantId]: next };
    });
  };

  const setExactDraftQty = (variantId: string, value: number) => {
    const clean = Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
    setDraftQty((prev) => {
      if (clean === 0) {
        const copy = { ...prev };
        delete copy[variantId];
        return copy;
      }
      return { ...prev, [variantId]: clean };
    });
  };

  const totalDraftUnits = Object.values(draftQty).reduce((s, n) => s + n, 0);

  const handleConfirmAdd = () => {
    if (!selectedProduct) return;
    const selections: PickerSelection[] = [];
    selectedProduct.variants.forEach((v, idx) => {
      const qty = draftQty[v.id] || 0;
      if (qty > 0) {
        selections.push({ variant: v, variantIndex: idx, quantity: qty });
      }
    });
    if (selections.length === 0) return;

    onAddSelections(selectedProduct, selections);

    if (startedInSingleMode) {
      onClose();
    } else {
      const addedCount = selections.reduce((s, x) => s + x.quantity, 0);
      setToastMsg(
        `Đã thêm +${addedCount} SP (${selectedProduct.code || selectedProduct.name})`
      );
      setTimeout(() => setToastMsg(""), 2200);
      returnToCatalogGrid();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-3xl bg-slate-50 shadow-2xl sm:h-[86vh] sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            {selectedProduct && !startedInSingleMode && (
              <button
                type="button"
                onClick={returnToCatalogGrid}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                title="Quay lại danh sách sản phẩm"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <div className="min-w-0">
              <h3 className="truncate text-sm font-extrabold text-slate-900 sm:text-base">
                {selectedProduct
                  ? `${selectedProduct.code ? `[${selectedProduct.code}] ` : ""}${selectedProduct.name}`
                  : "Chọn sản phẩm thêm vào đơn"}
              </h3>
              <p className="truncate text-[11px] text-slate-500">
                {selectedProduct
                  ? `${selectedProduct.category.name} · Chọn phân loại và số lượng muốn thêm`
                  : `${filteredProducts.length} sản phẩm · Bấm vào sản phẩm để chọn phân loại`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Toast confirmation when returning to catalog grid */}
        {toastMsg && !selectedProduct && (
          <div className="flex shrink-0 items-center justify-center gap-1.5 bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white">
            <Check className="h-3.5 w-3.5" />
            {toastMsg}
          </div>
        )}

        {/* VIEW 1: Square-Grid Product Catalog (like Mobile Homepage) */}
        {!selectedProduct && !startedInSingleMode && (
          <>
            {/* Sticky Search + Category Filter Pills */}
            <div className="shrink-0 space-y-2 border-b border-slate-200 bg-white px-3 py-2.5 sm:px-4">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm mã SP (S01, C001...), tên sản phẩm hoặc SKU..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setActiveCategorySlug("ALL");
                    savedScrollTopRef.current = 0;
                    if (listScrollRef.current) listScrollRef.current.scrollTop = 0;
                  }}
                  className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-bold transition ${
                    activeCategorySlug === "ALL"
                      ? "bg-teal-700 text-white"
                      : "border border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-500"
                  }`}
                >
                  Tất cả ({products.length})
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setActiveCategorySlug(cat.slug);
                      savedScrollTopRef.current = 0;
                      if (listScrollRef.current) listScrollRef.current.scrollTop = 0;
                    }}
                    className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-bold transition ${
                      activeCategorySlug === cat.slug
                        ? "bg-teal-700 text-white"
                        : "border border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-500"
                    }`}
                  >
                    {cat.name} ({cat.count})
                  </button>
                ))}
              </div>
            </div>

            {/* Square Product Grid */}
            <div
              ref={listScrollRef}
              className="flex-1 overflow-y-auto p-3 sm:p-4"
            >
              {loadingCatalog && products.length === 0 ? (
                <div className="py-16 text-center text-xs text-slate-500">
                  Đang tải danh sách sản phẩm...
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="py-16 text-center text-xs text-slate-500">
                  Không tìm thấy sản phẩm phù hợp.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
                  {filteredProducts.map((p) => {
                    const orderedQty = existingQtyByProductId.get(p.id) || 0;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => openProductDetail(p)}
                        className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-2xs transition hover:border-teal-500 hover:shadow-md active:scale-[0.98]"
                      >
                        <div className="relative aspect-square w-full overflow-hidden bg-slate-100">
                          {p.imageUrl ? (
                            <img
                              src={p.imageUrl}
                              alt={p.name}
                              loading="lazy"
                              className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-slate-300">
                              <Package className="h-8 w-8" />
                            </div>
                          )}
                          {p.code && (
                            <span className="absolute left-1.5 top-1.5 rounded-md bg-slate-900/80 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white backdrop-blur-xs">
                              {p.code}
                            </span>
                          )}
                          {orderedQty > 0 && (
                            <span className="absolute right-1.5 top-1.5 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-extrabold text-white shadow-sm">
                              Đã đặt: {orderedQty}
                            </span>
                          )}
                          <span className="absolute bottom-1.5 right-1.5 rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 shadow-2xs">
                            {p.variants.length} phân loại
                          </span>
                        </div>

                        <div className="flex flex-1 flex-col justify-between p-2">
                          <div className="line-clamp-2 text-[11px] font-bold leading-snug text-slate-900">
                            {p.name}
                          </div>
                          <div className="mt-1.5 flex items-center justify-between gap-1">
                            <span className="text-xs font-extrabold tabular-nums text-teal-700">
                              {p.minWholesalePrice !== null
                                ? formatVnd(p.minWholesalePrice)
                                : "Liên hệ"}
                            </span>
                            <span className="text-[10px] font-semibold text-slate-400">
                              Kho: {p.totalStock}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}

        {/* VIEW 2: Product Detail & Variant Selector */}
        {(selectedProduct || startedInSingleMode) && (
          <>
            <div className="flex-1 overflow-y-auto p-3 sm:p-5">
              {!selectedProduct ? (
                <div className="py-16 text-center text-xs text-slate-500">
                  {loadingCatalog
                    ? "Đang tải thông tin sản phẩm..."
                    : "Không tìm thấy thông tin sản phẩm này trong danh mục hiện tại."}
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Product Summary Card */}
                  <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-3">
                    {selectedProduct.imageUrl ? (
                      <img
                        src={selectedProduct.imageUrl}
                        alt={selectedProduct.name}
                        className="h-16 w-16 shrink-0 rounded-xl border border-slate-200 object-cover sm:h-20 sm:w-20"
                      />
                    ) : (
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-slate-400">
                        <Package className="h-6 w-6" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                          {selectedProduct.category.name}
                        </span>
                        {selectedProduct.code && (
                          <span className="rounded bg-teal-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-teal-800">
                            {selectedProduct.code}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-sm font-bold text-slate-900">
                        {selectedProduct.name}
                      </div>
                      <div className="mt-1 text-xs text-slate-500">
                        Tổng tồn kho:{" "}
                        <strong className="text-slate-800">
                          {selectedProduct.totalStock}
                        </strong>{" "}
                        · {selectedProduct.variants.length} phân loại
                      </div>
                    </div>
                  </div>

                  {/* Variants List (in exact product variant order) */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between px-1 text-xs font-bold text-slate-700">
                      <span>Chọn phân loại &amp; số lượng muốn thêm:</span>
                      {totalDraftUnits > 0 && (
                        <button
                          type="button"
                          onClick={() => setDraftQty({})}
                          className="text-[11px] font-semibold text-rose-600 hover:underline"
                        >
                          Đặt lại (0)
                        </button>
                      )}
                    </div>

                    <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                      {selectedProduct.variants.map((v) => {
                        const qty = draftQty[v.id] || 0;
                        const alreadyInOrder =
                          existingQtyByVariantId.get(v.id) || 0;
                        const outOfStock = v.stockQty <= 0;
                        return (
                          <div
                            key={v.id}
                            className={`flex flex-wrap items-center justify-between gap-2.5 px-3 py-2.5 sm:px-4 ${
                              qty > 0 ? "bg-teal-50/50" : "bg-white"
                            }`}
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-2.5">
                              {(v.imageUrl || selectedProduct.imageUrl) && (
                                <img
                                  src={v.imageUrl || selectedProduct.imageUrl}
                                  alt={v.variantName}
                                  className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 object-cover"
                                />
                              )}
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-mono text-[10px] font-bold text-slate-500">
                                    {v.sku}
                                  </span>
                                  <span className="text-xs font-bold text-slate-900">
                                    {v.variantName || "Mặc định"}
                                  </span>
                                  {alreadyInOrder > 0 && (
                                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                                      Trong đơn: {alreadyInOrder}
                                    </span>
                                  )}
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px]">
                                  <span className="font-bold tabular-nums text-teal-700">
                                    {formatVnd(v.wholesalePrice ?? 0)}/{v.packUnit}
                                  </span>
                                  <span
                                    className={`font-semibold ${
                                      outOfStock
                                        ? "text-rose-600"
                                        : v.stockQty <= 10
                                          ? "text-amber-600"
                                          : "text-slate-500"
                                    }`}
                                  >
                                    Kho: {v.stockQty}
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Stepper */}
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                onClick={() => adjustDraftQty(v.id, -1)}
                                disabled={qty === 0}
                                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                                aria-label="Giảm"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <input
                                type="number"
                                min={0}
                                value={qty === 0 ? "" : qty}
                                placeholder="0"
                                onChange={(e) =>
                                  setExactDraftQty(
                                    v.id,
                                    parseInt(e.target.value || "0", 10)
                                  )
                                }
                                className="h-8 w-14 rounded-lg border border-slate-200 bg-white text-center text-xs font-extrabold tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => adjustDraftQty(v.id, 1)}
                                className="flex h-8 w-8 items-center justify-center rounded-lg border border-teal-600 bg-teal-600 text-white hover:bg-teal-700"
                                aria-label="Tăng"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Confirm Bar */}
            {selectedProduct && (
              <div className="flex shrink-0 items-center justify-between gap-3 border-t border-slate-200 bg-white px-4 py-3">
                <div className="text-xs text-slate-600">
                  {totalDraftUnits > 0 ? (
                    <span>
                      Đang chọn thêm{" "}
                      <strong className="text-sm font-extrabold text-teal-700">
                        +{totalDraftUnits}
                      </strong>{" "}
                      sản phẩm
                    </span>
                  ) : (
                    <span>Chọn số lượng ở các phân loại bên trên</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {!startedInSingleMode && (
                    <button
                      type="button"
                      onClick={returnToCatalogGrid}
                      className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                    >
                      Quay lại
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={totalDraftUnits === 0}
                    onClick={handleConfirmAdd}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-teal-800 disabled:opacity-40"
                  >
                    <ShoppingBag className="h-3.5 w-3.5" />
                    {startedInSingleMode
                      ? `Thêm vào đơn (+${totalDraftUnits})`
                      : `Thêm & Tiếp tục chọn (+${totalDraftUnits})`}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
