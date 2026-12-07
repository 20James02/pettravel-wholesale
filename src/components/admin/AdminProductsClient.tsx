"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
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
import { normalizeVietnamese, parseTierPrices } from "@/lib/text";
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
  totalStock?: number;
}

export interface AdminCategoryItem {
  id: string;
  name: string;
  slug: string;
  sortOrder: number;
  productCount: number;
}

export interface AdminTagItem {
  id: string;
  slug: string;
  name: string;
  color: string;
  sortOrder: number;
  isActive: boolean;
  productCount: number;
}

const TAG_COLOR_OPTIONS = [
  { value: "blue", label: "Xanh dương", cls: "bg-blue-100 text-blue-800 border-blue-200" },
  { value: "teal", label: "Xanh ngọc", cls: "bg-teal-100 text-teal-800 border-teal-200" },
  { value: "emerald", label: "Xanh lá", cls: "bg-emerald-100 text-emerald-800 border-emerald-200" },
  { value: "amber", label: "Vàng cam", cls: "bg-amber-100 text-amber-800 border-amber-200" },
  { value: "rose", label: "Đỏ hồng", cls: "bg-rose-100 text-rose-800 border-rose-200" },
  { value: "violet", label: "Tím", cls: "bg-violet-100 text-violet-800 border-violet-200" },
  { value: "slate", label: "Xám đậm", cls: "bg-slate-200 text-slate-800 border-slate-300" },
];

export function AdminProductsClient({
  initialVariants,
  initialProducts,
  initialCategories,
  initialTags = [],
  initialStockFilter = "",
}: {
  initialVariants: AdminVariantItem[];
  initialProducts: AdminProductItem[];
  initialCategories: AdminCategoryItem[];
  initialTags?: AdminTagItem[];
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
  const [prodCatFilter, setProdCatFilter] = useState("");
  const [prodTagFilter, setProdTagFilter] = useState("");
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

  // Categories & Tags state
  const [categories, setCategories] = useState(initialCategories);
  const [newCatName, setNewCatName] = useState("");
  const [newCatOrder, setNewCatOrder] = useState("10");
  const [catMsg, setCatMsg] = useState("");

  const [tagsList, setTagsList] = useState<AdminTagItem[]>(initialTags);
  const [newTagName, setNewTagName] = useState("");
  const [newTagColor, setNewTagColor] = useState("teal");
  const [newTagOrder, setNewTagOrder] = useState("10");
  const [tagMsg, setTagMsg] = useState("");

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
    const q = normalizeVietnamese(prodSearch.trim());
    const list = products.filter((p) => {
      if (prodCatFilter && p.categoryId !== prodCatFilter) return false;
      if (prodTagFilter) {
        const pTags = (p.tags || "")
          .split(",")
          .map((s) => s.trim().toLowerCase());
        if (!pTags.includes(prodTagFilter.toLowerCase())) return false;
      }
      if (q) {
        const hay = normalizeVietnamese(`${p.code} ${p.name} ${p.categoryName}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return [...list].sort((a, b) =>
      a.code.localeCompare(b.code, "vi", { numeric: true })
    );
  }, [products, prodSearch, prodCatFilter, prodTagFilter]);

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
      setCatMsg("Đã thêm danh mục mới!");
      setTimeout(() => setCatMsg(""), 2500);
    }
  };

  const handleSaveCategory = async (cat: AdminCategoryItem) => {
    const res = await fetch("/api/admin/categories", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: cat.id,
        name: cat.name,
        sortOrder: cat.sortOrder,
      }),
    });
    if (res.ok) {
      setCatMsg(`Đã cập nhật danh mục "${cat.name}"`);
      setTimeout(() => setCatMsg(""), 2500);
    }
  };

  const handleDeleteCategory = async (cat: AdminCategoryItem) => {
    if (!window.confirm(`Xóa danh mục "${cat.name}"?`)) return;
    const res = await fetch(`/api/admin/categories?id=${cat.id}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) {
      setCatMsg(data.error || "Không thể xóa danh mục");
      return;
    }
    setCategories((prev) => prev.filter((c) => c.id !== cat.id));
    setCatMsg(`Đã xóa danh mục "${cat.name}"`);
    setTimeout(() => setCatMsg(""), 2500);
  };

  const handleAddTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTagName.trim()) return;
    const res = await fetch("/api/admin/tags", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newTagName.trim(),
        color: newTagColor,
        sortOrder: parseInt(newTagOrder || "10", 10),
      }),
    });
    const data = await res.json();
    if (res.ok && data.tag) {
      setTagsList((prev) => [...prev, data.tag]);
      setNewTagName("");
      setTagMsg(`Đã tạo thẻ tag "${data.tag.name}"`);
      setTimeout(() => setTagMsg(""), 2500);
    } else {
      setTagMsg(data.error || "Không thể tạo thẻ tag");
    }
  };

  const handleSaveTag = async (tag: AdminTagItem) => {
    const res = await fetch("/api/admin/tags", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: tag.id,
        name: tag.name,
        color: tag.color,
        sortOrder: tag.sortOrder,
        isActive: tag.isActive,
      }),
    });
    if (res.ok) {
      setTagMsg(`Đã cập nhật tag "${tag.name}"`);
      setTimeout(() => setTagMsg(""), 2500);
    }
  };

  const handleDeleteTag = async (tag: AdminTagItem) => {
    if (
      !window.confirm(
        `Xóa thẻ tag "${tag.name}"? Thẻ này cũng sẽ được gỡ khỏi ${tag.productCount} sản phẩm.`
      )
    ) {
      return;
    }
    const res = await fetch(`/api/admin/tags?id=${tag.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setTagsList((prev) => prev.filter((t) => t.id !== tag.id));
      setProducts((prev) =>
        prev.map((p) => ({
          ...p,
          tags: p.tags
            .split(",")
            .map((s) => s.trim())
            .filter((s) => s && s.toLowerCase() !== tag.slug.toLowerCase())
            .join(","),
        }))
      );
      setTagMsg(`Đã xóa thẻ tag "${tag.name}"`);
      setTimeout(() => setTagMsg(""), 2500);
    }
  };

  const handleToggleProductTag = async (
    p: AdminProductItem,
    slug: string
  ) => {
    const set = new Set(
      (p.tags || "")
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
    );
    const key = slug.toLowerCase();
    const adding = !set.has(key);
    if (adding) set.add(key);
    else set.delete(key);
    const nextTags = Array.from(set).join(",");
    await handleUpdateProductTags(p, nextTags);
    setTagsList((prev) =>
      prev.map((t) =>
        t.slug.toLowerCase() === key
          ? { ...t, productCount: Math.max(0, t.productCount + (adding ? 1 : -1)) }
          : t
      )
    );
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

        <div className="grid w-full grid-cols-3 rounded-xl border border-slate-200 bg-white p-1 text-[11px] sm:flex sm:w-auto sm:text-xs">
          {[
            {
              id: "variants",
              shortLabel: `SKU (${variants.length})`,
              label: `Kho & SKU (${variants.length})`,
            },
            {
              id: "products",
              shortLabel: `SP (${products.length})`,
              label: `Sản phẩm (${products.length})`,
            },
            {
              id: "categories",
              shortLabel: `Danh mục (${categories.length})`,
              label: `Danh mục & Tag (${categories.length}/${tagsList.length})`,
            },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() =>
                setSubTab(t.id as "variants" | "products" | "categories")
              }
              className={`relative min-w-0 overflow-hidden rounded-lg px-1.5 py-2 text-center font-bold transition-colors sm:px-3 sm:py-1.5 ${
                subTab === t.id
                  ? "text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {subTab === t.id && (
                <motion.span
                  layoutId="admin-products-subtab"
                  className="absolute inset-0 rounded-lg bg-teal-700 shadow-2xs"
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                />
              )}
              <span className="relative z-10 block truncate sm:hidden">
                {t.shortLabel}
              </span>
              <span className="relative z-10 hidden truncate sm:block">
                {t.label}
              </span>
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
        <motion.div
          key="tab-products"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="space-y-3"
        >
          <div className="flex flex-col gap-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                type="search"
                value={prodSearch}
                onChange={(e) => {
                  setProdSearch(e.target.value);
                  setProdLimit(50);
                }}
                placeholder="Tìm tên sản phẩm, mã SP..."
                className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs focus:border-teal-600 focus:bg-white focus:outline-none"
              />
              <select
                value={prodCatFilter}
                onChange={(e) => {
                  setProdCatFilter(e.target.value);
                  setProdLimit(50);
                }}
                className="min-h-[38px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
              >
                <option value="">Tất cả danh mục ({categories.length})</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.productCount})
                  </option>
                ))}
              </select>
              <select
                value={prodTagFilter}
                onChange={(e) => {
                  setProdTagFilter(e.target.value);
                  setProdLimit(50);
                }}
                className="min-h-[38px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
              >
                <option value="">Tất cả thẻ Tag ({tagsList.length})</option>
                {tagsList.map((t) => (
                  <option key={t.id} value={t.slug}>
                    #{t.name} ({t.productCount})
                  </option>
                ))}
              </select>
            </div>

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

          <AnimatePresence initial={false}>
            {showCreateProd && (
              <motion.form
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2 }}
                onSubmit={handleCreateProduct}
                className="grid grid-cols-1 gap-3 overflow-hidden rounded-2xl border border-teal-200 bg-white p-5 text-xs sm:grid-cols-2 lg:grid-cols-3"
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
              </motion.form>
            )}
          </AnimatePresence>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-2 text-[11px] font-semibold text-slate-500">
              <span>
                Hiển thị {Math.min(prodLimit, filteredProducts.length)}/{filteredProducts.length} sản phẩm
              </span>
              {(prodCatFilter || prodTagFilter || prodSearch) && (
                <button
                  type="button"
                  onClick={() => {
                    setProdSearch("");
                    setProdCatFilter("");
                    setProdTagFilter("");
                  }}
                  className="font-bold text-teal-700 hover:underline"
                >
                  Xóa bộ lọc
                </button>
              )}
            </div>
            <div className="divide-y divide-slate-100">
              {filteredProducts.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Không có sản phẩm nào khớp bộ lọc.
                </div>
              ) : (
                filteredProducts.slice(0, prodLimit).map((p) => (
                  <div
                    key={p.id}
                    className="space-y-2.5 px-4 py-3.5 text-xs transition-colors hover:bg-slate-50/60"
                  >
                    {/* Top Row: Thumbnail + Info + Action Buttons */}
                    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        {p.imageUrl ? (
                          <img
                            src={p.imageUrl}
                            alt={p.name}
                            className="h-12 w-12 shrink-0 rounded-xl border border-slate-200 bg-white object-cover"
                          />
                        ) : (
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[10px] text-slate-400">
                            No img
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {p.code && (
                              <span className="shrink-0 rounded-md bg-teal-700 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                                {p.code}
                              </span>
                            )}
                            <span className="line-clamp-2 font-bold text-slate-900">
                              {p.name}
                            </span>
                            {!p.isActive && (
                              <span className="shrink-0 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                                Đang ẩn
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                            <span>{p.categoryName}</span>
                            <span>·</span>
                            <span>{p.variantCount} phân loại</span>
                            {typeof p.totalStock === "number" && (
                              <>
                                <span>·</span>
                                <span
                                  className={`font-bold ${
                                    p.totalStock <= 0
                                      ? "text-rose-600"
                                      : p.totalStock < 15
                                        ? "text-amber-700"
                                        : "text-emerald-700"
                                  }`}
                                >
                                  Tồn: {p.totalStock.toLocaleString("vi-VN")}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        <Link
                          href={`/admin/products/${p.id}/edit`}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-teal-700"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Sửa / Xóa
                        </Link>
                        <label className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:border-teal-600 hover:text-teal-700">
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
                        <button
                          type="button"
                          onClick={() => handleToggleProduct(p)}
                          className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold ${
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

                    {/* Bottom Row: Clean Dedicated 1-Click Tag Bar */}
                    {tagsList.some((t) => t.isActive) && (
                      <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100/80 pt-2">
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-slate-400">
                          <Tag className="h-3 w-3" />
                          Tag:
                        </span>
                        {tagsList
                          .filter((t) => t.isActive)
                          .map((t) => {
                            const pTags = (p.tags || "")
                              .split(",")
                              .map((s) => s.trim().toLowerCase());
                            const active = pTags.includes(t.slug.toLowerCase());
                            return (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => handleToggleProductTag(p, t.slug)}
                                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold transition-colors ${
                                  active
                                    ? "border-teal-700 bg-teal-700 text-white"
                                    : "border-slate-200 bg-white text-slate-500 hover:border-teal-500 hover:text-teal-700"
                                }`}
                                title={`Bấm để ${active ? "gỡ" : "gắn"} tag ${t.name}`}
                              >
                                {active ? "✓ " : "+ "}
                                {t.name}
                              </button>
                            );
                          })}
                      </div>
                    )}
                  </div>
                ))
              )}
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
        </motion.div>
      )}

      {/* Sub-tab 3: Categories & Product Tags */}
      {subTab === "categories" && (
        <div className="space-y-6">
          {/* Categories Management */}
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
              {catMsg && (
                <div className="rounded-lg bg-teal-50 px-3 py-2 text-[11px] font-semibold text-teal-800">
                  {catMsg}
                </div>
              )}
              <button
                type="submit"
                className="w-full rounded-xl bg-teal-700 py-2.5 font-bold text-white hover:bg-teal-800"
              >
                Thêm danh mục
              </button>
            </form>

            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white lg:col-span-8">
              <div className="border-b border-slate-100 bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-700">
                Danh sách danh mục ({categories.length})
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {categories.map((c) => (
                  <div
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                  >
                    <div className="flex min-w-[200px] flex-1 items-center gap-2">
                      <input
                        type="text"
                        value={c.name}
                        onChange={(e) =>
                          setCategories((prev) =>
                            prev.map((x) =>
                              x.id === c.id ? { ...x, name: e.target.value } : x
                            )
                          )
                        }
                        className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-900 focus:border-teal-600 focus:outline-none"
                      />
                      <input
                        type="number"
                        min={0}
                        value={c.sortOrder}
                        onChange={(e) =>
                          setCategories((prev) =>
                            prev.map((x) =>
                              x.id === c.id
                                ? { ...x, sortOrder: parseInt(e.target.value || "0", 10) }
                                : x
                            )
                          )
                        }
                        className="w-16 rounded-lg border border-slate-200 px-2 py-1.5 text-center text-xs font-semibold"
                        title="Thứ tự hiển thị"
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700">
                        {c.productCount} SP
                      </span>
                      <button
                        type="button"
                        onClick={() => handleSaveCategory(c)}
                        className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-teal-800"
                      >
                        <Save className="h-3 w-3" /> Lưu
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCategory(c)}
                        className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                        title="Xóa danh mục"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Product Tags Management */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <form
              onSubmit={handleAddTag}
              className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-xs lg:col-span-4"
            >
              <div className="flex items-center gap-1.5">
                <Tag className="h-4 w-4 text-teal-700" />
                <h2 className="text-sm font-bold text-slate-900">
                  Thêm thẻ Tag sản phẩm
                </h2>
              </div>
              <input
                type="text"
                required
                placeholder="Tên thẻ tag (VD: Mới về, Bán chạy, Xả kho) *"
                value={newTagName}
                onChange={(e) => setNewTagName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={newTagColor}
                  onChange={(e) => setNewTagColor(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-semibold text-slate-700"
                >
                  {TAG_COLOR_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      Màu: {opt.label}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={0}
                  placeholder="Thứ tự"
                  value={newTagOrder}
                  onChange={(e) => setNewTagOrder(e.target.value)}
                  className="rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
              {tagMsg && (
                <div className="rounded-lg bg-teal-50 px-3 py-2 text-[11px] font-semibold text-teal-800">
                  {tagMsg}
                </div>
              )}
              <button
                type="submit"
                className="w-full rounded-xl bg-slate-900 py-2.5 font-bold text-white hover:bg-slate-800"
              >
                Thêm thẻ Tag
              </button>
            </form>

            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white lg:col-span-8">
              <div className="border-b border-slate-100 bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-700">
                Quản lý thẻ Tag ({tagsList.length}) — Gắn 1 chạm tại tab Sản phẩm
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {tagsList.map((t) => {
                  const colorMeta =
                    TAG_COLOR_OPTIONS.find((o) => o.value === t.color) ||
                    TAG_COLOR_OPTIONS[1];
                  return (
                    <div
                      key={t.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                    >
                      <div className="flex min-w-[220px] flex-1 flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${colorMeta.cls}`}
                        >
                          #{t.slug}
                        </span>
                        <input
                          type="text"
                          value={t.name}
                          onChange={(e) =>
                            setTagsList((prev) =>
                              prev.map((x) =>
                                x.id === t.id ? { ...x, name: e.target.value } : x
                              )
                            )
                          }
                          className="min-w-[120px] flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-900 focus:border-teal-600 focus:outline-none"
                        />
                        <select
                          value={t.color}
                          onChange={(e) =>
                            setTagsList((prev) =>
                              prev.map((x) =>
                                x.id === t.id ? { ...x, color: e.target.value } : x
                              )
                            )
                          }
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-semibold"
                        >
                          {TAG_COLOR_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={0}
                          value={t.sortOrder}
                          onChange={(e) =>
                            setTagsList((prev) =>
                              prev.map((x) =>
                                x.id === t.id
                                  ? { ...x, sortOrder: parseInt(e.target.value || "0", 10) }
                                  : x
                              )
                            )
                          }
                          className="w-14 rounded-lg border border-slate-200 px-2 py-1.5 text-center text-xs font-semibold"
                          title="Thứ tự"
                        />
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700">
                          {t.productCount} SP
                        </span>
                        <button
                          type="button"
                          onClick={() => handleSaveTag(t)}
                          className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-teal-800"
                        >
                          <Save className="h-3 w-3" /> Lưu
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteTag(t)}
                          className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                          title="Xóa tag"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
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
