"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  X,
  Layers,
  Check,
  Lock,
  ShoppingCart,
  PackageCheck,
  Ruler,
  Palette,
  Minus,
  Plus,
  Grid3X3,
  MessageCircle,
} from "lucide-react";
import { ColorSizeMatrixPicker } from "@/components/ColorSizeMatrixPicker";
import type { CatalogProductDTO } from "@/types/wholesale";
import { useCartStore } from "@/store/cart-store";
import {
  cleanDimensionText,
  formatVnd,
  getEffectiveUnitPrice,
  isDefaultVariantLabel,
  normalizeOrderQuantity,
} from "@/lib/text";
import { useI18n } from "@/components/I18nProvider";
import { useContactChannel } from "@/components/ContactChannelProvider";
import { trackAnalyticsEvent } from "@/lib/analytics-client";
import { firePixelEvent } from "@/components/MarketingPixels";

interface QuickViewDrawerProps {
  product: CatalogProductDTO | null;
  isAuthenticated: boolean;
  onClose: () => void;
}

export function QuickViewDrawer({
  product,
  isAuthenticated,
  onClose,
}: QuickViewDrawerProps) {
  const { dict, ui, tCategory, formatPrice, formatUsd } = useI18n();
  const contact = useContactChannel();
  const { addManyItems } = useCartStore();
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [selectedVariantImg, setSelectedVariantImg] = useState<string | null>(null);
  const [selectedColor, setSelectedColor] = useState<string | null>(null);
  const [selectedSizeFilter, setSelectedSizeFilter] = useState<string>("ALL");
  const [addedFeedback, setAddedFeedback] = useState(false);
  const [pickerMode, setPickerMode] = useState<"step" | "matrix">("step");

  useEffect(() => {
    setActiveImageIdx(0);
    setSelectedVariantImg(null);
    setSelectedColor(null);
    setQuantities({});
    setSelectedSizeFilter("ALL");
    setPickerMode("step");
    if (product?.id) {
      trackAnalyticsEvent({
        eventType: "VIEW_PRODUCT",
        productId: product.id,
        productCode: product.code,
      });
      firePixelEvent("ViewContent", {
        content_ids: [product.code],
        content_name: product.name,
        content_type: "product",
      });
    }
  }, [product?.id, product?.code]);

  useEffect(() => {
    if (!product) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [product, onClose]);

  const uniqueSizes = useMemo(() => {
    if (!product) return [];
    const seen = new Set<string>();
    const list: Array<{ size: string; totalStock: number; minPrice: number | null }> = [];
    for (const v of product.variants) {
      const sz = v.size || v.variantName;
      if (!seen.has(sz)) {
        seen.add(sz);
        const matching = product.variants.filter((x) => (x.size || x.variantName) === sz);
        const totalStock = matching.reduce((s, x) => s + x.stockQty, 0);
        const minPrice = matching[0]?.wholesalePrice ?? null;
        list.push({ size: sz, totalStock, minPrice });
      }
    }
    return list;
  }, [product]);

  const uniqueColors = useMemo(() => {
    if (!product) return [];
    const set = new Set(
      product.variants
        .map((v) => v.color)
        .filter((c) => c && !isDefaultVariantLabel(c))
    );
    return Array.from(set);
  }, [product]);

  if (!product) return null;

  const images = product.images?.length ? product.images : [product.imageUrl];
  const currentImg = selectedVariantImg || images[activeImageIdx] || images[0];

  const hasSeparateColorAndSize =
    uniqueColors.length >= 1 && uniqueSizes.length > 1;
  const activeColor = hasSeparateColorAndSize
    ? selectedColor && uniqueColors.includes(selectedColor)
      ? selectedColor
      : uniqueColors[0]
    : selectedColor;

  const activeColorVariants = hasSeparateColorAndSize
    ? product.variants.filter((v) => v.color === activeColor)
    : [];

  const displayedVariants = hasSeparateColorAndSize
    ? activeColorVariants
    : selectedSizeFilter === "ALL"
      ? product.variants
      : product.variants.filter(
          (v) => (v.size || v.variantName) === selectedSizeFilter
        );

  const selectedEntries = product.variants
    .map((v) => ({ variant: v, qty: quantities[v.id] || 0 }))
    .filter((entry) => entry.qty > 0 && entry.variant.wholesalePrice !== null);

  const previewTotal = selectedEntries.reduce((sum, { variant, qty }) => {
    const eff = getEffectiveUnitPrice(
      variant.wholesalePrice ?? 0,
      variant.tierPrices,
      qty
    );
    return sum + eff * qty;
  }, 0);

  const handleAddAll = () => {
    if (selectedEntries.length === 0) return;
    addManyItems(
      selectedEntries.map(({ variant, qty }) => ({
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
    setAddedFeedback(true);
    setQuantities({});
    trackAnalyticsEvent({
      eventType: "ADD_TO_CART",
      productId: product.id,
      productCode: product.code,
      sku: selectedEntries[0]?.variant.sku,
      value: selectedEntries.reduce((sum, e) => sum + e.qty, 0),
    });
    firePixelEvent("AddToCart", {
      content_ids: selectedEntries.map((e) => e.variant.sku),
      content_name: product.name,
      content_type: "product",
      value: previewTotal,
      currency: "VND",
    });
    setTimeout(() => {
      setAddedFeedback(false);
      onClose();
    }, 500);
  };

  return (
    <AnimatePresence>
      {product && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:items-stretch sm:justify-end sm:p-0">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[3px]"
            onClick={onClose}
          />
          <motion.aside
            initial={{ opacity: 0, scale: 0.9, y: 24, rotateY: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0, rotateY: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 16 }}
            transition={{ type: "spring", stiffness: 360, damping: 28, mass: 0.85 }}
            style={{ transformPerspective: 1200 }}
            className="relative z-10 flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-white/60 bg-white shadow-[0_24px_60px_-12px_rgba(15,23,42,0.45)] sm:max-h-full sm:rounded-none sm:border-0"
          >
            <div className="flex justify-center pt-2 sm:hidden">
              <span className="h-1.5 w-10 rounded-full bg-slate-300" />
            </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
              <span className="rounded bg-teal-50 px-2 py-0.5 font-mono font-bold text-teal-800">
                {product.code}
              </span>
              <span className="font-semibold text-slate-700">
                {tCategory(product.category.slug, product.category.name)}
              </span>
              <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                {dict.catalog.totalStock}: {product.totalStock}
              </span>
              <Link
                href={`/san-pham/${product.slug}`}
                onClick={onClose}
                className="rounded bg-teal-50 px-2 py-0.5 text-[11px] font-bold text-teal-800 hover:bg-teal-100"
              >
                {ui.viewDetailPage}
              </Link>
              {product.stockNote && (
                <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                  {product.stockNote}
                </span>
              )}
            </div>
            <h2 className="mt-1 text-sm font-bold text-slate-900 sm:text-base">
              {product.name}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5">
          {/* Gallery & Specs */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                <img
                  src={currentImg}
                  alt={product.name}
                  className="aspect-square w-full object-contain"
                />
                {!isAuthenticated && product.category.slug === "ao" && (
                  <div className="absolute inset-x-2 bottom-2 rounded-lg border border-amber-200 bg-amber-50/95 px-2.5 py-1.5 text-center text-[10px] font-semibold text-amber-900">
                    <Lock className="mr-1 inline h-3 w-3" />
                    {ui.stampedPhotoNotice}
                  </div>
                )}
              </div>
              {images.length > 1 && (
                <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto pb-1 sm:flex-wrap">
                  {images.map((src, idx) => (
                    <button
                      key={src}
                      type="button"
                      onClick={() => {
                        setSelectedVariantImg(null);
                        setSelectedColor(null);
                        setActiveImageIdx(idx);
                      }}
                      className={`h-14 w-14 shrink-0 overflow-hidden rounded-lg border-2 transition-all sm:h-12 sm:w-12 ${
                        idx === activeImageIdx
                          ? "border-teal-700 ring-2 ring-teal-700/20"
                          : "border-slate-200 opacity-75 hover:opacity-100"
                      }`}
                    >
                      <img
                        src={src}
                        alt={`${product.code} #${idx + 1}`}
                        className="h-full w-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2.5 text-xs sm:col-span-7">
              {cleanDimensionText(product.dimensions) && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="flex items-center gap-1.5 font-bold text-slate-800">
                    <Ruler className="h-3.5 w-3.5 text-teal-700" />
                    {ui.dimensionsLabel} ({uniqueSizes.length} {ui.variantsUnit})
                  </div>
                  <p className="mt-1 text-slate-700">
                    {cleanDimensionText(product.dimensions)}
                  </p>
                </div>
              )}
              {uniqueColors.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="flex items-center gap-1.5 font-bold text-slate-800">
                    <Palette className="h-3.5 w-3.5 text-teal-700" />
                    {ui.colorCol} ({uniqueColors.length} {ui.colorsUnit} — {ui.tapColorForPhoto})
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {uniqueColors.map((c) => {
                      const matchVar = product.variants.find((v) => v.color === c);
                      const isActive = selectedColor === c;
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => {
                            setSelectedColor(c);
                            setSelectedVariantImg(
                              matchVar?.imageUrl || product.imageUrl
                            );
                          }}
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                            isActive
                              ? "border-slate-900 bg-slate-900 text-white shadow-xs"
                              : "border-slate-200 bg-white text-slate-700 hover:border-teal-500 hover:text-teal-700"
                          }`}
                        >
                          {c}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              <div className="rounded-xl border border-slate-100 bg-white p-3 leading-relaxed whitespace-pre-line text-slate-600">
                {product.description}
              </div>
            </div>
          </div>

          {/* Color x Size Matrix OR Separate Color & Size Picker */}
          {hasSeparateColorAndSize ? (
            <div className="space-y-4">
              {uniqueColors.length >= 2 && uniqueSizes.length >= 2 && (
                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setPickerMode("step")}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors ${
                      pickerMode === "step"
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Palette className="h-3.5 w-3.5 text-teal-700" />
                    {ui.selectOneByOne}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPickerMode("matrix")}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors ${
                      pickerMode === "matrix"
                        ? "bg-teal-700 text-white shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Grid3X3 className="h-3.5 w-3.5" />
                    {ui.bulkMatrixTab}
                  </button>
                </div>
              )}

              {pickerMode === "matrix" &&
              uniqueColors.length >= 2 &&
              uniqueSizes.length >= 2 ? (
                <ColorSizeMatrixPicker
                  productId={product.id}
                  productCode={product.code}
                  productName={product.name}
                  productImageUrl={product.imageUrl}
                  variants={product.variants}
                  isAuthenticated={isAuthenticated}
                  onSelectColorImage={(imgUrl, color) => {
                    setSelectedColor(color);
                    setSelectedVariantImg(imgUrl);
                  }}
                />
              ) : (
                <>
              {/* Step 1: Color Selector */}
              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                    <Palette className="h-4 w-4 text-teal-700" />
                    {ui.colorStep} ({uniqueColors.length} {ui.colorsUnit})
                  </h3>
                  <span className="text-[11px] font-semibold text-teal-700">
                    {ui.currentlySelected}: {activeColor}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {uniqueColors.map((c) => {
                    const isActive = activeColor === c;
                    const colorSelectedUnits = product.variants
                      .filter((v) => v.color === c)
                      .reduce((s, v) => s + (quantities[v.id] || 0), 0);
                    const matchVar = product.variants.find((v) => v.color === c);
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => {
                          setSelectedColor(c);
                          setSelectedVariantImg(
                            matchVar?.imageUrl || product.imageUrl
                          );
                        }}
                        className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-bold transition-all active:scale-95 ${
                          isActive
                            ? "border-teal-700 bg-teal-700 text-white shadow-sm"
                            : colorSelectedUnits > 0
                              ? "border-teal-400 bg-teal-50 text-teal-900"
                              : "border-slate-200 bg-white text-slate-700 hover:border-teal-500 hover:text-teal-700"
                        }`}
                      >
                        <span>{c}</span>
                        {colorSelectedUnits > 0 && (
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${
                              isActive
                                ? "bg-white/25 text-white"
                                : "bg-teal-700 text-white"
                            }`}
                          >
                            {colorSelectedUnits}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 2: Size Selector for Active Color */}
              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                    <Ruler className="h-4 w-4 text-teal-700" />
                    {ui.sizeStep} — {activeColor} ({activeColorVariants.length})
                  </h3>
                  {isAuthenticated && activeColorVariants.length > 1 && (
                    <div className="flex flex-wrap items-center gap-1">
                      {[1, 2, 5].map((step) => (
                        <button
                          key={step}
                          type="button"
                          onClick={() => {
                            setQuantities((prev) => {
                              const next = { ...prev };
                              for (const v of activeColorVariants) {
                                if (v.stockQty <= 0) continue;
                                next[v.id] = Math.min(
                                  v.stockQty,
                                  (next[v.id] || 0) + step
                                );
                              }
                              return next;
                            });
                          }}
                          className="rounded-lg border border-teal-200 bg-teal-50 px-2 py-1 text-[11px] font-bold text-teal-800 hover:bg-teal-700 hover:text-white active:scale-95"
                        >
                          +{step}
                        </button>
                      ))}
                      {selectedEntries.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setQuantities({})}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                        >
                          {ui.clearQty}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {activeColorVariants.map((v) => {
                    const qty = quantities[v.id] || 0;
                    const outOfStock = v.stockQty <= 0;
                    return (
                      <div
                        key={v.id}
                        className={`flex flex-col justify-between rounded-xl border p-2.5 transition-colors ${
                          qty > 0
                            ? "border-teal-600 bg-teal-50/50 ring-1 ring-teal-600/20"
                            : "border-slate-200 bg-white"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <div>
                            <div className="text-sm font-extrabold text-slate-900">
                              {v.size || v.variantName}
                            </div>
                            <div className="font-mono text-[10px] text-slate-400">
                              {v.sku}
                            </div>
                          </div>
                          {isAuthenticated && v.wholesalePrice !== null ? (
                            <div className="text-right text-xs font-bold tabular-nums text-teal-700">
                              <div>{formatVnd(v.wholesalePrice)}</div>
                              {formatUsd(v.wholesalePrice) && (
                                <div className="text-[10px] font-semibold text-teal-600">
                                  {formatUsd(v.wholesalePrice)}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                              <Lock className="h-2.5 w-2.5" /> {ui.hiddenPriceBadge}
                            </span>
                          )}
                        </div>

                        <div className="mt-2 flex items-center justify-between gap-1.5">
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                              outOfStock
                                ? "bg-rose-50 text-rose-700"
                                : v.stockQty < 10
                                  ? "bg-amber-50 text-amber-800"
                                  : "bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            {outOfStock ? ui.outOfStockShort : `${ui.inStockPrefix} ${v.stockQty}`}
                          </span>

                          {isAuthenticated && !outOfStock && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                aria-label={`Giảm size ${v.size}`}
                                onClick={() =>
                                  setQuantities((prev) => ({
                                    ...prev,
                                    [v.id]: Math.max(0, (prev[v.id] || 0) - 1),
                                  }))
                                }
                                className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 active:scale-95"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <input
                                type="number"
                                min={0}
                                max={v.stockQty}
                                value={qty === 0 ? "" : qty}
                                placeholder="0"
                                onChange={(e) => {
                                  const val = Math.max(
                                    0,
                                    parseInt(e.target.value || "0", 10)
                                  );
                                  setQuantities((prev) => ({
                                    ...prev,
                                    [v.id]: Math.min(v.stockQty, val),
                                  }));
                                }}
                                className="h-7 w-10 rounded-lg border border-slate-200 text-center text-xs font-bold tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none"
                              />
                              <button
                                type="button"
                                aria-label={`Tăng size ${v.size}`}
                                onClick={() =>
                                  setQuantities((prev) => ({
                                    ...prev,
                                    [v.id]: Math.min(
                                      v.stockQty,
                                      (prev[v.id] || 0) + 1
                                    ),
                                  }))
                                }
                                className="flex h-7 w-7 items-center justify-center rounded-lg border border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100 active:scale-95"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Selected summary pills across colors */}
                {selectedEntries.length > 0 && (
                  <div className="mt-3 rounded-xl border border-teal-200 bg-teal-50/60 px-3 py-2 text-[11px] text-teal-900">
                    <span className="font-bold">{ui.selectedLabel}: </span>
                    {selectedEntries
                      .map(
                        ({ variant, qty }) =>
                          `${variant.color} - ${variant.size} (×${qty})`
                      )
                      .join(" · ")}
                  </div>
                )}
              </div>
                </>
              )}
            </div>
          ) : (
          <div>
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Layers className="h-4 w-4 text-teal-700" />
                {dict.quickView.matrixTitle} ({product.variants.length} SKU)
              </h3>
              <span className="text-[11px] text-slate-500">
                {dict.quickView.matrixSub}
              </span>
            </div>

            {/* Size Filter Tabs when > 1 size */}
            {uniqueSizes.length > 1 && (
              <div className="no-scrollbar mb-3 flex gap-1.5 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => setSelectedSizeFilter("ALL")}
                  className={`min-h-[36px] shrink-0 rounded-lg border px-3 text-xs font-bold transition-colors ${
                    selectedSizeFilter === "ALL"
                      ? "border-teal-700 bg-teal-700 text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                  }`}
                >
                  {ui.stockAll} ({product.variants.length})
                </button>
                {uniqueSizes.map((s) => (
                  <button
                    key={s.size}
                    type="button"
                    onClick={() => setSelectedSizeFilter(s.size)}
                    className={`min-h-[36px] shrink-0 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                      selectedSizeFilter === s.size
                        ? "border-teal-700 bg-teal-50 text-teal-800"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                    }`}
                  >
                    {s.size}{" "}
                    <span className="text-[10px] text-slate-500">
                      ({ui.stockShortLabel} {s.totalStock})
                    </span>
                  </button>
                ))}
              </div>
            )}

            {/* Quick-Fill "All Colors" Strip for Wholesale Speed */}
            {isAuthenticated && displayedVariants.length > 1 && (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50/70 px-3 py-2">
                <span className="text-[11px] font-bold text-teal-900">
                  {ui.matrixTitle} ({displayedVariants.filter((v) => v.stockQty > 0).length} {ui.inStock}):
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {[1, 2, 5, 10].map((step) => (
                    <button
                      key={step}
                      type="button"
                      onClick={() => {
                        setQuantities((prev) => {
                          const next = { ...prev };
                          for (const v of displayedVariants) {
                            if (v.stockQty <= 0) continue;
                            next[v.id] = Math.min(
                              v.stockQty,
                              (next[v.id] || 0) + step
                            );
                          }
                          return next;
                        });
                      }}
                      className="min-h-[30px] rounded-lg border border-teal-300 bg-white px-2.5 py-1 text-[11px] font-bold text-teal-800 shadow-2xs transition-colors hover:bg-teal-700 hover:text-white active:scale-95"
                    >
                      +{step}
                    </button>
                  ))}
                  {selectedEntries.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setQuantities({})}
                      className="min-h-[30px] rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                    >
                      {ui.clearQty}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Mobile Variant Cards */}
            <div className="space-y-2 md:hidden">
              {displayedVariants.map((v) => {
                const qty = quantities[v.id] || 0;
                const outOfStock = v.stockQty <= 0;
                return (
                  <div
                    key={v.id}
                    className={`rounded-xl border p-3 transition-colors ${
                      qty > 0
                        ? "border-teal-600 bg-teal-50/40"
                        : "border-slate-200 bg-white"
                    }`}
                  >
                    <div
                      onClick={() =>
                        setSelectedVariantImg(v.imageUrl || product.imageUrl)
                      }
                      className="flex cursor-pointer items-start justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5">
                        <img
                          src={v.imageUrl || product.imageUrl}
                          alt={v.variantName}
                          className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 bg-slate-50 object-cover"
                        />
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {v.color && !isDefaultVariantLabel(v.color) && (
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold text-slate-800">
                                {v.color}
                              </span>
                            )}
                            <span className="text-xs font-bold text-slate-900">
                              {v.size || v.variantName}
                            </span>
                          </div>
                          <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                            {v.sku}{" "}
                            {cleanDimensionText(v.dimensions)
                              ? `· ${cleanDimensionText(v.dimensions)}`
                              : ""}
                          </div>
                        </div>
                      </div>
                      {isAuthenticated && v.wholesalePrice !== null ? (
                        <div className="text-right text-sm font-bold tabular-nums text-teal-700">
                          <div>{formatVnd(v.wholesalePrice)}</div>
                          {formatUsd(v.wholesalePrice) && (
                            <div className="text-[10px] font-semibold text-teal-600">
                              {formatUsd(v.wholesalePrice)}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="rounded bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          {ui.hiddenPriceBadge}
                        </span>
                      )}
                    </div>

                    {isAuthenticated && (
                      <div className="mt-2.5 flex items-center justify-between">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                            outOfStock
                              ? "bg-rose-50 text-rose-700"
                              : v.stockQty < 10
                              ? "bg-amber-50 text-amber-800"
                              : "bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          {outOfStock
                            ? v.stockStatus === "INCOMING"
                              ? ui.incomingShort
                              : ui.outOfStock
                            : `${ui.inStockPrefix} ${v.stockQty} ${v.packUnit}`}
                        </span>

                        {!outOfStock && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              aria-label="Giảm số lượng"
                              onClick={() =>
                                setQuantities((prev) => ({
                                  ...prev,
                                  [v.id]: Math.max(0, (prev[v.id] || 0) - 1),
                                }))
                              }
                              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 active:bg-slate-100"
                            >
                              <Minus className="h-4 w-4" />
                            </button>
                            <input
                              type="number"
                              min={0}
                              max={v.stockQty}
                              value={qty === 0 ? "" : qty}
                              placeholder="0"
                              onChange={(e) => {
                                const val = Math.max(
                                  0,
                                  parseInt(e.target.value || "0", 10)
                                );
                                setQuantities((prev) => ({
                                  ...prev,
                                  [v.id]: Math.min(v.stockQty, val),
                                }));
                              }}
                              className="h-10 w-14 rounded-xl border border-slate-200 text-center text-base font-bold tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none"
                            />
                            <button
                              type="button"
                              aria-label="Tăng số lượng"
                              onClick={() =>
                                setQuantities((prev) => ({
                                  ...prev,
                                  [v.id]: Math.min(
                                    v.stockQty,
                                    (prev[v.id] || 0) + 1
                                  ),
                                }))
                              }
                              className="flex h-10 w-10 items-center justify-center rounded-xl border border-teal-200 bg-teal-50 text-teal-800 active:bg-teal-100"
                            >
                              <Plus className="h-4 w-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop Variant Matrix Table */}
            <div className="hidden overflow-hidden rounded-xl border border-slate-200 md:block">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="px-3.5 py-2.5">{ui.colorCol}</th>
                    <th className="px-3 py-2.5">{ui.sizeSkuCol}</th>
                    <th className="px-3 py-2.5">{ui.wholesalePriceCol}</th>
                    <th className="px-3 py-2.5 text-right">{ui.variantStockCol}</th>
                    <th className="px-3.5 py-2.5 text-right">{ui.orderQtyCol}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {displayedVariants.map((v) => {
                    const qty = quantities[v.id] || 0;
                    const outOfStock = v.stockQty <= 0;

                    return (
                      <tr
                        key={v.id}
                        className={
                          qty > 0 ? "bg-teal-50/40" : "hover:bg-slate-50/70"
                        }
                      >
                        <td className="px-3.5 py-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedColor(v.color || null);
                              setSelectedVariantImg(
                                v.imageUrl || product.imageUrl
                              );
                            }}
                            className="flex items-center gap-2 text-left group"
                            title="Bấm xem ảnh phân loại này"
                          >
                            <img
                              src={v.imageUrl || product.imageUrl}
                              alt={v.variantName}
                              className="h-9 w-9 shrink-0 rounded-lg border border-slate-200 bg-slate-50 object-cover transition-transform group-hover:scale-105"
                            />
                            <span
                              className={`inline-block rounded-md px-2 py-0.5 text-xs font-bold transition-colors ${
                                selectedColor === v.color
                                  ? "bg-slate-900 text-white"
                                  : "bg-slate-100 text-slate-800 group-hover:bg-teal-50 group-hover:text-teal-800"
                              }`}
                            >
                              {v.color || v.variantName}
                            </span>
                          </button>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-slate-900">
                            {v.size || v.variantName}
                          </div>
                          <div className="font-mono text-[10px] text-slate-500">
                            {v.sku}{" "}
                            {cleanDimensionText(v.dimensions)
                              ? `· ${cleanDimensionText(v.dimensions)}`
                              : ""}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          {isAuthenticated && v.wholesalePrice !== null ? (
                            <div className="font-bold tabular-nums text-teal-700">
                              <div>{formatVnd(v.wholesalePrice)}</div>
                              {formatUsd(v.wholesalePrice) && (
                                <div className="text-[10px] font-semibold text-teal-600">
                                  {formatUsd(v.wholesalePrice)}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-800">
                              <Lock className="h-3 w-3" /> {ui.hiddenPriceBadge}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {outOfStock ? (
                            <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                              {v.stockStatus === "INCOMING"
                                ? ui.incomingShort
                                : ui.outOfStock}
                            </span>
                          ) : (
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                v.stockQty < 10
                                  ? "bg-amber-50 text-amber-800"
                                  : "bg-emerald-50 text-emerald-700"
                              }`}
                            >
                              {ui.inStockPrefix} {v.stockQty}
                            </span>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          {isAuthenticated ? (
                            <div className="inline-flex items-center gap-1">
                              <input
                                type="number"
                                min={0}
                                max={v.stockQty}
                                disabled={outOfStock}
                                placeholder="0"
                                value={qty === 0 ? "" : qty}
                                onChange={(e) => {
                                  const val = Math.max(
                                    0,
                                    parseInt(e.target.value || "0", 10)
                                  );
                                  setQuantities((prev) => ({
                                    ...prev,
                                    [v.id]: Math.min(v.stockQty, val),
                                  }));
                                }}
                                onBlur={() => {
                                  if (qty > 0) {
                                    const norm = Math.min(
                                      v.stockQty,
                                      normalizeOrderQuantity(
                                        qty,
                                        v.moq,
                                        v.packSize
                                      )
                                    );
                                    setQuantities((prev) => ({
                                      ...prev,
                                      [v.id]: norm,
                                    }));
                                  }
                                }}
                                className="w-16 rounded-lg border border-slate-200 px-2 py-1.5 text-right text-xs font-semibold tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-100"
                              />
                              {!outOfStock && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setQuantities((prev) => ({
                                      ...prev,
                                      [v.id]: Math.min(
                                        v.stockQty,
                                        (prev[v.id] || 0) + 1
                                      ),
                                    }))
                                  }
                                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-bold text-slate-700 hover:border-teal-600 hover:bg-teal-50 hover:text-teal-800"
                                >
                                  +1
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          )}
        </div>

        {/* Footer */}
        <div
          className="border-t border-slate-200 bg-slate-50 px-4 py-3.5 sm:px-6 sm:py-4"
          style={{ paddingBottom: "max(0.875rem, env(safe-area-inset-bottom))" }}
        >
          {isAuthenticated ? (
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-xs text-slate-600">
                  {ui.selectedLabel}:{" "}
                  <strong className="text-slate-900">
                    {selectedEntries.length} {ui.variantsUnit}
                  </strong>{" "}
                  ({selectedEntries.reduce((s, e) => s + e.qty, 0)} {ui.pcsUnit})
                </div>
                <div className="text-base font-bold tabular-nums text-teal-700">
                  {formatPrice(previewTotal)}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={contact.buildProductChatUrl(product.code, product.name)}
                  target="_blank"
                  rel="noreferrer"
                  className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold ${
                    contact.isWhatsApp
                      ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                      : "border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100"
                  }`}
                >
                  <MessageCircle className="h-4 w-4" />
                  <span className="hidden sm:inline">{ui.askModelChat}</span>
                </a>
                <button
                  type="button"
                  disabled={selectedEntries.length === 0}
                  onClick={handleAddAll}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300"
                >
                  {addedFeedback ? (
                    <>
                      <Check className="h-4 w-4" /> {dict.catalog.added}
                    </>
                  ) : (
                    <>
                      <ShoppingCart className="h-4 w-4" /> {dict.quickView.addToCart}
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <PackageCheck className="h-4 w-4 shrink-0 text-teal-700" />
                <span>{ui.guestBannerSub}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={contact.buildProductChatUrl(product.code, product.name)}
                  target="_blank"
                  rel="noreferrer"
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold text-white ${
                    contact.isWhatsApp
                      ? "bg-emerald-600 hover:bg-emerald-700"
                      : "bg-blue-600 hover:bg-blue-700"
                  }`}
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  {ui.askModelChat}
                </a>
                <Link
                  href="/chinh-sach-si"
                  onClick={onClose}
                  className="inline-flex min-h-[40px] items-center rounded-xl border border-teal-700 bg-white px-3.5 py-2 text-xs font-bold text-teal-800 hover:bg-teal-50"
                >
                  {ui.register30s}
                </Link>
                <Link
                  href="/login"
                  onClick={onClose}
                  className="inline-flex min-h-[40px] items-center rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
                >
                  {ui.loginNow}
                </Link>
              </div>
            </div>
          )}
        </div>
      </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
