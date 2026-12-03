"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Save,
  Check,
  Plus,
  Layers,
  Tag,
  Eye,
  EyeOff,
  Trash2,
  X,
  ImagePlus,
  Edit3,
} from "lucide-react";
import { parseTierPrices } from "@/lib/text";
import {
  broadcastInventoryUpdate,
  subscribeInventoryUpdates,
} from "@/lib/inventory-sync";

export interface AdminVariantItem {
  id: string;
  sku: string;
  productName: string;
  variantName: string;
  color: string;
  size: string;
  imageUrl?: string;
  packUnit: string;
  moq: number;
  wholesalePrice: number;
  tierPricesJson: string;
  stockQty: number;
  stockStatus: string;
}

export interface AdminProductItem {
  id: string;
  code: string;
  name: string;
  categoryId: string;
  categoryName: string;
  imageUrl?: string;
  tags: string;
  isActive: boolean;
  variantCount: number;
}

export interface AdminCategoryItem {
  id: string;
  name: string;
  slug: string;
  sortOrder: number;
  productCount: number;
}

export function AdminProductsClient({
  initialVariants,
  initialProducts,
  initialCategories,
  initialStockFilter = "",
}: {
  initialVariants: AdminVariantItem[];
  initialProducts: AdminProductItem[];
  initialCategories: AdminCategoryItem[];
  initialStockFilter?: string;
}) {
  const [subTab, setSubTab] = useState<"variants" | "products" | "categories">(
    initialStockFilter ? "variants" : "products"
  );

  // Variants state
  const [variants, setVariants] = useState(initialVariants);
  const [search, setSearch] = useState("");
  const [stockFilter, setStockFilter] = useState(initialStockFilter);
  const [limit, setLimit] = useState(50);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [dirtyIds, setDirtyIds] = useState<Set<string>>(() => new Set());
  const dirtyIdsRef = useRef(dirtyIds);
  dirtyIdsRef.current = dirtyIds;
  const [bulkSaving, setBulkSaving] = useState(false);

  // Real-time sync with /admin/inventory across tabs
  useEffect(() => {
    const applyLive = (map: Record<string, { stockQty: number; stockStatus: string; wholesalePrice?: number }>) => {
      setVariants((prev) =>
        prev.map((v) => {
          if (dirtyIdsRef.current.has(v.id)) return v;
          const live = map[v.id];
          if (!live) return v;
          return {
            ...v,
            stockQty: live.stockQty,
            stockStatus: live.stockStatus,
            wholesalePrice:
              live.wholesalePrice !== undefined ? live.wholesalePrice : v.wholesalePrice,
          };
        })
      );
    };

    const unsub = subscribeInventoryUpdates((liveMap) => {
      if (liveMap) {
        applyLive(liveMap);
      } else {
        fetch("/api/products/live-stock", { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d?.variants) applyLive(d.variants);
          })
          .catch(() => {});
      }
    });
    return unsub;
  }, []);

  const markDirty = (id: string) => {
    setDirtyIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  // Tier Price modal
  const [tierModalVariant, setTierModalVariant] =
    useState<AdminVariantItem | null>(null);
  const [tierDraft, setTierDraft] = useState<
    Array<{ minQty: number; price: number }>
  >([]);
  const [savingTiers, setSavingTiers] = useState(false);

  // Products state
  const [products, setProducts] = useState(initialProducts);
  const [prodSearch, setProdSearch] = useState("");
  const [prodLimit, setProdLimit] = useState(50);
  const [uploadingVarId, setUploadingVarId] = useState<string | null>(null);
  const [showCreateProd, setShowCreateProd] = useState(false);
  const [creatingProd, setCreatingProd] = useState(false);
  const [createMsg, setCreateMsg] = useState("");
  const [newProd, setNewProd] = useState({
    code: "",
    name: "",
    categoryId: initialCategories[0]?.id || "",
    description: "",
    dimensions: "",
    colorsRaw: "Xanh lá, Hồng, Xám",
    sizesRaw: "Size M, Size L",
    wholesalePrice: "120000",
    stockQty: "30",
  });

  // Categories state
  const [categories, setCategories] = useState(initialCategories);
  const [newCatName, setNewCatName] = useState("");
  const [newCatOrder, setNewCatOrder] = useState("10");

  const filteredVariants = useMemo(() => {
    const q = search.trim().toLowerCase();
    return variants.filter((v) => {
      if (stockFilter && v.stockStatus !== stockFilter) return false;
      if (q) {
        return (
          v.sku.toLowerCase().includes(q) ||
          v.productName.toLowerCase().includes(q) ||
          v.color.toLowerCase().includes(q) ||
          v.size.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [variants, search, stockFilter]);

  const filteredProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q)
    );
  }, [products, prodSearch]);

  const handleSaveVariant = async (row: AdminVariantItem) => {
    const res = await fetch(`/api/admin/variants/${row.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        wholesalePrice: row.wholesalePrice,
        stockQty: row.stockQty,
        moq: row.moq,
        stockStatus: row.stockStatus,
      }),
    });
    if (res.ok) {
      setDirtyIds((prev) => {
        const next = new Set(prev);
        next.delete(row.id);
        return next;
      });
      broadcastInventoryUpdate({
        [row.id]: {
          stockQty: row.stockQty,
          stockStatus: row.stockStatus,
          wholesalePrice: row.wholesalePrice,
          imageUrl: row.imageUrl,
        },
      });
      setSavedId(row.id);
      setTimeout(() => setSavedId(null), 1200);
    }
  };

  const handleSaveAllDirty = async () => {
    if (dirtyIds.size === 0) return;
    setBulkSaving(true);
    try {
      const targets = variants.filter((v) => dirtyIds.has(v.id));
      await Promise.all(targets.map((row) => handleSaveVariant(row)));
    } finally {
      setBulkSaving(false);
    }
  };

  const handleUploadVariantImage = async (
    v: AdminVariantItem,
    file: File | undefined
  ) => {
    if (!file) return;
    setUploadingVarId(v.id);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const upRes = await fetch("/api/admin/upload", {
        method: "POST",
        body: fd,
      });
      const upData = await upRes.json();
      if (!upRes.ok || !upData.url) {
        setCreateMsg(upData.error || "Không thể tải ảnh phân loại lên R2");
        return;
      }
      const patchRes = await fetch(`/api/admin/variants/${v.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageUrl: upData.url }),
      });
      if (patchRes.ok) {
        setVariants((prev) =>
          prev.map((x) => (x.id === v.id ? { ...x, imageUrl: upData.url } : x))
        );
        setSavedId(v.id);
        setTimeout(() => setSavedId(null), 1200);
      }
    } finally {
      setUploadingVarId(null);
    }
  };

  const openTierModal = (v: AdminVariantItem) => {
    setTierModalVariant(v);
    setTierDraft(parseTierPrices(v.tierPricesJson));
  };

  const handleSaveTiers = async () => {
    if (!tierModalVariant) return;
    setSavingTiers(true);
    try {
      const clean = tierDraft.filter((t) => t.minQty > 0 && t.price > 0);
      const res = await fetch(`/api/admin/variants/${tierModalVariant.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tierPrices: clean }),
      });
      if (res.ok) {
        const json = JSON.stringify(clean.sort((a, b) => a.minQty - b.minQty));
        setVariants((prev) =>
          prev.map((x) =>
            x.id === tierModalVariant.id ? { ...x, tierPricesJson: json } : x
          )
        );
        setTierModalVariant(null);
      }
    } finally {
      setSavingTiers(false);
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingProd(true);
    setCreateMsg("");
    try {
      const res = await fetch("/api/admin/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...newProd,
          wholesalePrice: parseInt(newProd.wholesalePrice || "0", 10),
          stockQty: parseInt(newProd.stockQty || "0", 10),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCreateMsg(data.error || "Không thể tạo sản phẩm");
        return;
      }
      if (data.variants) {
        setVariants((prev) => [...data.variants, ...prev]);
      }
      setCreateMsg(
        `Đã tạo "${data.product?.name}" với ${data.variants?.length || 0} biến thể!`
      );
      setShowCreateProd(false);
      setNewProd((p) => ({ ...p, code: "", name: "", description: "" }));
    } finally {
      setCreatingProd(false);
    }
  };

  const handleToggleProduct = async (p: AdminProductItem) => {
    const res = await fetch(`/api/admin/products/${p.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !p.isActive }),
    });
    if (res.ok) {
      setProducts((prev) =>
        prev.map((x) => (x.id === p.id ? { ...x, isActive: !p.isActive } : x))
      );
    }
  };

  const handleUpdateProductTags = async (p: AdminProductItem, tags: string) => {
    await fetch(`/api/admin/products/${p.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tags }),
    });
    setProducts((prev) =>
      prev.map((x) => (x.id === p.id ? { ...x, tags } : x))
    );
  };

  const [uploadingProdId, setUploadingProdId] = useState<string | null>(null);
  const handleUploadProductImage = async (
    p: AdminProductItem,
    file: File | undefined
  ) => {
    if (!file) return;
    setUploadingProdId(p.id);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const upRes = await fetch("/api/admin/upload", {
        method: "POST",
        body: fd,
      });
      const upData = await upRes.json();
      if (!upRes.ok || !upData.url) {
        setCreateMsg(upData.error || "Không thể tải ảnh lên R2");
        return;
      }
      const patchRes = await fetch(`/api/admin/products/${p.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageUrl: upData.url }),
      });
      if (patchRes.ok) {
        setProducts((prev) =>
          prev.map((x) => (x.id === p.id ? { ...x, imageUrl: upData.url } : x))
        );
        setCreateMsg(
          `Đã cập nhật ảnh cho "${p.name}" (${upData.backend === "r2" ? "Cloudflare R2" : "Local"})!`
        );
      }
    } finally {
      setUploadingProdId(null);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    const res = await fetch("/api/admin/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newCatName.trim(),
        sortOrder: parseInt(newCatOrder || "10", 10),
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setCategories((prev) => [
        ...prev,
        {
          id: data.category.id,
          name: data.category.name,
          slug: data.category.slug,
          sortOrder: data.category.sortOrder,
          productCount: 0,
        },
      ]);
      setNewCatName("");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Sản phẩm, Biến thể & Tồn kho
          </h1>
          <p className="text-xs text-slate-500">
            Quản lý giá sỉ, bảng giá theo bậc số lượng, tồn kho Màu × Size và danh mục
          </p>
        </div>

        <div className="flex rounded-xl border border-slate-200 bg-white p-1 text-xs">
          {[
            { id: "variants", label: `Kho & SKU (${variants.length})` },
            { id: "products", label: `Sản phẩm (${products.length})` },
            { id: "categories", label: `Danh mục (${categories.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() =>
                setSubTab(t.id as "variants" | "products" | "categories")
              }
              className={`rounded-lg px-3 py-1.5 font-bold ${
                subTab === t.id
                  ? "bg-teal-700 text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Sub-tab 1: Variants & Inventory */}
      {subTab === "variants" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white p-3.5">
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setLimit(50);
                }}
                placeholder="Tìm mã SKU, tên sản phẩm, màu sắc, size..."
                className="w-full max-w-sm rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs focus:border-teal-600 focus:bg-white focus:outline-none"
              />
              <select
                value={stockFilter}
                onChange={(e) => setStockFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
              >
                <option value="">Tất cả trạng thái kho</option>
                <option value="IN_STOCK">Còn hàng</option>
                <option value="LOW_STOCK">Sắp hết hàng</option>
                <option value="OUT_OF_STOCK">Hết hàng</option>
                <option value="INCOMING">Hàng sắp về</option>
              </select>
            </div>
            <span className="text-xs text-slate-500">
              {Math.min(limit, filteredVariants.length)} / {filteredVariants.length} SKU
            </span>
          </div>

          {dirtyIds.size > 0 && (
            <div className="sticky top-[68px] z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs shadow-sm">
              <span className="font-bold text-amber-950">
                Có {dirtyIds.size} SKU đã chỉnh sửa chưa lưu
              </span>
              <button
                type="button"
                disabled={bulkSaving}
                onClick={handleSaveAllDirty}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                {bulkSaving ? "Đang lưu..." : `Lưu tất cả (${dirtyIds.size} SKU)`}
              </button>
            </div>
          )}

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">SKU / Sản phẩm</th>
                    <th className="px-3 py-3 text-right">Giá sỉ (VND)</th>
                    <th className="px-3 py-3 text-center">Bậc giá</th>
                    <th className="px-3 py-3 text-right">Tồn kho</th>
                    <th className="px-3 py-3">Trạng thái</th>
                    <th className="px-3 py-3 text-right">MOQ</th>
                    <th className="px-4 py-3 text-right">Lưu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredVariants.slice(0, limit).map((v) => {
                    const tiers = parseTierPrices(v.tierPricesJson);
                    const isDirty = dirtyIds.has(v.id);
                    return (
                      <tr
                        key={v.id}
                        className={
                          isDirty ? "bg-amber-50/60" : "hover:bg-slate-50/70"
                        }
                      >
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <label
                              title="Bấm để tải ảnh riêng cho phân loại này lên Cloudflare R2"
                              className="group relative h-11 w-11 shrink-0 cursor-pointer overflow-hidden rounded-lg border border-slate-200 bg-slate-50"
                            >
                              {v.imageUrl ? (
                                <img
                                  src={v.imageUrl}
                                  alt={v.variantName}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center text-[9px] text-slate-400">
                                  R2
                                </div>
                              )}
                              <span className="absolute inset-0 flex items-center justify-center bg-slate-900/60 text-[9px] font-bold text-white opacity-0 transition-opacity group-hover:opacity-100">
                                {uploadingVarId === v.id ? "..." : "Đổi"}
                              </span>
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                className="hidden"
                                onChange={(e) =>
                                  handleUploadVariantImage(v, e.target.files?.[0])
                                }
                              />
                            </label>
                            <div className="min-w-0">
                              <div className="font-mono text-[11px] font-bold text-teal-800">
                                {v.sku}
                              </div>
                              <div className="font-semibold text-slate-900">
                                {v.productName}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {v.color} · {v.size || v.variantName}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <input
                            type="number"
                            value={v.wholesalePrice}
                            onChange={(e) => {
                              markDirty(v.id);
                              setVariants((prev) =>
                                prev.map((x) =>
                                  x.id === v.id
                                    ? {
                                        ...x,
                                        wholesalePrice: Math.max(
                                          0,
                                          parseInt(e.target.value || "0", 10)
                                        ),
                                      }
                                    : x
                                )
                              );
                            }}
                            className="w-24 rounded-lg border border-slate-200 px-2 py-1 text-right font-bold tabular-nums"
                          />
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => openTierModal(v)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-teal-600 hover:text-teal-700"
                          >
                            <Layers className="h-3 w-3" />
                            {tiers.length > 0 ? `${tiers.length} bậc` : "Thiết lập"}
                          </button>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <input
                            type="number"
                            value={v.stockQty}
                            onChange={(e) => {
                              const nextQty = Math.max(
                                0,
                                parseInt(e.target.value || "0", 10)
                              );
                              const nextStatus =
                                nextQty === 0
                                  ? "OUT_OF_STOCK"
                                  : nextQty < 10
                                    ? "LOW_STOCK"
                                    : "IN_STOCK";
                              markDirty(v.id);
                              setVariants((prev) =>
                                prev.map((x) =>
                                  x.id === v.id
                                    ? {
                                        ...x,
                                        stockQty: nextQty,
                                        stockStatus: nextStatus,
                                      }
                                    : x
                                )
                              );
                            }}
                            className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-right font-bold tabular-nums"
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <select
                            value={v.stockStatus}
                            onChange={(e) =>
                              setVariants((prev) =>
                                prev.map((x) =>
                                  x.id === v.id
                                    ? { ...x, stockStatus: e.target.value }
                                    : x
                                )
                              )
                            }
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold"
                          >
                            <option value="IN_STOCK">Còn hàng</option>
                            <option value="LOW_STOCK">Sắp hết</option>
                            <option value="OUT_OF_STOCK">Hết hàng</option>
                            <option value="INCOMING">Sắp về</option>
                          </select>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <input
                            type="number"
                            min={1}
                            value={v.moq}
                            onChange={(e) =>
                              setVariants((prev) =>
                                prev.map((x) =>
                                  x.id === v.id
                                    ? {
                                        ...x,
                                        moq: Math.max(
                                          1,
                                          parseInt(e.target.value || "1", 10)
                                        ),
                                      }
                                    : x
                                )
                              )
                            }
                            className="w-14 rounded-lg border border-slate-200 px-2 py-1 text-right font-bold tabular-nums"
                          />
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleSaveVariant(v)}
                            className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-teal-800"
                          >
                            {savedId === v.id ? (
                              <>
                                <Check className="h-3.5 w-3.5" />
                                Đã lưu
                              </>
                            ) : (
                              <>
                                <Save className="h-3.5 w-3.5" />
                                Lưu
                              </>
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {limit < filteredVariants.length && (
              <div className="border-t border-slate-100 p-3 text-center">
                <button
                  type="button"
                  onClick={() => setLimit((n) => n + 50)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Xem thêm 50 SKU ({limit}/{filteredVariants.length})
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sub-tab 2: Products CRUD */}
      {subTab === "products" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3.5">
            <input
              type="search"
              value={prodSearch}
              onChange={(e) => {
                setProdSearch(e.target.value);
                setProdLimit(50);
              }}
              placeholder="Tìm tên sản phẩm, mã SP, danh mục..."
              className="w-full max-w-sm rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs"
            />
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/admin/products/new"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm sản phẩm đầy đủ
              </Link>
              <button
                type="button"
                onClick={() => setShowCreateProd((s) => !s)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                {showCreateProd ? "Đóng form nhanh" : "Tạo nhanh"}
              </button>
            </div>
          </div>

          {createMsg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
              {createMsg}
            </div>
          )}

          {showCreateProd && (
            <form
              onSubmit={handleCreateProduct}
              className="grid grid-cols-1 gap-3 rounded-2xl border border-teal-200 bg-white p-5 text-xs sm:grid-cols-2 lg:grid-cols-3"
            >
              <input
                type="text"
                required
                placeholder="Mã sản phẩm (VD: B99) *"
                value={newProd.code}
                onChange={(e) => setNewProd({ ...newProd, code: e.target.value })}
                className="rounded-xl border border-slate-200 px-3 py-2 font-mono"
              />
              <input
                type="text"
                required
                placeholder="Tên sản phẩm *"
                value={newProd.name}
                onChange={(e) => setNewProd({ ...newProd, name: e.target.value })}
                className="rounded-xl border border-slate-200 px-3 py-2 sm:col-span-2"
              />
              <select
                value={newProd.categoryId}
                onChange={(e) =>
                  setNewProd({ ...newProd, categoryId: e.target.value })
                }
                className="rounded-xl border border-slate-200 bg-white px-3 py-2"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Các màu (cách nhau dấu phẩy)"
                value={newProd.colorsRaw}
                onChange={(e) =>
                  setNewProd({ ...newProd, colorsRaw: e.target.value })
                }
                className="rounded-xl border border-slate-200 px-3 py-2"
              />
              <input
                type="text"
                placeholder="Các size (cách nhau dấu phẩy)"
                value={newProd.sizesRaw}
                onChange={(e) =>
                  setNewProd({ ...newProd, sizesRaw: e.target.value })
                }
                className="rounded-xl border border-slate-200 px-3 py-2"
              />
              <input
                type="number"
                required
                placeholder="Giá sỉ mặc định (VND)"
                value={newProd.wholesalePrice}
                onChange={(e) =>
                  setNewProd({ ...newProd, wholesalePrice: e.target.value })
                }
                className="rounded-xl border border-slate-200 px-3 py-2"
              />
              <input
                type="number"
                required
                placeholder="Tồn kho mỗi phân loại"
                value={newProd.stockQty}
                onChange={(e) =>
                  setNewProd({ ...newProd, stockQty: e.target.value })
                }
                className="rounded-xl border border-slate-200 px-3 py-2"
              />
              <button
                type="submit"
                disabled={creatingProd}
                className="rounded-xl bg-teal-700 px-4 py-2 font-bold text-white hover:bg-teal-800 disabled:opacity-60"
              >
                {creatingProd ? "Đang tạo..." : "Tạo sản phẩm & Ma trận SKU"}
              </button>
            </form>
          )}

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="divide-y divide-slate-100">
              {filteredProducts.slice(0, prodLimit).map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                >
                  <div className="flex items-center gap-3">
                    {p.imageUrl ? (
                      <img
                        src={p.imageUrl}
                        alt={p.name}
                        className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 object-cover"
                      />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[10px] text-slate-400">
                        No img
                      </div>
                    )}
                    <div>
                      <div className="flex items-center gap-2">
                        {p.code && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                            {p.code}
                          </span>
                        )}
                        <span className="font-bold text-slate-900">{p.name}</span>
                        {!p.isActive && (
                          <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                            Đang ẩn
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {p.categoryName} · {p.variantCount} biến thể
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/admin/products/${p.id}/edit`}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-teal-700"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Sửa / Xóa
                    </Link>
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:border-teal-600 hover:text-teal-700">
                      <ImagePlus className="h-3.5 w-3.5" />
                      {uploadingProdId === p.id ? "Đang tải..." : "Đổi ảnh R2"}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) =>
                          handleUploadProductImage(p, e.target.files?.[0])
                        }
                      />
                    </label>
                    <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1">
                      <Tag className="h-3 w-3 text-slate-400" />
                      <input
                        type="text"
                        defaultValue={p.tags}
                        onBlur={(e) => {
                          if (e.target.value !== p.tags) {
                            handleUpdateProductTags(p, e.target.value);
                          }
                        }}
                        placeholder="bestseller,new,promo"
                        className="w-36 bg-transparent text-[11px] focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleProduct(p)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold ${
                        p.isActive
                          ? "border-slate-200 text-slate-600 hover:bg-rose-50 hover:text-rose-700"
                          : "border-emerald-200 bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      {p.isActive ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" />
                          Ẩn SP
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5" />
                          Hiện SP
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>
            {prodLimit < filteredProducts.length && (
              <div className="border-t border-slate-100 p-3 text-center">
                <button
                  type="button"
                  onClick={() => setProdLimit((n) => n + 50)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Xem thêm 50 sản phẩm ({prodLimit}/{filteredProducts.length})
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sub-tab 3: Categories */}
      {subTab === "categories" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <form
            onSubmit={handleAddCategory}
            className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-xs lg:col-span-4"
          >
            <h2 className="text-sm font-bold text-slate-900">
              Thêm danh mục mới
            </h2>
            <input
              type="text"
              required
              placeholder="Tên danh mục *"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2"
            />
            <input
              type="number"
              min={0}
              placeholder="Thứ tự hiển thị"
              value={newCatOrder}
              onChange={(e) => setNewCatOrder(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-teal-700 py-2.5 font-bold text-white hover:bg-teal-800"
            >
              Thêm danh mục
            </button>
          </form>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white lg:col-span-8">
            <div className="divide-y divide-slate-100 text-xs">
              {categories.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between px-4 py-3"
                >
                  <div>
                    <div className="font-bold text-slate-900">{c.name}</div>
                    <div className="font-mono text-[11px] text-slate-400">
                      /{c.slug} · Thứ tự: {c.sortOrder}
                    </div>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700">
                    {c.productCount} sản phẩm
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tier Pricing Modal */}
      {tierModalVariant && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Bảng giá theo bậc số lượng
                </h3>
                <p className="font-mono text-[11px] text-teal-700">
                  {tierModalVariant.sku} · {tierModalVariant.productName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTierModalVariant(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              {tierDraft.map((t, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    value={t.minQty}
                    onChange={(e) =>
                      setTierDraft((prev) =>
                        prev.map((x, i) =>
                          i === idx
                            ? { ...x, minQty: parseInt(e.target.value || "1", 10) }
                            : x
                        )
                      )
                    }
                    placeholder="Từ SL"
                    className="w-24 rounded-lg border border-slate-200 px-2.5 py-1.5"
                  />
                  <span className="text-slate-400">→</span>
                  <input
                    type="number"
                    min={1000}
                    step={1000}
                    value={t.price}
                    onChange={(e) =>
                      setTierDraft((prev) =>
                        prev.map((x, i) =>
                          i === idx
                            ? { ...x, price: parseInt(e.target.value || "0", 10) }
                            : x
                        )
                      )
                    }
                    placeholder="Đơn giá (VND)"
                    className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-bold tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setTierDraft((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}

              <button
                type="button"
                onClick={() =>
                  setTierDraft((prev) => [
                    ...prev,
                    {
                      minQty: (prev[prev.length - 1]?.minQty || 5) + 10,
                      price: Math.max(
                        1000,
                        Math.round(tierModalVariant.wholesalePrice * 0.95)
                      ),
                    },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg border border-dashed border-teal-400 px-3 py-1.5 font-bold text-teal-700 hover:bg-teal-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm bậc giá
              </button>
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-3 text-xs">
              <button
                type="button"
                onClick={() => setTierModalVariant(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={savingTiers}
                onClick={handleSaveTiers}
                className="rounded-xl bg-teal-700 px-4 py-2 font-bold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                {savingTiers ? "Đang lưu..." : "Lưu bậc giá"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
