"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Search,
  Save,
  Check,
  Minus,
  Plus,
  Edit3,
  Radio,
  PackageCheck,
} from "lucide-react";
import { formatVnd, normalizeVietnamese } from "@/lib/text";

export interface InventoryRow {
  id: string;
  productId: string;
  productCode: string;
  productName: string;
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

export function AdminInventoryClient({
  initialItems,
  categories,
}: {
  initialItems: InventoryRow[];
  categories: Array<{ id: string; name: string }>;
}) {
  const [items, setItems] = useState(initialItems);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [limit, setLimit] = useState(50);

  const [dirtyIds, setDirtyIds] = useState<Set<string>>(() => new Set());
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [toast, setToast] = useState("");

  const counts = useMemo(() => {
    let inStock = 0;
    let low = 0;
    let out = 0;
    let incoming = 0;
    for (const it of items) {
      if (it.stockStatus === "IN_STOCK") inStock++;
      else if (it.stockStatus === "LOW_STOCK") low++;
      else if (it.stockStatus === "OUT_OF_STOCK") out++;
      else if (it.stockStatus === "INCOMING") incoming++;
    }
    return { inStock, low, out, incoming };
  }, [items]);

  const filtered = useMemo(() => {
    const q = normalizeVietnamese(search.trim());
    return items.filter((it) => {
      if (categoryFilter && it.categoryId !== categoryFilter) return false;
      if (statusFilter && it.stockStatus !== statusFilter) return false;
      if (q) {
        const hay = normalizeVietnamese(
          `${it.sku} ${it.productCode} ${it.productName} ${it.color} ${it.size}`
        );
        return hay.includes(q);
      }
      return true;
    });
  }, [items, search, categoryFilter, statusFilter]);

  const markDirty = (id: string) => {
    setDirtyIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const updateRow = (
    id: string,
    patch: Partial<Pick<InventoryRow, "stockQty" | "stockStatus" | "wholesalePrice">>
  ) => {
    markDirty(id);
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        const next = { ...it, ...patch };
        if (patch.stockQty !== undefined && patch.stockStatus === undefined) {
          next.stockStatus =
            patch.stockQty <= 0
              ? "OUT_OF_STOCK"
              : patch.stockQty < 10
                ? "LOW_STOCK"
                : "IN_STOCK";
        }
        return next;
      })
    );
  };

  const saveOne = async (row: InventoryRow) => {
    setSavingId(row.id);
    try {
      const res = await fetch(`/api/admin/variants/${row.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stockQty: row.stockQty,
          stockStatus: row.stockStatus,
          wholesalePrice: row.wholesalePrice,
        }),
      });
      if (res.ok) {
        setDirtyIds((prev) => {
          const next = new Set(prev);
          next.delete(row.id);
          return next;
        });
        setSavedId(row.id);
        setToast(`Đã cập nhật ${row.sku} (Tồn: ${row.stockQty}) — Đồng bộ tức thì tới khách hàng!`);
        setTimeout(() => setSavedId(null), 1500);
        setTimeout(() => setToast(""), 3000);
      }
    } finally {
      setSavingId(null);
    }
  };

  const saveAllDirty = async () => {
    if (dirtyIds.size === 0) return;
    setBulkSaving(true);
    try {
      const targets = items.filter((it) => dirtyIds.has(it.id));
      await Promise.all(targets.map((r) => saveOne(r)));
      setToast(
        `Đã lưu & đồng bộ thời gian thực ${targets.length} SKU tới toàn bộ khách hàng!`
      );
      setTimeout(() => setToast(""), 3500);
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
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900">
              Kho hàng & Điều chỉnh Tồn kho Tức thì
            </h1>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200">
              <Radio className="h-3 w-3 animate-pulse" />
              Đồng bộ Real-time
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Tìm nhanh theo mã SKU, phân loại màu/size hoặc danh mục — sửa tồn kho & giá sỉ cập nhật ngay lên trang khách hàng
          </p>
        </div>

        <Link
          href="/admin/products/new"
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-800"
        >
          <Plus className="h-4 w-4" />
          Thêm sản phẩm mới
        </Link>
      </div>

      {/* Status Quick Filter Pills */}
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
              setLimit(50);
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

      {/* Search + Category Filter */}
      <div className="grid grid-cols-1 gap-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 sm:grid-cols-3">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setLimit(50);
            }}
            placeholder="Tìm nhanh mã SKU (S01-HONG), tên mẫu, màu sắc, kích cỡ..."
            className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs focus:border-teal-600 focus:bg-white focus:outline-none"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setLimit(50);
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

      {/* MOBILE CARDS (< lg) — 1-Hand Fast Stock Adjustment */}
      <div className="space-y-2.5 lg:hidden">
        {filtered.slice(0, limit).map((row) => {
          const isDirty = dirtyIds.has(row.id);
          return (
            <div
              key={row.id}
              className={`rounded-2xl border p-3.5 shadow-2xs ${
                isDirty ? "border-amber-300 bg-amber-50/40" : "border-slate-200 bg-white"
              }`}
            >
              <div className="flex items-start gap-3">
                <img
                  src={row.imageUrl}
                  alt={row.sku}
                  className="h-14 w-14 shrink-0 rounded-xl border border-slate-200 bg-slate-50 object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-teal-800">
                      {row.sku}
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
                  <div className="mt-0.5 line-clamp-1 text-xs font-bold text-slate-900">
                    {row.productName}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {row.color} · {row.size} · {row.categoryName}
                  </div>
                </div>
                <Link
                  href={`/admin/products/${row.productId}/edit`}
                  className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:text-teal-700"
                  title="Sửa đầy đủ sản phẩm"
                >
                  <Edit3 className="h-4 w-4" />
                </Link>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[10px] font-semibold text-slate-500">
                    Tồn kho ({row.packUnit})
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        updateRow(row.id, { stockQty: Math.max(0, row.stockQty - 1) })
                      }
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 active:bg-slate-100"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <input
                      type="number"
                      min={0}
                      value={row.stockQty}
                      onChange={(e) =>
                        updateRow(row.id, {
                          stockQty: Math.max(0, parseInt(e.target.value || "0", 10)),
                        })
                      }
                      className="h-10 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white text-center text-sm font-bold tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateRow(row.id, { stockQty: row.stockQty + 1 })
                      }
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-teal-200 bg-teal-50 text-teal-800 active:bg-teal-100"
                    >
                      <Plus className="h-4 w-4" />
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
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-right text-sm font-bold tabular-nums text-teal-800"
                  />
                </div>
              </div>

              <div className="mt-2.5 flex items-center justify-between gap-2">
                <div className="flex gap-1">
                  {[5, 10, 50].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      onClick={() =>
                        updateRow(row.id, { stockQty: row.stockQty + delta })
                      }
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-700 active:bg-teal-50"
                    >
                      +{delta}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => updateRow(row.id, { stockQty: 0 })}
                    className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-700"
                  >
                    Hết
                  </button>
                </div>

                <button
                  type="button"
                  disabled={savingId === row.id}
                  onClick={() => saveOne(row)}
                  className={`inline-flex min-h-[38px] items-center gap-1 rounded-xl px-3.5 text-xs font-bold text-white ${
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

      {/* DESKTOP TABLE (>= lg) */}
      <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs lg:block">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Phân loại / SKU</th>
                <th className="px-3 py-3">Danh mục</th>
                <th className="px-3 py-3 text-right">Giá sỉ (₫)</th>
                <th className="px-3 py-3 text-center">Tồn kho nhanh</th>
                <th className="px-3 py-3">Trạng thái kho</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.slice(0, limit).map((row) => {
                const isDirty = dirtyIds.has(row.id);
                return (
                  <tr
                    key={row.id}
                    className={isDirty ? "bg-amber-50/60" : "hover:bg-slate-50/70"}
                  >
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <img
                          src={row.imageUrl}
                          alt={row.sku}
                          className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 bg-slate-50 object-cover"
                        />
                        <div className="min-w-0">
                          <div className="font-mono text-[11px] font-bold text-teal-800">
                            {row.sku}
                          </div>
                          <div className="max-w-[260px] truncate font-semibold text-slate-900">
                            {row.productName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {row.color} · {row.size}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">
                      {row.categoryName}
                    </td>
                    <td className="px-3 py-2.5 text-right">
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
                    <td className="px-3 py-2.5">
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
                            updateRow(row.id, { stockQty: row.stockQty + 1 })
                          }
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateRow(row.id, { stockQty: row.stockQty + 10 })
                          }
                          className="rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1 text-[10px] font-bold text-slate-600 hover:bg-teal-50 hover:text-teal-800"
                        >
                          +10
                        </button>
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <select
                        value={row.stockStatus}
                        onChange={(e) =>
                          updateRow(row.id, { stockStatus: e.target.value })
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
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          href={`/admin/products/${row.productId}/edit`}
                          className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:border-teal-600 hover:text-teal-700"
                        >
                          Sửa SP
                        </Link>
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
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {filtered.length > limit && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setLimit((prev) => prev + 60)}
            className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs font-bold text-slate-700 hover:border-teal-600 hover:text-teal-700"
          >
            Xem thêm phân loại ({filtered.length - limit} SKU còn lại)
          </button>
        </div>
      )}
    </div>
  );
}
