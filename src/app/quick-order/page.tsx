"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Zap,
  Plus,
  Trash2,
  ClipboardPaste,
  Table2,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ShoppingCart,
  FileSpreadsheet,
  Search,
} from "lucide-react";
import type { CatalogProductDTO, QuickLookupMatch } from "@/types/wholesale";
import { useCartStore } from "@/store/cart-store";
import { formatVnd, getEffectiveUnitPrice, normalizeVietnamese } from "@/lib/text";
import { useI18n } from "@/components/I18nProvider";

interface SkuOption {
  sku: string;
  productCode: string;
  productName: string;
  variantName: string;
  imageUrl: string;
  stockQty: number;
  wholesalePrice: number | null;
  searchHay: string;
}

interface PadRow {
  id: number;
  sku: string;
  qty: string;
}

const SAMPLE_PASTE = `S01-HONG, 5
S01-VANG\t3
S02-XANHR 4
H01, 10`;

export default function QuickOrderPage() {
  const { addManyItems, openCart } = useCartStore();
  const { dict, ui, locale, formatPrice } = useI18n();
  const isVi = locale === "vi";
  const [tab, setTab] = useState<"paste" | "rows">("paste");
  const [pasteText, setPasteText] = useState("");
  const [rows, setRows] = useState<PadRow[]>([
    { id: 1, sku: "", qty: "6" },
    { id: 2, sku: "", qty: "12" },
    { id: 3, sku: "", qty: "6" },
  ]);

  const [results, setResults] = useState<QuickLookupMatch[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [skuOptions, setSkuOptions] = useState<SkuOption[]>([]);
  const [focusedRowId, setFocusedRowId] = useState<number | null>(null);

  useEffect(() => {
    fetch("/api/products")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { products?: CatalogProductDTO[] } | null) => {
        if (!data?.products) return;
        const flat: SkuOption[] = [];
        for (const p of data.products) {
          for (const v of p.variants) {
            flat.push({
              sku: v.sku,
              productCode: p.code,
              productName: p.name,
              variantName: v.variantName || `${v.color} · ${v.size}`,
              imageUrl: v.imageUrl || p.imageUrl,
              stockQty: v.stockQty,
              wholesalePrice: v.wholesalePrice,
              searchHay: normalizeVietnamese(
                `${v.sku} ${p.code} ${p.name} ${v.color} ${v.size} ${v.variantName}`
              ),
            });
          }
        }
        setSkuOptions(flat);
      })
      .catch(() => {});
  }, [locale]);

  const getSuggestions = useMemo(() => {
    return (query: string): SkuOption[] => {
      const q = normalizeVietnamese(query.trim());
      if (!q) return [];
      const matches: SkuOption[] = [];
      for (const opt of skuOptions) {
        if (opt.searchHay.includes(q)) {
          matches.push(opt);
          if (matches.length >= 8) break;
        }
      }
      return matches;
    };
  }, [skuOptions]);

  const parsePasteToLines = (raw: string) => {
    const lines: Array<{ sku: string; qty: number }> = [];
    for (const rawLine of raw.split(/\r?\n/)) {
      const cleaned = rawLine.trim();
      if (!cleaned) continue;
      // Support Zalo/WhatsApp-style messages: "S01-HONG x 5 cái", "H01: 10", "S02-XANHR - 4", "S01-VANG\t6"
      // Require whitespace around "-" so SKUs ending in "-2" (e.g. "S01-HONG-2") are not misparsed as qty=2.
      const zaloMatch = cleaned.match(
        /^([A-Za-z0-9._-]+)(?:\s+-\s+|\s*[x×*:,;\t ]+\s*)(\d+)/i
      );
      if (zaloMatch) {
        const sku = zaloMatch[1].trim();
        const qtyNum = parseInt(zaloMatch[2], 10);
        if (sku && !Number.isNaN(qtyNum) && qtyNum > 0) {
          lines.push({ sku, qty: qtyNum });
          continue;
        }
      }
      const parts = cleaned.split(/[\t,; ]+/).filter(Boolean);
      if (parts.length === 0) continue;
      const sku = parts[0].trim();
      const qtyNum = parts[1] ? parseInt(parts[1], 10) : 1;
      if (sku && !Number.isNaN(qtyNum) && qtyNum > 0) {
        lines.push({ sku, qty: qtyNum });
      }
    }
    return lines;
  };

  const handleLookup = async () => {
    setError("");
    const lines =
      tab === "paste"
        ? parsePasteToLines(pasteText)
        : rows
            .map((r) => ({
              sku: r.sku.trim(),
              qty: parseInt(r.qty || "0", 10),
            }))
            .filter((r) => r.sku.length > 0 && r.qty > 0);

    if (lines.length === 0) {
      setError(
        isVi
          ? "Vui lòng nhập ít nhất 1 dòng mã SKU và số lượng hợp lệ."
          : "Please enter at least 1 valid SKU and quantity line."
      );
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/quick-order/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lines }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không thể đối chiếu mã SKU");
        setResults([]);
        return;
      }
      setResults(data.results || []);
    } catch {
      setError("Lỗi kết nối máy chủ");
    } finally {
      setLoading(false);
    }
  };

  const validMatches = results.filter(
    (r) =>
      (r.status === "OK" || r.status === "EXCEEDS_STOCK") &&
      r.variant &&
      r.normalizedQty > 0
  );

  const handleAddValidToCart = () => {
    if (validMatches.length === 0) return;
    addManyItems(
      validMatches.map((m) => ({
        item: {
          variantId: m.variant!.id,
          productId: m.variant!.productId,
          productName: m.variant!.productName,
          variantName: m.variant!.variantName,
          sku: m.variant!.sku,
          imageUrl: m.variant!.imageUrl,
          packUnit: m.variant!.packUnit,
          packSize: m.variant!.packSize,
          moq: m.variant!.moq,
          basePrice: m.variant!.wholesalePrice,
          tierPrices: m.variant!.tierPrices,
          stockQty: m.variant!.stockQty,
        },
        qty: m.normalizedQty,
      }))
    );
    openCart();
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900">
            <Zap className="h-5 w-5 text-amber-500" />
            {dict.nav.quickOrder}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {dict.catalog.quickOrderCardDesc}
          </p>
        </div>
        <Link
          href="/"
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-teal-600 hover:text-teal-700"
        >
          ← {dict.nav.catalog}
        </Link>
      </div>

      {/* Input Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setTab("paste")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors ${
                tab === "paste"
                  ? "bg-white text-teal-800 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
              {isVi ? "Dán từ Excel / Zalo" : "Paste from Excel / WhatsApp"}
            </button>
            <button
              type="button"
              onClick={() => setTab("rows")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors ${
                tab === "rows"
                  ? "bg-white text-teal-800 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              {isVi ? "Nhập từng dòng SKU" : "Enter SKU Rows"}
            </button>
          </div>

          {tab === "paste" && (
            <button
              type="button"
              onClick={() => setPasteText(SAMPLE_PASTE)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-teal-300 bg-teal-50/60 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-50"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              {isVi ? "Chèn danh sách SKU mẫu để thử" : "Insert Sample SKUs"}
            </button>
          )}
        </div>

        {tab === "paste" ? (
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              {isVi
                ? "Mỗi dòng 1 mã SKU và số lượng (ngăn cách bằng dấu phẩy, tab hoặc dấu cách)"
                : "1 SKU and quantity per line (separated by comma, tab, or space)"}
            </label>
            <textarea
              rows={7}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={`S01-HONG, 5\nS02-XANHR\t3\nH01 10`}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3.5 font-mono text-xs leading-relaxed text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/15"
            />
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-[11px] text-slate-500">
              {ui.searchShort}
            </p>
            {rows.map((row, idx) => {
              const suggestions =
                focusedRowId === row.id ? getSuggestions(row.sku) : [];
              return (
                <div key={row.id} className="relative flex items-center gap-2">
                  <span className="w-6 text-right text-xs font-semibold text-slate-400">
                    {idx + 1}.
                  </span>
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={row.sku}
                      onFocus={() => setFocusedRowId(row.id)}
                      onBlur={() =>
                        setTimeout(() => {
                          setFocusedRowId((cur) => (cur === row.id ? null : cur));
                        }, 160)
                      }
                      onChange={(e) => {
                        setFocusedRowId(row.id);
                        setRows((prev) =>
                          prev.map((r) =>
                            r.id === row.id ? { ...r, sku: e.target.value } : r
                          )
                        );
                      }}
                      placeholder={ui.searchShort}
                      className="w-full rounded-xl border border-slate-200 py-2 pl-8 pr-3 text-xs font-semibold text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                    {suggestions.length > 0 && (
                      <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
                        {suggestions.map((opt) => (
                          <button
                            key={opt.sku}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id ? { ...r, sku: opt.sku } : r
                                )
                              );
                              setFocusedRowId(null);
                            }}
                            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-teal-50"
                          >
                            <img
                              src={opt.imageUrl}
                              alt={opt.sku}
                              className="h-9 w-9 shrink-0 rounded-lg border border-slate-200 bg-slate-50 object-cover"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="rounded bg-teal-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-teal-800">
                                  {opt.sku}
                                </span>
                                <span className="truncate font-bold text-slate-900">
                                  {opt.productName}
                                </span>
                              </div>
                              <div className="mt-0.5 text-[11px] text-slate-500">
                                {opt.variantName} ·{" "}
                                <span
                                  className={
                                    opt.stockQty > 0
                                      ? "font-semibold text-emerald-700"
                                      : "font-semibold text-rose-600"
                                  }
                                >
                                  {opt.stockQty > 0
                                    ? `${ui.stockShortLabel}: ${opt.stockQty}`
                                    : ui.outOfStock}
                                </span>
                                {opt.wholesalePrice !== null && (
                                  <>
                                    {" "}
                                    ·{" "}
                                    <strong className="text-teal-700">
                                      {formatPrice(opt.wholesalePrice)}
                                    </strong>
                                  </>
                                )}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <input
                    type="number"
                    min={1}
                    value={row.qty}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((r) =>
                          r.id === row.id ? { ...r, qty: e.target.value } : r
                        )
                      )
                    }
                    placeholder={ui.qtyLabel}
                    className="w-20 rounded-xl border border-slate-200 px-2.5 py-2 text-right text-xs font-bold tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none sm:w-24"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setRows((prev) =>
                        prev.length > 1
                          ? prev.filter((r) => r.id !== row.id)
                          : prev
                      )
                    }
                    className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })}

            <button
              type="button"
              onClick={() =>
                setRows((prev) => [
                  ...prev,
                  { id: Date.now(), sku: "", qty: "6" },
                ])
              }
              className="mt-2 inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-50"
            >
              <Plus className="h-3.5 w-3.5" /> {isVi ? "Thêm dòng SKU" : "Add SKU Row"}
            </button>
          </div>
        )}

        {error && (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            disabled={loading}
            onClick={handleLookup}
            className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-teal-800 disabled:opacity-60"
          >
            <Zap className="h-4 w-4" />
            {loading
              ? ui.searchingStatus
              : isVi
                ? "Kiểm tra & Báo giá nhanh"
                : "Check Stock & Instant Quote"}
          </button>
        </div>
      </div>

      {/* Lookup Results Table */}
      {results.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {isVi
                  ? `Kết quả đối chiếu (${validMatches.length}/${results.length} dòng hợp lệ)`
                  : `Stock Match Results (${validMatches.length}/${results.length} valid SKUs)`}
              </h2>
              <p className="text-xs text-slate-500">
                {isVi
                  ? "Hệ thống tự áp dụng bậc giá sỉ và làm tròn theo MOQ / quy cách đóng gói."
                  : "Tiered wholesale pricing & MOQ pack rounding applied automatically."}
              </p>
            </div>
            <button
              type="button"
              disabled={validMatches.length === 0}
              onClick={handleAddValidToCart}
              className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-teal-800 disabled:bg-slate-300"
            >
              <ShoppingCart className="h-4 w-4" />
              {ui.addAllToCart} ({validMatches.length} SKU)
            </button>
          </div>

          {/* Mobile stacked cards (prevents horizontal overflow on 390px) */}
          <div className="divide-y divide-slate-100 sm:hidden">
            {results.map((r) => {
              const unitPrice = r.variant
                ? getEffectiveUnitPrice(
                    r.variant.wholesalePrice,
                    r.variant.tierPrices,
                    r.normalizedQty
                  )
                : 0;
              return (
                <div key={`m-${r.inputLine}-${r.rawSku}`} className="p-3.5 space-y-2">
                  <div className="flex items-start gap-2.5">
                    {r.variant?.imageUrl && (
                      <img
                        src={r.variant.imageUrl}
                        alt={r.variant.variantName}
                        className="h-11 w-11 shrink-0 rounded-lg border border-slate-200 bg-slate-50 object-cover"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                          #{r.inputLine} · {r.variant?.sku || r.rawSku}
                        </span>
                        {r.status === "OK" && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" /> Hợp lệ
                          </span>
                        )}
                        {r.status === "EXCEEDS_STOCK" && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                            <AlertTriangle className="h-3 w-3" /> Vượt kho
                          </span>
                        )}
                        {(r.status === "NOT_FOUND" || r.status === "OUT_OF_STOCK") && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                            <XCircle className="h-3 w-3" /> Lỗi
                          </span>
                        )}
                      </div>
                      {r.variant && (
                        <div className="mt-1 text-xs font-semibold text-slate-900 line-clamp-2">
                          {r.variant.productName} — {r.variant.variantName}
                        </div>
                      )}
                      {r.message && r.status !== "OK" && (
                        <div className="mt-0.5 text-[11px] text-rose-600">{r.message}</div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px]">
                    <span className="text-slate-500">
                      {ui.qtyLabel}: <strong className="text-slate-900">{r.normalizedQty || r.requestedQty}</strong>
                    </span>
                    <span className="font-bold tabular-nums text-teal-700">
                      {unitPrice > 0 ? formatPrice(unitPrice) : "—"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-white text-[11px] font-bold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">#</th>
                  <th className="px-3 py-2.5">{dict.catalog.colProduct}</th>
                  <th className="px-3 py-2.5 text-right">{ui.qtyLabel}</th>
                  <th className="px-3 py-2.5 text-right">{ui.orderQtyCol}</th>
                  <th className="px-3 py-2.5 text-right">{ui.wholesalePriceCol}</th>
                  <th className="px-4 py-2.5">{ui.stockStatusTitle}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {results.map((r) => {
                  const unitPrice = r.variant
                    ? getEffectiveUnitPrice(
                        r.variant.wholesalePrice,
                        r.variant.tierPrices,
                        r.normalizedQty
                      )
                    : 0;

                  return (
                    <tr key={`${r.inputLine}-${r.rawSku}`}>
                      <td className="px-4 py-3 font-mono text-slate-400">
                        #{r.inputLine}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2.5">
                          {r.variant?.imageUrl && (
                            <img
                              src={r.variant.imageUrl}
                              alt={r.variant.variantName}
                              className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 bg-slate-50 object-cover"
                            />
                          )}
                          <div>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                              {r.variant?.sku || r.rawSku}
                            </span>
                            {r.variant && (
                              <div className="mt-0.5 font-semibold text-slate-900">
                                {r.variant.productName} — {r.variant.variantName}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-slate-600">
                        {r.requestedQty}
                      </td>
                      <td className="px-3 py-3 text-right font-bold tabular-nums text-slate-900">
                        {r.normalizedQty > 0 ? r.normalizedQty : "—"}
                      </td>
                      <td className="px-3 py-3 text-right font-bold tabular-nums text-teal-700">
                        {unitPrice > 0 ? formatPrice(unitPrice) : "—"}
                      </td>
                      <td className="px-4 py-3">
                        {r.status === "OK" && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {r.message || "OK"}
                          </span>
                        )}
                        {r.status === "EXCEEDS_STOCK" && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            {r.message}
                          </span>
                        )}
                        {(r.status === "NOT_FOUND" ||
                          r.status === "OUT_OF_STOCK") && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700">
                            <XCircle className="h-3.5 w-3.5" />
                            {r.message}
                          </span>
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
  );
}
