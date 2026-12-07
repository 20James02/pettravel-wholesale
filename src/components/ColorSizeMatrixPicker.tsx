"use client";

import { useMemo, useState } from "react";
import { Check, Grid3X3, Lock, Plus, RotateCcw, ShoppingCart, Sparkles } from "lucide-react";
import Link from "next/link";
import { useCartStore } from "@/store/cart-store";
import { formatVnd, getEffectiveUnitPrice, type TierPrice } from "@/lib/text";
import { trackAnalyticsEvent } from "@/lib/analytics-client";
import { firePixelEvent } from "@/components/MarketingPixels";
import { useI18n } from "@/components/I18nProvider";

export interface MatrixVariantItem {
  id: string;
  sku: string;
  variantName: string;
  color: string;
  size: string;
  imageUrl: string;
  packUnit: string;
  packSize: number;
  moq: number;
  wholesalePrice: number | null;
  tierPrices: TierPrice[];
  stockQty: number;
}

interface ColorSizeMatrixPickerProps {
  productId: string;
  productCode: string;
  productName: string;
  productImageUrl: string;
  variants: MatrixVariantItem[];
  isAuthenticated: boolean;
  onSelectColorImage?: (imageUrl: string, color: string) => void;
  onAdded?: (totalUnits: number) => void;
}

const SIZE_ORDER = [
  "XXS",
  "XS",
  "S",
  "M",
  "L",
  "XL",
  "XXL",
  "2XL",
  "3XL",
  "XXXL",
  "4XL",
  "5XL",
  "6XL",
];

function sizeSortRank(raw: string): number {
  const upper = raw.trim().toUpperCase().replace(/^SIZE\s*/i, "");
  const exactIdx = SIZE_ORDER.indexOf(upper);
  if (exactIdx !== -1) return exactIdx;
  const numMatch = upper.match(/^(\d+(?:\.\d+)?)/);
  if (numMatch) return 100 + parseFloat(numMatch[1]);
  return 1000;
}

function isCoreSmlSize(raw: string): boolean {
  const upper = raw.trim().toUpperCase().replace(/^SIZE\s*/i, "");
  return upper === "S" || upper === "M" || upper === "L";
}

function formatCompactPrice(vnd: number): string {
  if (vnd >= 1000 && vnd % 1000 === 0) {
    return `${vnd / 1000}k`;
  }
  return formatVnd(vnd);
}

export function ColorSizeMatrixPicker({
  productId,
  productCode,
  productName,
  productImageUrl,
  variants,
  isAuthenticated,
  onSelectColorImage,
  onAdded,
}: ColorSizeMatrixPickerProps) {
  const { ui, formatPrice, formatUsd } = useI18n();
  const addManyItems = useCartStore((s) => s.addManyItems);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [justAddedCount, setJustAddedCount] = useState<number | null>(null);

  const { colors, sizes, cellMap, hasSml } = useMemo(() => {
    const colorList: string[] = [];
    const colorSet = new Set<string>();
    const sizeSet = new Set<string>();
    const map = new Map<string, MatrixVariantItem>();

    for (const v of variants) {
      const c = (v.color || "Mặc định").trim();
      const s = (v.size || v.variantName || "Tiêu chuẩn").trim();
      if (!colorSet.has(c)) {
        colorSet.add(c);
        colorList.push(c);
      }
      sizeSet.add(s);
      map.set(`${c}|||${s}`, v);
    }

    const sortedSizes = Array.from(sizeSet).sort((a, b) => {
      const ra = sizeSortRank(a);
      const rb = sizeSortRank(b);
      if (ra !== rb) return ra - rb;
      return a.localeCompare(b, "vi");
    });

    const smlExists = sortedSizes.some((s) => isCoreSmlSize(s));
    return {
      colors: colorList,
      sizes: sortedSizes,
      cellMap: map,
      hasSml: smlExists,
    };
  }, [variants]);

  const selectedEntries = useMemo(() => {
    return variants
      .map((v) => ({ variant: v, qty: quantities[v.id] || 0 }))
      .filter((e) => e.qty > 0 && e.variant.stockQty > 0);
  }, [variants, quantities]);

  const totalUnits = useMemo(
    () => selectedEntries.reduce((sum, e) => sum + e.qty, 0),
    [selectedEntries]
  );

  const estimatedTotal = useMemo(() => {
    if (!isAuthenticated) return 0;
    return selectedEntries.reduce((sum, { variant, qty }) => {
      if (variant.wholesalePrice === null) return sum;
      const eff = getEffectiveUnitPrice(
        variant.wholesalePrice,
        variant.tierPrices,
        qty
      );
      return sum + eff * qty;
    }, 0);
  }, [selectedEntries, isAuthenticated]);

  const applyPreset = (mode: "FULL_1" | "SML_2") => {
    if (!isAuthenticated) return;
    setQuantities((prev) => {
      const next = { ...prev };
      for (const v of variants) {
        if (v.stockQty <= 0 || v.wholesalePrice === null) continue;
        const sz = (v.size || v.variantName || "").trim();
        if (mode === "SML_2" && hasSml && !isCoreSmlSize(sz)) continue;
        const delta = mode === "SML_2" ? 2 : 1;
        next[v.id] = Math.min(v.stockQty, (next[v.id] || 0) + delta);
      }
      return next;
    });
  };

  const applyRowPreset = (color: string, delta: number) => {
    if (!isAuthenticated) return;
    setQuantities((prev) => {
      const next = { ...prev };
      for (const sz of sizes) {
        const v = cellMap.get(`${color}|||${sz}`);
        if (!v || v.stockQty <= 0 || v.wholesalePrice === null) continue;
        next[v.id] = Math.min(v.stockQty, (next[v.id] || 0) + delta);
      }
      return next;
    });
  };

  const handleCellChange = (v: MatrixVariantItem, raw: string) => {
    if (!isAuthenticated) return;
    const parsed = parseInt(raw.replace(/\D/g, ""), 10);
    const safe = Number.isFinite(parsed)
      ? Math.max(0, Math.min(v.stockQty, parsed))
      : 0;
    setQuantities((prev) => ({ ...prev, [v.id]: safe }));
  };

  const handleAddAll = () => {
    if (!isAuthenticated || selectedEntries.length === 0) return;
    const valid = selectedEntries.filter(
      (e) => e.variant.wholesalePrice !== null
    );
    if (valid.length === 0) return;

    addManyItems(
      valid.map(({ variant, qty }) => ({
        item: {
          variantId: variant.id,
          productId,
          productName,
          variantName: variant.variantName,
          sku: variant.sku,
          imageUrl: variant.imageUrl || productImageUrl,
          packUnit: variant.packUnit,
          packSize: variant.packSize,
          moq: variant.moq,
          basePrice: variant.wholesalePrice as number,
          tierPrices: variant.tierPrices,
          stockQty: variant.stockQty,
        },
        qty,
      }))
    );

    const addedUnits = valid.reduce((s, e) => s + e.qty, 0);
    const addedValue = valid.reduce(
      (s, e) => s + (e.variant.wholesalePrice ?? 0) * e.qty,
      0
    );
    trackAnalyticsEvent({
      eventType: "ADD_TO_CART",
      productId,
      productCode,
      sku: valid[0]?.variant.sku,
      value: addedUnits,
    });
    firePixelEvent("AddToCart", {
      content_ids: valid.map((e) => e.variant.sku),
      content_name: productName,
      content_type: "product",
      value: addedValue,
      currency: "VND",
    });

    setQuantities({});
    setJustAddedCount(addedUnits);
    setTimeout(() => setJustAddedCount(null), 2200);
    onAdded?.(addedUnits);
  };

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
      {/* Header & 1-click Pet Shop Presets */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
          <Grid3X3 className="h-4 w-4 text-teal-700" />
          {ui.matrixTitle} ({colors.length} × {sizes.length})
        </div>

        {isAuthenticated && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => applyPreset("FULL_1")}
              className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-teal-800 transition-colors hover:bg-teal-700 hover:text-white active:scale-95"
            >
              <Sparkles className="h-3 w-3" />
              {ui.presetFull1}
            </button>
            <button
              type="button"
              onClick={() => applyPreset("SML_2")}
              className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-800 transition-colors hover:bg-indigo-700 hover:text-white active:scale-95"
            >
              <Plus className="h-3 w-3" />
              {hasSml ? ui.presetSml2 : ui.presetAll2}
            </button>
            {totalUnits > 0 && (
              <button
                type="button"
                onClick={() => setQuantities({})}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
              >
                <RotateCcw className="h-3 w-3" />
                {ui.clearQty}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Scrollable Matrix Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600">
              <th className="sticky left-0 z-10 min-w-[112px] bg-slate-50 px-2.5 py-2">
                {ui.colorCol}
              </th>
              {sizes.map((sz) => (
                <th
                  key={sz}
                  className="min-w-[66px] px-1.5 py-2 text-center font-bold text-slate-800"
                >
                  {sz}
                </th>
              ))}
              {isAuthenticated && (
                <th className="min-w-[54px] px-2 py-2 text-center text-[10px] font-bold text-teal-700">
                  {ui.fullRowCol}
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {colors.map((color) => {
              const colorRep = variants.find(
                (v) => (v.color || "Mặc định").trim() === color
              );
              const rowQty = sizes.reduce((sum, sz) => {
                const v = cellMap.get(`${color}|||${sz}`);
                return sum + (v ? quantities[v.id] || 0 : 0);
              }, 0);

              return (
                <tr key={color} className="hover:bg-slate-50/70">
                  <td className="sticky left-0 z-10 bg-white px-2.5 py-2 align-middle">
                    <button
                      type="button"
                      onClick={() => {
                        if (colorRep?.imageUrl) {
                          onSelectColorImage?.(colorRep.imageUrl, color);
                        }
                      }}
                      className="flex flex-col items-start text-left"
                    >
                      <span className="font-bold text-slate-800 hover:text-teal-700">
                        {color}
                      </span>
                      {rowQty > 0 && (
                        <span className="mt-0.5 rounded-full bg-teal-100 px-1.5 py-0.2 text-[10px] font-bold text-teal-800">
                          {ui.selectedLabel}: {rowQty}
                        </span>
                      )}
                    </button>
                  </td>

                  {sizes.map((sz) => {
                    const v = cellMap.get(`${color}|||${sz}`);
                    if (!v) {
                      return (
                        <td
                          key={sz}
                          className="px-1.5 py-2 text-center text-slate-300"
                        >
                          —
                        </td>
                      );
                    }

                    const outOfStock = v.stockQty <= 0;
                    const q = quantities[v.id] || 0;

                    if (!isAuthenticated) {
                      return (
                        <td key={sz} className="px-1.5 py-2 text-center">
                          <span
                            className={`inline-block rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                              outOfStock
                                ? "bg-slate-100 text-slate-400"
                                : "bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            {outOfStock ? ui.outOfStockShort : `${ui.inStockPrefix} ${v.stockQty}`}
                          </span>
                        </td>
                      );
                    }

                    return (
                      <td key={sz} className="px-1.5 py-1.5 text-center">
                        {outOfStock ? (
                          <span className="inline-block rounded-md bg-slate-100 px-1.5 py-1 text-[10px] font-semibold text-slate-400">
                            {ui.outOfStockShort}
                          </span>
                        ) : (
                          <div className="flex flex-col items-center gap-0.5">
                            <input
                              type="number"
                              inputMode="numeric"
                              min={0}
                              max={v.stockQty}
                              value={q === 0 ? "" : q}
                              placeholder="0"
                              aria-label={`${color} size ${sz}`}
                              onChange={(e) =>
                                handleCellChange(v, e.target.value)
                              }
                              className={`h-8 w-14 rounded-lg border px-1.5 text-center font-mono text-xs font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-500/30 ${
                                q > 0
                                  ? "border-teal-600 bg-teal-50 text-teal-900"
                                  : "border-slate-200 bg-white text-slate-800"
                              }`}
                            />
                            <div className="flex items-center gap-1 whitespace-nowrap text-[10px] text-slate-400">
                              <span>{ui.leftPrefix} {v.stockQty}</span>
                              {v.wholesalePrice !== null && (
                                <span className="font-semibold text-teal-700">
                                  · {formatCompactPrice(v.wholesalePrice)}
                                  {formatUsd(v.wholesalePrice) ? ` (${formatUsd(v.wholesalePrice)})` : ""}
                                </span>
                              )}
                            </div>
                          </div>
                        )}
                      </td>
                    );
                  })}

                  {isAuthenticated && (
                    <td className="px-2 py-1.5 text-center">
                      <button
                        type="button"
                        onClick={() => applyRowPreset(color, 1)}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-bold text-slate-700 hover:border-teal-500 hover:bg-teal-50 hover:text-teal-800"
                        title={`${color} +1`}
                      >
                        +1
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Footer Action Bar */}
      {isAuthenticated ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
          <div className="text-xs">
            <div className="font-semibold text-slate-700">
              {ui.selectedLabel}:{" "}
              <b className="text-slate-900">
                {selectedEntries.length} {ui.variantsUnit} · {totalUnits} {ui.pcsUnit}
              </b>
            </div>
            {estimatedTotal > 0 && (
              <div className="text-[11px] font-bold text-teal-700 tabular-nums">
                {ui.estimatedTotal}: {formatPrice(estimatedTotal)}
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={totalUnits === 0}
            onClick={handleAddAll}
            className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold text-white shadow-xs transition-colors disabled:bg-slate-300 disabled:text-slate-500 ${
              justAddedCount !== null
                ? "bg-emerald-600"
                : "bg-teal-700 hover:bg-teal-800"
            }`}
          >
            {justAddedCount !== null ? (
              <>
                <Check className="h-4 w-4" />
                {ui.addedToCart} ({justAddedCount} {ui.pcsUnit})
              </>
            ) : (
              <>
                <ShoppingCart className="h-4 w-4" />
                {ui.addAllToCart}
              </>
            )}
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-[11px] text-amber-900">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <Lock className="h-3.5 w-3.5 text-amber-700" />
            {ui.guestMatrixNotice}
          </span>
          <Link
            href="/login"
            className="rounded-lg bg-teal-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-teal-800"
          >
            {ui.loginNow}
          </Link>
        </div>
      )}
    </div>
  );
}
