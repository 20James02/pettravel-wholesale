"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  Search,
  Save,
  Check,
  Minus,
  Plus,
  Edit3,
  Radio,
  PackageCheck,
  ChevronDown,
  ChevronRight,
  Layers,
  RefreshCw,
} from "lucide-react";
import { formatVnd, normalizeVietnamese } from "@/lib/text";
import {
  broadcastInventoryUpdate,
  subscribeInventoryUpdates,
  type LiveStockMap,
} from "@/lib/inventory-sync";
import { InventoryBulkTools } from "@/components/admin/InventoryBulkTools";

export interface InventoryRow {
  id: string;
  productId: string;
  productCode: string;
  productName: string;
  productImageUrl?: string;
  categoryId: string;
  categoryName: string;
  sku: string;
  color: string;
  size: string;
  imageUrl: string;
  packUnit: string;
  moq: number;
  wholesalePrice: number;
  stockQty: number;
  stockStatus: string;
}

interface ProductInventoryGroup {
  productId: string;
  productCode: string;
  productName: string;
  productImageUrl: string;
  categoryId: string;
  categoryName: string;
  variants: InventoryRow[];
  totalStock: number;
  outCount: number;
  lowCount: number;
  dirtyCount: number;
}

export function AdminInventoryClient({
  initialItems,
  categories,
  isSuperAdmin = false,
}: {
  initialItems: InventoryRow[];
  categories: Array<{ id: string; name: string }>;
  isSuperAdmin?: boolean;
}) {
  const [items, setItems] = useState(initialItems);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [groupLimit, setGroupLimit] = useState(25);
  // Start collapsed by default so 3,100+ variants never block initial render
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(
    () => new Set()
  );

  const [dirtyIds, setDirtyIds] = useState<Set<string>>(() => new Set());
  const dirtyIdsRef = useRef(dirtyIds);
  dirtyIdsRef.current = dirtyIds;

  const [savingId, setSavingId] = useState<string | null>(null);
  const [savingGroupId, setSavingGroupId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState("");

  // Sync non-dirty rows with live DB on focus / cross-tab BroadcastChannel
  const pullLiveStock = async (showSpinner = false) => {
    if (showSpinner) setSyncing(true);
    try {
      const res = await fetch("/api/products/live-stock", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      const map: LiveStockMap | undefined = data?.variants;
      if (!map) return;
      setItems((prev) =>
        prev.map((it) => {
          if (dirtyIdsRef.current.has(it.id)) return it;
          const live = map[it.id];
          if (!live) return it;
          const nextPrice =
            live.wholesalePrice !== undefined
              ? live.wholesalePrice
              : it.wholesalePrice;
          if (
            live.stockQty === it.stockQty &&
            live.stockStatus === it.stockStatus &&
            nextPrice === it.wholesalePrice
          ) {
            return it;
          }
          return {
            ...it,
            stockQty: live.stockQty,
            stockStatus: live.stockStatus,
            wholesalePrice: nextPrice,
          };
        })
      );
    } catch {
      // silent retry
    } finally {
      if (showSpinner) setSyncing(false);
    }
  };

  useEffect(() => {
    const unsub = subscribeInventoryUpdates((variants) => {
      if (variants) {
        setItems((prev) =>
          prev.map((it) => {
            if (dirtyIdsRef.current.has(it.id)) return it;
            const live = variants[it.id];
            if (!live) return it;
            return {
              ...it,
              stockQty: live.stockQty,
              stockStatus: live.stockStatus,
              wholesalePrice:
                live.wholesalePrice !== undefined
                  ? live.wholesalePrice
                  : it.wholesalePrice,
            };
          })
        );
      } else {
        pullLiveStock(false);
      }
    });

    const onFocus = () => {
      if (document.visibilityState === "visible") {
        pullLiveStock(false);
      }
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      unsub();
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, []);

  const counts = useMemo(() => {
    let inStock = 0;
    let low = 0;
    let out = 0;
    let incoming = 0;
    let totalStockAll = 0;
    const productSet = new Set<string>();
    for (const it of items) {
      productSet.add(it.productId);
      totalStockAll += it.stockQty;
      if (it.stockStatus === "IN_STOCK") inStock++;
      else if (it.stockStatus === "LOW_STOCK") low++;
      else if (it.stockStatus === "OUT_OF_STOCK") out++;
      else if (it.stockStatus === "INCOMING") incoming++;
    }
    return {
      inStock,
      low,
      out,
      incoming,
      totalStockAll,
      productCount: productSet.size,
    };
  }, [items]);

  // Filter variants & group by productId so all variants of the same product stay together
  const groupedProducts = useMemo<ProductInventoryGroup[]>(() => {
    const q = normalizeVietnamese(search.trim());
    const map = new Map<string, ProductInventoryGroup>();

    for (const it of items) {
      if (categoryFilter && it.categoryId !== categoryFilter) continue;
      if (statusFilter && it.stockStatus !== statusFilter) continue;
      if (q) {
        const hay = normalizeVietnamese(
          `${it.productCode} ${it.sku} ${it.productName} ${it.color} ${it.size}`
        );
        if (!hay.includes(q)) continue;
      }

      let group = map.get(it.productId);
      if (!group) {
        group = {
          productId: it.productId,
          productCode: it.productCode,
          productName: it.productName,
          productImageUrl: it.productImageUrl || it.imageUrl,
          categoryId: it.categoryId,
          categoryName: it.categoryName,
          variants: [],
          totalStock: 0,
          outCount: 0,
          lowCount: 0,
          dirtyCount: 0,
        };
        map.set(it.productId, group);
      }

      group.variants.push(it);
      group.totalStock += it.stockQty;
      if (it.stockStatus === "OUT_OF_STOCK") group.outCount++;
      else if (it.stockStatus === "LOW_STOCK") group.lowCount++;
      if (dirtyIds.has(it.id)) group.dirtyCount++;
    }

    const list = Array.from(map.values());
    // Natural sort by product code (A01, A02, H01, H02, H10, S01...)
    list.sort((a, b) =>
      a.productCode.localeCompare(b.productCode, "vi", { numeric: true })
    );
    // Keep variants within each product neatly ordered by color -> size -> sku
    for (const g of list) {
      g.variants.sort((a, b) => {
        const c = a.color.localeCompare(b.color, "vi", { numeric: true });
        if (c !== 0) return c;
        const s = a.size.localeCompare(b.size, "vi", { numeric: true });
        if (s !== 0) return s;
        return a.sku.localeCompare(b.sku, "vi", { numeric: true });
      });
    }
    return list;
  }, [items, search, categoryFilter, statusFilter, dirtyIds]);

  const filteredVariantCount = useMemo(
    () => groupedProducts.reduce((sum, g) => sum + g.variants.length, 0),
    [groupedProducts]
  );

  const visibleGroups = useMemo(
    () => groupedProducts.slice(0, groupLimit),
    [groupedProducts, groupLimit]
  );

  const toggleGroupCollapse = (productId: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  };

  const allVisibleCollapsed =
    visibleGroups.length > 0 &&
    visibleGroups.every((g) => !expandedGroups.has(g.productId));

  const toggleAllGroups = () => {
    if (allVisibleCollapsed) {
      setExpandedGroups(new Set(visibleGroups.map((g) => g.productId)));
    } else {
      setExpandedGroups(new Set());
    }
  };

  const markDirty = (id: string) => {
    setDirtyIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const [pendingDeltas, setPendingDeltas] = useState<Record<string, number>>({});

  const adjustRowDelta = (id: string, delta: number) => {
    markDirty(id);
    setPendingDeltas((prev) => ({ ...prev, [id]: (prev[id] || 0) + delta }));
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        const nextQty = Math.max(0, it.stockQty + delta);
        const nextStatus =
          it.stockStatus === "INCOMING"
            ? "INCOMING"
            : nextQty <= 0
              ? "OUT_OF_STOCK"
              : nextQty <= 10
                ? "LOW_STOCK"
                : "IN_STOCK";
        return { ...it, stockQty: nextQty, stockStatus: nextStatus };
      })
    );
  };

  const updateRow = (
    id: string,
    patch: Partial<Pick<InventoryRow, "stockQty" | "stockStatus" | "wholesalePrice">>
  ) => {
    markDirty(id);
    if (patch.stockQty !== undefined) {
      setPendingDeltas((prev) => {
        if (!(id in prev)) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        const next = { ...it, ...patch };
        if (patch.stockQty !== undefined && patch.stockStatus === undefined) {
          next.stockStatus =
            patch.stockQty <= 0
              ? "OUT_OF_STOCK"
              : patch.stockQty <= 10
                ? "LOW_STOCK"
                : "IN_STOCK";
        }
        return next;
      })
    );
  };

  const saveRows = async (rows: InventoryRow[], successMsg: string) => {
    if (rows.length === 0) return;
    const updatedMap: LiveStockMap = {};
    const succeededIds: string[] = [];

    await Promise.all(
      rows.map(async (row) => {
        const delta = pendingDeltas[row.id];
        const payload =
          delta !== undefined && delta !== 0
            ? {
                stockDelta: delta,
                wholesalePrice: row.wholesalePrice,
              }
            : {
                stockQty: row.stockQty,
                stockStatus: row.stockStatus,
                wholesalePrice: row.wholesalePrice,
              };
        const res = await fetch(`/api/admin/variants/${row.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (res.ok) {
          const data = await res.json().catch(() => null);
          const v = data?.variant;
          const finalQty = typeof v?.stockQty === "number" ? v.stockQty : row.stockQty;
          const finalStatus = typeof v?.stockStatus === "string" ? v.stockStatus : row.stockStatus;
          succeededIds.push(row.id);
          updatedMap[row.id] = {
            stockQty: finalQty,
            stockStatus: finalStatus,
            wholesalePrice: row.wholesalePrice,
            imageUrl: row.imageUrl,
          };
        }
      })
    );
    if (succeededIds.length > 0) {
      setPendingDeltas((prev) => {
        const next = { ...prev };
        for (const sid of succeededIds) delete next[sid];
        return next;
      });
      setItems((prev) =>
        prev.map((it) => {
          const synced = updatedMap[it.id];
          return synced
            ? { ...it, stockQty: synced.stockQty, stockStatus: synced.stockStatus }
            : it;
        })
      );
    }

    if (succeededIds.length > 0) {
      setDirtyIds((prev) => {
        const next = new Set(prev);
        for (const id of succeededIds) next.delete(id);
        return next;
      });
      broadcastInventoryUpdate(updatedMap);
      setToast(successMsg);
      setTimeout(() => setToast(""), 3200);
    }
  };

  const saveOne = async (row: InventoryRow) => {
    setSavingId(row.id);
    try {
      await saveRows(
        [row],
        `Đã cập nhật ${row.sku} (Tồn: ${row.stockQty}) — Đồng bộ tức thì toàn hệ thống!`
      );
      setSavedId(row.id);
      setTimeout(() => setSavedId(null), 1500);
    } finally {
      setSavingId(null);
    }
  };

  const saveGroupDirty = async (group: ProductInventoryGroup) => {
    const targets = group.variants.filter((v) => dirtyIds.has(v.id));
    if (targets.length === 0) return;
    setSavingGroupId(group.productId);
    try {
      await saveRows(
        targets,
        `Đã lưu & đồng bộ ${targets.length} phân loại của mã ${group.productCode} lên toàn hệ thống!`
      );
    } finally {
      setSavingGroupId(null);
    }
  };

  const saveAllDirty = async () => {
    if (dirtyIds.size === 0) return;
    setBulkSaving(true);
    try {
      const targets = items.filter((it) => dirtyIds.has(it.id));
      await saveRows(
        targets,
        `Đã lưu & đồng bộ thời gian thực ${targets.length} SKU lên toàn bộ hệ thống!`
      );
    } finally {
      setBulkSaving(false);
    }
  };

  const statusBadge = (st: string) => {
    if (st === "OUT_OF_STOCK") return "bg-rose-50 text-rose-700 border-rose-200";
    if (st === "LOW_STOCK") return "bg-amber-50 text-amber-800 border-amber-200";
    if (st === "INCOMING") return "bg-blue-50 text-blue-700 border-blue-200";
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  };

  return (
    <div className="space-y-4 pb-20 lg:pb-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900">
              Kho hàng & Điều chỉnh Tồn kho Tức thì
            </h1>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200">
              <Radio className="h-3 w-3 animate-pulse" />
              Đồng bộ toàn hệ thống
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            <strong>{counts.productCount} mã sản phẩm</strong> ·{" "}
            <strong>{items.length} phân loại</strong> · Tổng tồn kho:{" "}
            <strong className="text-teal-700">
              {counts.totalStockAll.toLocaleString("vi-VN")}
            </strong>{" "}
            — Các phân loại cùng mã được gộp liền nhau để dễ kiểm soát & chỉnh số lượng riêng
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={syncing}
            onClick={() => pullLiveStock(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:border-teal-600 hover:text-teal-700 disabled:opacity-60"
            title="Làm mới tồn kho mới nhất từ máy chủ"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">Đồng bộ ngay</span>
          </button>
          <Link
            href="/admin/products/new"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-800"
          >
            <Plus className="h-4 w-4" />
            Thêm sản phẩm
          </Link>
        </div>
      </div>

      {/* Status Quick Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {[
            { key: "", label: `Tất cả (${items.length})`, activeCls: "bg-slate-900 text-white" },
            { key: "OUT_OF_STOCK", label: `Hết hàng (${counts.out})`, activeCls: "bg-rose-600 text-white" },
            { key: "LOW_STOCK", label: `Sắp hết (${counts.low})`, activeCls: "bg-amber-600 text-white" },
            { key: "IN_STOCK", label: `Còn hàng (${counts.inStock})`, activeCls: "bg-emerald-600 text-white" },
            { key: "INCOMING", label: `Sắp về (${counts.incoming})`, activeCls: "bg-blue-600 text-white" },
          ].map((p) => (
            <button
              key={p.key || "ALL"}
              type="button"
              onClick={() => {
                setStatusFilter(p.key);
                setGroupLimit(25);
              }}
              className={`min-h-[36px] rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${
                statusFilter === p.key
                  ? p.activeCls
                  : "border border-slate-200 bg-white text-slate-700 hover:border-teal-600"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <InventoryBulkTools
            categories={categories}
            selectedCategoryId={categoryFilter}
            isSuperAdmin={isSuperAdmin}
            onCompleted={() => pullLiveStock(true)}
          />
          <button
            type="button"
            onClick={toggleAllGroups}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:border-teal-600 hover:text-teal-700"
          >
            <Layers className="h-3.5 w-3.5" />
            {allVisibleCollapsed ? "Mở rộng tất cả" : "Thu gọn tất cả"}
          </button>
        </div>
      </div>

      {/* Search + Category Filter */}
      <div className="grid grid-cols-1 gap-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 sm:grid-cols-3">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setGroupLimit(25);
            }}
            placeholder="Tìm nhanh mã SP (S01, H05), SKU (S01-HONG), tên mẫu, màu sắc, kích cỡ..."
            className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs focus:border-teal-600 focus:bg-white focus:outline-none"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setGroupLimit(25);
          }}
          className="min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
        >
          <option value="">Tất cả danh mục ({categories.length})</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {/* Toast */}
      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800">
          <PackageCheck className="h-4 w-4 shrink-0" />
          {toast}
        </div>
      )}

      {/* Sticky Bulk Save Bar */}
      {dirtyIds.size > 0 && (
        <div className="sticky top-[68px] z-20 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs shadow-sm">
          <span className="font-bold text-amber-950">
            Có {dirtyIds.size} phân loại đã thay đổi chưa lưu
          </span>
          <button
            type="button"
            disabled={bulkSaving}
            onClick={saveAllDirty}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-1.5 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" />
            {bulkSaving ? "Đang lưu..." : `Lưu tất cả (${dirtyIds.size} SKU)`}
          </button>
        </div>
      )}

      {/* Results count summary */}
      <div className="text-[11px] font-medium text-slate-500">
        Đang hiển thị <strong>{visibleGroups.length}/{groupedProducts.length} mã sản phẩm</strong>{" "}
        ({filteredVariantCount} phân loại khớp bộ lọc)
      </div>

      {/* GROUPED PRODUCT CARDS (Unified for Mobile & Desktop) */}
      {visibleGroups.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
          Không tìm thấy mã sản phẩm / phân loại nào khớp bộ lọc.
        </div>
      ) : (
        <div className="space-y-3.5">
          {visibleGroups.map((group) => {
            const isCollapsed = !expandedGroups.has(group.productId);
            return (
              <div
                key={group.productId}
                className={`overflow-hidden rounded-2xl border bg-white shadow-2xs transition-colors ${
                  group.dirtyCount > 0 ? "border-amber-300" : "border-slate-200"
                }`}
              >
                {/* Product Group Header */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-100 bg-slate-50/90 px-3.5 py-3 sm:px-4">
                  <button
                    type="button"
                    onClick={() => toggleGroupCollapse(group.productId)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600">
                      {isCollapsed ? (
                        <ChevronRight className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                    </span>
                    <img
                      src={group.productImageUrl}
                      alt={group.productCode}
                      className="h-11 w-11 shrink-0 rounded-xl border border-slate-200 bg-white object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md bg-teal-700 px-2 py-0.5 font-mono text-xs font-bold text-white">
                          {group.productCode}
                        </span>
                        <span className="truncate text-xs font-bold text-slate-900 sm:text-sm">
                          {group.productName}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                        <span>{group.categoryName}</span>
                        <span>·</span>
                        <span className="font-semibold text-slate-700">
                          {group.variants.length} phân loại
                        </span>
                        <span>·</span>
                        <span className="font-bold text-teal-800">
                          Tổng tồn: {group.totalStock.toLocaleString("vi-VN")}
                        </span>
                        {group.outCount > 0 && (
                          <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                            {group.outCount} hết hàng
                          </span>
                        )}
                        {group.lowCount > 0 && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                            {group.lowCount} sắp hết
                          </span>
                        )}
                      </div>
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {group.dirtyCount > 0 && (
                      <button
                        type="button"
                        disabled={savingGroupId === group.productId}
                        onClick={() => saveGroupDirty(group)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-teal-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-teal-800 disabled:opacity-60"
                      >
                        <Save className="h-3.5 w-3.5" />
                        {savingGroupId === group.productId
                          ? "Đang lưu..."
                          : `Lưu mã ${group.productCode} (${group.dirtyCount})`}
                      </button>
                    )}
                    <Link
                      href={`/admin/products/${group.productId}/edit`}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:border-teal-600 hover:text-teal-700"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Sửa SP</span>
                    </Link>
                  </div>
                </div>

                {/* Variants inside this Product Group */}
                <AnimatePresence initial={false}>
                  {!isCollapsed && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="overflow-hidden"
                    >
                    {/* MOBILE VARIANT ROWS (< lg) */}
                    <div className="divide-y divide-slate-100 lg:hidden">
                      {group.variants.map((row) => {
                        const isDirty = dirtyIds.has(row.id);
                        return (
                          <div
                            key={row.id}
                            className={`p-3.5 ${isDirty ? "bg-amber-50/50" : "bg-white"}`}
                          >
                            <div className="flex items-center gap-2.5">
                              <img
                                src={row.imageUrl}
                                alt={row.sku}
                                className="h-11 w-11 shrink-0 rounded-lg border border-slate-200 bg-slate-50 object-cover"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-xs font-bold text-slate-900">
                                    {row.color}
                                  </span>
                                  <span className="text-slate-300">·</span>
                                  <span className="text-xs font-semibold text-slate-700">
                                    {row.size}
                                  </span>
                                  <span
                                    className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusBadge(
                                      row.stockStatus
                                    )}`}
                                  >
                                    {row.stockStatus === "OUT_OF_STOCK"
                                      ? "Hết hàng"
                                      : row.stockStatus === "LOW_STOCK"
                                        ? "Sắp hết"
                                        : row.stockStatus === "INCOMING"
                                          ? "Sắp về"
                                          : "Còn hàng"}
                                  </span>
                                </div>
                                <div className="mt-0.5 font-mono text-[10px] font-semibold text-teal-800">
                                  {row.sku}
                                </div>
                              </div>
                            </div>

                            <div className="mt-2.5 grid grid-cols-2 gap-2">
                              <div>
                                <label className="mb-1 block text-[10px] font-semibold text-slate-500">
                                  Tồn kho ({row.packUnit})
                                </label>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => adjustRowDelta(row.id, -1)}
                                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 active:bg-slate-100"
                                  >
                                    <Minus className="h-3.5 w-3.5" />
                                  </button>
                                  <input
                                    type="number"
                                    min={0}
                                    value={row.stockQty}
                                    onChange={(e) =>
                                      updateRow(row.id, {
                                        stockQty: Math.max(
                                          0,
                                          parseInt(e.target.value || "0", 10)
                                        ),
                                      })
                                    }
                                    className="h-9 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white text-center text-sm font-bold tabular-nums"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => adjustRowDelta(row.id, 1)}
                                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-teal-200 bg-teal-50 text-teal-800 active:bg-teal-100"
                                  >
                                    <Plus className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>

                              <div>
                                <label className="mb-1 block text-[10px] font-semibold text-slate-500">
                                  Giá sỉ (₫)
                                </label>
                                <input
                                  type="number"
                                  min={1000}
                                  value={row.wholesalePrice}
                                  onChange={(e) =>
                                    updateRow(row.id, {
                                      wholesalePrice: Math.max(
                                        0,
                                        parseInt(e.target.value || "0", 10)
                                      ),
                                    })
                                  }
                                  className="h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-right text-sm font-bold tabular-nums text-teal-800"
                                />
                              </div>
                            </div>

                            <div className="mt-2 flex items-center justify-between gap-2">
                              <div className="flex gap-1">
                                {[5, 10, 50].map((delta) => (
                                  <button
                                    key={delta}
                                    type="button"
                                    onClick={() =>
                                      updateRow(row.id, {
                                        stockQty: row.stockQty + delta,
                                      })
                                    }
                                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-700 active:bg-teal-50"
                                  >
                                    +{delta}
                                  </button>
                                ))}
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateRow(row.id, { stockQty: 0 })
                                  }
                                  className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-700"
                                >
                                  Hết
                                </button>
                              </div>

                              <button
                                type="button"
                                disabled={savingId === row.id}
                                onClick={() => saveOne(row)}
                                className={`inline-flex min-h-[34px] items-center gap-1 rounded-xl px-3 text-xs font-bold text-white ${
                                  savedId === row.id
                                    ? "bg-emerald-600"
                                    : isDirty
                                      ? "bg-teal-700 hover:bg-teal-800"
                                      : "bg-slate-800 hover:bg-slate-900"
                                }`}
                              >
                                {savedId === row.id ? (
                                  <>
                                    <Check className="h-3.5 w-3.5" /> Đã lưu
                                  </>
                                ) : (
                                  <>
                                    <Save className="h-3.5 w-3.5" /> Lưu
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* DESKTOP VARIANT TABLE (>= lg) */}
                    <div className="hidden overflow-x-auto lg:block">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-100 bg-slate-50/50 text-[10px] font-bold uppercase text-slate-400">
                          <tr>
                            <th className="px-4 py-2">Phân loại (Màu / Kích cỡ / SKU)</th>
                            <th className="px-3 py-2 text-right">Giá sỉ (₫)</th>
                            <th className="px-3 py-2 text-center">Số lượng tồn kho</th>
                            <th className="px-3 py-2">Trạng thái</th>
                            <th className="px-4 py-2 text-right">Lưu nhanh</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {group.variants.map((row) => {
                            const isDirty = dirtyIds.has(row.id);
                            return (
                              <tr
                                key={row.id}
                                className={
                                  isDirty
                                    ? "bg-amber-50/60"
                                    : "hover:bg-slate-50/70"
                                }
                              >
                                <td className="px-4 py-2">
                                  <div className="flex items-center gap-2.5">
                                    <img
                                      src={row.imageUrl}
                                      alt={row.sku}
                                      className="h-9 w-9 shrink-0 rounded-lg border border-slate-200 bg-slate-50 object-cover"
                                    />
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5">
                                        <span className="font-bold text-slate-900">
                                          {row.color}
                                        </span>
                                        <span className="text-slate-300">·</span>
                                        <span className="font-semibold text-slate-700">
                                          {row.size}
                                        </span>
                                      </div>
                                      <div className="font-mono text-[10px] font-semibold text-teal-800">
                                        {row.sku}
                                      </div>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-3 py-2 text-right">
                                  <input
                                    type="number"
                                    value={row.wholesalePrice}
                                    onChange={(e) =>
                                      updateRow(row.id, {
                                        wholesalePrice: Math.max(
                                          0,
                                          parseInt(e.target.value || "0", 10)
                                        ),
                                      })
                                    }
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") saveOne(row);
                                    }}
                                    className="w-24 rounded-lg border border-slate-200 bg-white px-2 py-1 text-right font-bold tabular-nums text-teal-800"
                                  />
                                  <div className="mt-0.5 text-[10px] text-slate-400">
                                    {formatVnd(row.wholesalePrice)}
                                  </div>
                                </td>
                                <td className="px-3 py-2">
                                  <div className="flex items-center justify-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateRow(row.id, {
                                          stockQty: Math.max(0, row.stockQty - 1),
                                        })
                                      }
                                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white hover:bg-slate-100"
                                    >
                                      <Minus className="h-3.5 w-3.5" />
                                    </button>
                                    <input
                                      type="number"
                                      min={0}
                                      value={row.stockQty}
                                      onChange={(e) =>
                                        updateRow(row.id, {
                                          stockQty: Math.max(
                                            0,
                                            parseInt(e.target.value || "0", 10)
                                          ),
                                        })
                                      }
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter") saveOne(row);
                                      }}
                                      className="w-16 rounded-lg border border-slate-200 bg-white px-2 py-1 text-center font-bold tabular-nums"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateRow(row.id, {
                                          stockQty: row.stockQty + 1,
                                        })
                                      }
                                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100"
                                    >
                                      <Plus className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateRow(row.id, {
                                          stockQty: row.stockQty + 10,
                                        })
                                      }
                                      className="rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1 text-[10px] font-bold text-slate-600 hover:bg-teal-50 hover:text-teal-800"
                                    >
                                      +10
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateRow(row.id, { stockQty: 0 })
                                      }
                                      className="rounded-lg border border-rose-200 bg-rose-50 px-1.5 py-1 text-[10px] font-bold text-rose-700 hover:bg-rose-100"
                                    >
                                      Hết
                                    </button>
                                  </div>
                                </td>
                                <td className="px-3 py-2">
                                  <select
                                    value={row.stockStatus}
                                    onChange={(e) =>
                                      updateRow(row.id, {
                                        stockStatus: e.target.value,
                                      })
                                    }
                                    className={`rounded-lg border px-2 py-1 text-[11px] font-bold ${statusBadge(
                                      row.stockStatus
                                    )}`}
                                  >
                                    <option value="IN_STOCK">Còn hàng</option>
                                    <option value="LOW_STOCK">Sắp hết</option>
                                    <option value="OUT_OF_STOCK">Hết hàng</option>
                                    <option value="INCOMING">Sắp về</option>
                                  </select>
                                </td>
                                <td className="px-4 py-2 text-right">
                                  <button
                                    type="button"
                                    disabled={savingId === row.id}
                                    onClick={() => saveOne(row)}
                                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold text-white ${
                                      savedId === row.id
                                        ? "bg-emerald-600"
                                        : isDirty
                                          ? "bg-teal-700 hover:bg-teal-800"
                                          : "bg-slate-800 hover:bg-slate-900"
                                    }`}
                                  >
                                    {savedId === row.id ? (
                                      <Check className="h-3 w-3" />
                                    ) : (
                                      <Save className="h-3 w-3" />
                                    )}
                                    Lưu
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      )}

      {groupedProducts.length > groupLimit && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setGroupLimit((prev) => prev + 25)}
            className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs font-bold text-slate-700 hover:border-teal-600 hover:text-teal-700"
          >
            Xem thêm mã sản phẩm ({groupedProducts.length - groupLimit} mã còn lại)
          </button>
        </div>
      )}
    </div>
  );
}
