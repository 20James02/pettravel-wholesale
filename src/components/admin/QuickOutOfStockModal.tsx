"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, PackageX, X, Loader2 } from "lucide-react";
import { broadcastInventoryUpdate } from "@/lib/inventory-sync";

export interface OutOfStockTargetProduct {
  id: string;
  code: string;
  name: string;
  imageUrl?: string;
}

interface ProductVariantBrief {
  id: string;
  sku: string;
  variantName: string;
  color: string;
  size: string;
  imageUrl?: string;
  stockQty: number;
  stockStatus: string;
}

export function QuickOutOfStockModal({
  product,
  onClose,
  onUpdated,
}: {
  product: OutOfStockTargetProduct | null;
  onClose: () => void;
  onUpdated: (payload: {
    productId: string;
    zeroedVariantIds: string[];
    newTotalStock: number;
  }) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [variants, setVariants] = useState<ProductVariantBrief[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!product) {
      setVariants([]);
      setSelectedIds(new Set());
      setShowConfirm(false);
      setError("");
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError("");
    setSelectedIds(new Set());
    setShowConfirm(false);

    fetch(`/api/admin/products/${product.id}`, { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Không thể tải danh sách phân loại");
        }
        return data;
      })
      .then((data) => {
        if (cancelled) return;
        const list: ProductVariantBrief[] = (data.product?.variants || []).map(
          (v: ProductVariantBrief) => ({
            id: v.id,
            sku: v.sku,
            variantName: v.variantName,
            color: v.color,
            size: v.size,
            imageUrl: v.imageUrl || data.product?.imageUrl || product.imageUrl,
            stockQty: v.stockQty,
            stockStatus: v.stockStatus,
          })
        );
        setVariants(list);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Lỗi tải phân loại");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [product]);

  const inStockIds = useMemo(
    () => variants.filter((v) => v.stockQty > 0).map((v) => v.id),
    [variants]
  );

  const selectedVariants = useMemo(
    () => variants.filter((v) => selectedIds.has(v.id)),
    [variants, selectedIds]
  );

  if (!product) return null;

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAllInStock = () => {
    setSelectedIds(new Set(inStockIds));
  };

  const handleSelectAll = () => {
    setSelectedIds(new Set(variants.map((v) => v.id)));
  };

  const handleClearSelection = () => {
    setSelectedIds(new Set());
  };

  const handleConfirmZeroStock = async () => {
    if (selectedIds.size === 0 || submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const ids = Array.from(selectedIds);
      const res = await fetch("/api/admin/inventory/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operation: "set_stock",
          value: 0,
          variantIds: ids,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không thể cập nhật trạng thái hết hàng");
        setShowConfirm(false);
        return;
      }

      const broadcastPayload: Record<
        string,
        { stockQty: number; stockStatus: string }
      > = {};
      for (const id of ids) {
        broadcastPayload[id] = { stockQty: 0, stockStatus: "OUT_OF_STOCK" };
      }
      broadcastInventoryUpdate(broadcastPayload);

      const zeroSet = new Set(ids);
      const newTotalStock = variants.reduce(
        (sum, v) => sum + (zeroSet.has(v.id) ? 0 : v.stockQty),
        0
      );

      onUpdated({
        productId: product.id,
        zeroedVariantIds: ids,
        newTotalStock,
      });
      onClose();
    } catch {
      setError("Lỗi kết nối khi cập nhật tồn kho");
      setShowConfirm(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-slate-50/80 px-4 py-3.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            {product.imageUrl ? (
              <img
                src={product.imageUrl}
                alt={product.name}
                className="h-12 w-12 shrink-0 rounded-xl border border-slate-200 bg-white object-cover"
              />
            ) : (
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-slate-200 text-slate-400">
                <PackageX className="h-5 w-5" />
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                  Báo hết hàng nhanh
                </span>
                {product.code && (
                  <span className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                    {product.code}
                  </span>
                )}
              </div>
              <h3 className="mt-0.5 truncate text-sm font-bold text-slate-900">
                {product.name}
              </h3>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Selection Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-white px-4 py-2.5 text-[11px] sm:px-5">
          <span className="font-semibold text-slate-600">
            Chạm vào thẻ phân loại để chọn (bôi đen) · Đã chọn{" "}
            <strong className="text-slate-950">{selectedIds.size}</strong> /{" "}
            {variants.length}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {inStockIds.length > 0 && (
              <button
                type="button"
                onClick={handleSelectAllInStock}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-bold text-slate-700 hover:border-slate-400 hover:bg-slate-100"
              >
                Chọn còn hàng ({inStockIds.length})
              </button>
            )}
            {variants.length > 0 && (
              <button
                type="button"
                onClick={
                  selectedIds.size === variants.length
                    ? handleClearSelection
                    : handleSelectAll
                }
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-bold text-slate-700 hover:border-slate-400 hover:bg-slate-50"
              >
                {selectedIds.size === variants.length ? "Bỏ chọn" : "Chọn tất cả"}
              </button>
            )}
          </div>
        </div>

        {/* Variants Grid Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {error && (
            <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
              {error}
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="h-32 animate-pulse rounded-xl border border-slate-100 bg-slate-100"
                />
              ))}
            </div>
          ) : variants.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Sản phẩm này chưa có phân loại nào đang hoạt động.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {variants.map((v) => {
                const isSelected = selectedIds.has(v.id);
                const label =
                  v.variantName ||
                  [v.color, v.size].filter(Boolean).join(" · ") ||
                  v.sku;
                const isAlreadyZero = v.stockQty <= 0;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => toggleSelect(v.id)}
                    aria-pressed={isSelected}
                    className={`group relative flex flex-col overflow-hidden rounded-xl border text-left transition-all ${
                      isSelected
                        ? "border-slate-900 bg-slate-900 text-white shadow-md ring-2 ring-slate-900/25"
                        : isAlreadyZero
                          ? "border-slate-200 bg-slate-50/70 text-slate-600 hover:border-slate-400"
                          : "border-slate-200 bg-white text-slate-900 hover:border-slate-400 hover:shadow-xs"
                    }`}
                  >
                    {/* Check indicator */}
                    <span
                      className={`absolute right-2 top-2 z-10 flex h-5 w-5 items-center justify-center rounded-full border transition-all ${
                        isSelected
                          ? "border-white bg-rose-500 text-white shadow-xs"
                          : "border-slate-300 bg-white/90 text-transparent group-hover:border-slate-400"
                      }`}
                    >
                      <Check className="h-3 w-3 stroke-[3]" />
                    </span>

                    {/* Variant Thumbnail */}
                    <div
                      className={`relative aspect-[4/3] w-full overflow-hidden border-b ${
                        isSelected
                          ? "border-slate-800 bg-slate-800"
                          : "border-slate-100 bg-slate-50"
                      }`}
                    >
                      {v.imageUrl ? (
                        <img
                          src={v.imageUrl}
                          alt={label}
                          loading="lazy"
                          decoding="async"
                          className={`h-full w-full object-cover transition-transform duration-200 ${
                            isSelected
                              ? "opacity-90"
                              : isAlreadyZero
                                ? "opacity-55 grayscale-[30%]"
                                : "group-hover:scale-105"
                          }`}
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[10px] text-slate-400">
                          No img
                        </div>
                      )}
                    </div>

                    {/* Variant Info */}
                    <div className="flex flex-1 flex-col justify-between p-2.5">
                      <div>
                        <div
                          className={`line-clamp-2 text-xs font-bold leading-snug ${
                            isSelected ? "text-white" : "text-slate-900"
                          }`}
                        >
                          {label}
                        </div>
                        <div
                          className={`mt-0.5 truncate font-mono text-[10px] ${
                            isSelected ? "text-slate-300" : "text-slate-400"
                          }`}
                        >
                          {v.sku}
                        </div>
                      </div>

                      <div className="mt-2 flex items-center justify-between gap-1">
                        <span
                          className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                            isSelected
                              ? "bg-rose-500/20 text-rose-200"
                              : isAlreadyZero
                                ? "bg-rose-100 text-rose-700"
                                : v.stockQty < 10
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-emerald-100 text-emerald-800"
                          }`}
                        >
                          {isSelected
                            ? `Tồn: ${v.stockQty.toLocaleString("vi-VN")} → 0`
                            : isAlreadyZero
                              ? "Đã hết (0)"
                              : `Tồn: ${v.stockQty.toLocaleString("vi-VN")}`}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/80 px-4 py-3 sm:px-5">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            Đóng
          </button>
          <button
            type="button"
            disabled={selectedIds.size === 0 || loading || submitting}
            onClick={() => setShowConfirm(true)}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <PackageX className="h-3.5 w-3.5" />
            Hết hàng ({selectedIds.size} phân loại)
          </button>
        </div>
      </div>

      {/* Confirmation Popup */}
      {showConfirm && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submitting) setShowConfirm(false);
          }}
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-start gap-3 border-b border-slate-100 p-4 sm:p-5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-600">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-slate-900">
                  Xác nhận chuyển về Hết hàng?
                </h4>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Tồn kho của{" "}
                  <strong className="text-rose-700">
                    {selectedVariants.length} phân loại
                  </strong>{" "}
                  thuộc sản phẩm{" "}
                  <strong className="text-slate-900">{product.name}</strong> sẽ
                  lập tức chuyển về <strong className="text-rose-700">0</strong>.
                </p>
              </div>
            </div>

            <div className="max-h-40 overflow-y-auto bg-slate-50/70 px-4 py-3 sm:px-5">
              <div className="flex flex-wrap gap-1.5">
                {selectedVariants.map((v) => (
                  <span
                    key={v.id}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700"
                  >
                    <span className="truncate max-w-[160px]">
                      {v.variantName || v.sku}
                    </span>
                    <span className="font-mono text-[10px] text-rose-600">
                      ({v.stockQty}→0)
                    </span>
                  </span>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-4 py-3 sm:px-5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowConfirm(false)}
                className="min-h-[36px] rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Quay lại
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmZeroStock}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Đang cập nhật...
                  </>
                ) : (
                  <>
                    <PackageX className="h-3.5 w-3.5" />
                    Xác nhận Hết hàng
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
