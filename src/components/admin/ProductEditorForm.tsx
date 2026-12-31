"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Save,
  Trash2,
  Plus,
  ImagePlus,
  Star,
  X,
  Layers,
  Sparkles,
  AlertTriangle,
  Check,
} from "lucide-react";
import { normalizeVietnamese } from "@/lib/text";
import { broadcastInventoryUpdate } from "@/lib/inventory-sync";

export interface CategoryOption {
  id: string;
  name: string;
}

export interface VariantDraft {
  id?: string;
  tempKey: string;
  sku: string;
  color: string;
  size: string;
  dimensions: string;
  imageUrl: string;
  packUnit: string;
  packSize: number;
  moq: number;
  wholesalePrice: number;
  stockQty: number;
  stockStatus: "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK" | "INCOMING";
  tierPrices: Array<{ minQty: number; price: number }>;
}

export interface ProductFormInitial {
  id?: string;
  code: string;
  name: string;
  categoryId: string;
  description: string;
  dimensions: string;
  stockNote: string;
  tags: string;
  isActive: boolean;
  imageUrl: string;
  images: string[];
  variants: VariantDraft[];
}

function slugToken(s: string): string {
  return normalizeVietnamese(s)
    .replace(/[^a-z0-9]/g, "")
    .toUpperCase()
    .slice(0, 6);
}

const TAG_PRESETS = [
  { key: "new", label: "Mới về" },
  { key: "bestseller", label: "Bán chạy" },
  { key: "multisize", label: "Nhiều size" },
  { key: "promo", label: "Giá tốt" },
];

export function ProductEditorForm({
  mode,
  categories,
  availableTags,
  initial,
}: {
  mode: "create" | "edit";
  categories: CategoryOption[];
  availableTags?: Array<{ key: string; label: string }>;
  initial: ProductFormInitial;
}) {
  const tagChoices =
    availableTags && availableTags.length > 0 ? availableTags : TAG_PRESETS;
  const router = useRouter();
  const [code, setCode] = useState(initial.code);
  const [name, setName] = useState(initial.name);
  const [categoryId, setCategoryId] = useState(
    initial.categoryId || categories[0]?.id || ""
  );
  const [description, setDescription] = useState(initial.description);
  const [dimensions, setDimensions] = useState(initial.dimensions);
  const [stockNote, setStockNote] = useState(initial.stockNote);
  const [tags, setTags] = useState<string[]>(
    initial.tags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)
  );
  const [isActive, setIsActive] = useState(initial.isActive);
  const [images, setImages] = useState<string[]>(
    initial.images.length > 0
      ? initial.images
      : initial.imageUrl
        ? [initial.imageUrl]
        : []
  );
  const initialStockMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const v of initial.variants) {
      if (v.id) map[v.id] = v.stockQty;
    }
    return map;
  }, [initial.variants]);
  const [variants, setVariants] = useState<VariantDraft[]>(
    initial.variants.length > 0
      ? initial.variants
      : [
          {
            tempKey: "v-init-1",
            sku: initial.code ? `${initial.code}-DEF` : "",
            color: "Mặc định",
            size: "Tiêu chuẩn",
            dimensions: initial.dimensions || "",
            imageUrl: initial.imageUrl || "",
            packUnit: "Cái",
            packSize: 1,
            moq: 1,
            wholesalePrice: 100000,
            stockQty: 30,
            stockStatus: "IN_STOCK",
            tierPrices: [],
          },
        ]
  );

  // Matrix quick-generator state (used in create mode)
  const [matrixColors, setMatrixColors] = useState("Hồng, Vàng, Xanh dương");
  const [matrixSizes, setMatrixSizes] = useState("Tiêu chuẩn");
  const [matrixPrice, setMatrixPrice] = useState("120000");
  const [matrixStock, setMatrixStock] = useState("30");

  // Bulk edit price & stock state (used in edit mode)
  const [bulkScope, setBulkScope] = useState("ALL");
  const [bulkPrice, setBulkPrice] = useState("");
  const [bulkStock, setBulkStock] = useState("");
  const [bulkStockMode, setBulkStockMode] = useState<"SET" | "ADD">("SET");
  const [bulkMsg, setBulkMsg] = useState("");

  const uniqueColors = useMemo(
    () =>
      Array.from(
        new Set(variants.map((v) => v.color.trim()).filter(Boolean))
      ),
    [variants]
  );
  const uniqueSizes = useMemo(
    () =>
      Array.from(
        new Set(variants.map((v) => v.size.trim()).filter(Boolean))
      ),
    [variants]
  );

  const handleBulkEditVariants = () => {
    setBulkMsg("");
    const hasPrice = bulkPrice.trim() !== "";
    const hasStock = bulkStock.trim() !== "";
    if (!hasPrice && !hasStock) {
      setBulkMsg("Vui lòng nhập Giá sỉ mới hoặc Số lượng tồn cần cập nhật.");
      return;
    }

    const parsedPrice = hasPrice ? parseInt(bulkPrice, 10) : NaN;
    if (hasPrice && (Number.isNaN(parsedPrice) || parsedPrice < 1000)) {
      setBulkMsg("Giá sỉ phải là số hợp lệ (tối thiểu 1.000đ).");
      return;
    }

    const parsedStock = hasStock ? parseInt(bulkStock, 10) : NaN;
    if (hasStock && Number.isNaN(parsedStock)) {
      setBulkMsg("Số lượng tồn kho không hợp lệ.");
      return;
    }
    if (hasStock && bulkStockMode === "SET" && parsedStock < 0) {
      setBulkMsg("Số lượng tồn kho đặt mới không được âm.");
      return;
    }

    let matchedCount = 0;
    setVariants((prev) =>
      prev.map((v) => {
        const matches =
          bulkScope === "ALL" ||
          (bulkScope.startsWith("COLOR:") &&
            v.color.trim() === bulkScope.slice(6)) ||
          (bulkScope.startsWith("SIZE:") &&
            v.size.trim() === bulkScope.slice(5));
        if (!matches) return v;
        matchedCount += 1;

        const nextPrice = hasPrice ? parsedPrice : v.wholesalePrice;
        const nextStock = hasStock
          ? bulkStockMode === "ADD"
            ? Math.max(0, v.stockQty + parsedStock)
            : Math.max(0, parsedStock)
          : v.stockQty;
        const nextStatus: VariantDraft["stockStatus"] = hasStock
          ? nextStock <= 0
            ? "OUT_OF_STOCK"
            : nextStock < 10
              ? "LOW_STOCK"
              : "IN_STOCK"
          : v.stockStatus;

        return {
          ...v,
          wholesalePrice: nextPrice,
          stockQty: nextStock,
          stockStatus: nextStatus,
        };
      })
    );

    if (matchedCount === 0) {
      setBulkMsg("Không có phân loại nào thuộc phạm vi đã chọn.");
      return;
    }

    const parts: string[] = [];
    if (hasPrice) parts.push(`giá ${parsedPrice.toLocaleString("vi-VN")}đ`);
    if (hasStock) {
      parts.push(
        bulkStockMode === "ADD"
          ? `tồn kho ${parsedStock >= 0 ? `+${parsedStock}` : parsedStock}`
          : `tồn kho = ${parsedStock}`
      );
    }
    setBulkMsg(
      `Đã cập nhật ${parts.join(" & ")} cho ${matchedCount} phân loại — bấm "Lưu thay đổi" để lưu lên hệ thống.`
    );
  };

  // Upload & saving state
  const [uploadingGallery, setUploadingGallery] = useState(false);
  const [uploadingVarKey, setUploadingVarKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // Tier modal for a variant
  const [tierEditKey, setTierEditKey] = useState<string | null>(null);
  const [tierDraft, setTierDraft] = useState<Array<{ minQty: number; price: number }>>([]);

  // Delete confirmation popup
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const primaryImage = images[0] || "";

  const toggleTag = (tagKey: string) => {
    setTags((prev) =>
      prev.includes(tagKey) ? prev.filter((t) => t !== tagKey) : [...prev, tagKey]
    );
  };

  const uploadFileToR2 = async (file: File): Promise<string | null> => {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/admin/upload", { method: "POST", body: fd });
    const data = await res.json();
    if (!res.ok || !data.url) {
      setError(data.error || "Không thể tải ảnh lên Cloudflare R2");
      return null;
    }
    return data.url as string;
  };

  const handleUploadGalleryFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingGallery(true);
    setError("");
    try {
      const uploaded: string[] = [];
      for (const f of Array.from(files)) {
        const url = await uploadFileToR2(f);
        if (url) uploaded.push(url);
      }
      if (uploaded.length > 0) {
        setImages((prev) => Array.from(new Set([...prev, ...uploaded])));
      }
    } finally {
      setUploadingGallery(false);
    }
  };

  const handleUploadVariantImg = async (tempKey: string, file: File | undefined) => {
    if (!file) return;
    setUploadingVarKey(tempKey);
    setError("");
    try {
      const url = await uploadFileToR2(file);
      if (url) {
        setVariants((prev) =>
          prev.map((v) => (v.tempKey === tempKey ? { ...v, imageUrl: url } : v))
        );
        setImages((prev) => (prev.includes(url) ? prev : [...prev, url]));
      }
    } finally {
      setUploadingVarKey(null);
    }
  };

  const setAsPrimaryImage = (url: string) => {
    setImages((prev) => [url, ...prev.filter((u) => u !== url)]);
  };

  const removeGalleryImage = (url: string) => {
    setImages((prev) => prev.filter((u) => u !== url));
  };

  const handleGenerateMatrix = () => {
    const baseCode = (code.trim() || "SP").toUpperCase();
    const colorList = matrixColors
      .split(/[,/–—]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const sizeList = matrixSizes
      .split(/[,/]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const finalColors = colorList.length > 0 ? colorList : ["Mặc định"];
    const finalSizes = sizeList.length > 0 ? sizeList : ["Tiêu chuẩn"];
    const priceNum = Math.max(1000, parseInt(matrixPrice || "100000", 10) || 100000);
    const stockNum = Math.max(0, parseInt(matrixStock || "30", 10) || 0);

    const existingSkus = new Set(variants.map((v) => v.sku.toUpperCase()));
    const generated: VariantDraft[] = [];

    for (const sz of finalSizes) {
      for (const cl of finalColors) {
        let sku = baseCode;
        if (finalSizes.length > 1 || sz !== "Tiêu chuẩn") {
          const sTok = slugToken(sz);
          if (sTok) sku += `-${sTok}`;
        }
        if (finalColors.length > 1 || cl !== "Mặc định") {
          const cTok = slugToken(cl);
          if (cTok) sku += `-${cTok}`;
        }
        if (existingSkus.has(sku)) continue;
        existingSkus.add(sku);
        generated.push({
          tempKey: `v-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          sku,
          color: cl,
          size: sz,
          dimensions: dimensions.trim(),
          imageUrl: primaryImage,
          packUnit: "Cái",
          packSize: 1,
          moq: 1,
          wholesalePrice: priceNum,
          stockQty: stockNum,
          stockStatus:
            stockNum === 0 ? "OUT_OF_STOCK" : stockNum < 10 ? "LOW_STOCK" : "IN_STOCK",
          tierPrices: [],
        });
      }
    }

    if (generated.length > 0) {
      // Replace single empty placeholder row if user hasn't filled SKU yet
      setVariants((prev) =>
        prev.length === 1 && !prev[0].id && !prev[0].sku.trim()
          ? generated
          : [...prev, ...generated]
      );
    }
  };

  const addEmptyVariant = () => {
    const baseCode = (code.trim() || "SP").toUpperCase();
    setVariants((prev) => [
      ...prev,
      {
        tempKey: `v-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        sku: `${baseCode}-${prev.length + 1}`,
        color: "",
        size: "Tiêu chuẩn",
        dimensions: dimensions.trim(),
        imageUrl: primaryImage,
        packUnit: "Cái",
        packSize: 1,
        moq: 1,
        wholesalePrice: prev[prev.length - 1]?.wholesalePrice || 100000,
        stockQty: 30,
        stockStatus: "IN_STOCK",
        tierPrices: [],
      },
    ]);
  };

  const updateVariantField = <K extends keyof VariantDraft>(
    tempKey: string,
    field: K,
    value: VariantDraft[K]
  ) => {
    setVariants((prev) =>
      prev.map((v) => {
        if (v.tempKey !== tempKey) return v;
        const next = { ...v, [field]: value };
        if (field === "stockQty") {
          const qty = Number(value) || 0;
          next.stockStatus =
            qty <= 0 ? "OUT_OF_STOCK" : qty < 10 ? "LOW_STOCK" : "IN_STOCK";
        }
        return next;
      })
    );
  };

  const removeVariant = (tempKey: string) => {
    if (variants.length <= 1) {
      setError("Sản phẩm phải có ít nhất 1 phân loại.");
      return;
    }
    setVariants((prev) => prev.filter((v) => v.tempKey !== tempKey));
  };

  const openTierModal = (v: VariantDraft) => {
    setTierEditKey(v.tempKey);
    setTierDraft(
      v.tierPrices.length > 0
        ? [...v.tierPrices]
        : [
            { minQty: 5, price: Math.round(v.wholesalePrice * 0.95) },
            { minQty: 10, price: Math.round(v.wholesalePrice * 0.9) },
          ]
    );
  };

  const saveTierDraft = (applyAll: boolean) => {
    const clean = tierDraft
      .filter((t) => t.minQty > 0 && t.price > 0)
      .sort((a, b) => a.minQty - b.minQty);
    setVariants((prev) =>
      prev.map((v) =>
        applyAll || v.tempKey === tierEditKey ? { ...v, tierPrices: clean } : v
      )
    );
    setTierEditKey(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");

    if (!code.trim() || !name.trim() || !categoryId) {
      setError("Vui lòng nhập đầy đủ Mã sản phẩm, Tên sản phẩm và Danh mục.");
      return;
    }
    if (variants.some((v) => !v.sku.trim() || v.wholesalePrice <= 0)) {
      setError("Mỗi phân loại cần có Mã SKU và Giá sỉ lớn hơn 0.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        code: code.trim().toUpperCase(),
        name: name.trim(),
        categoryId,
        description: description.trim(),
        dimensions: dimensions.trim(),
        stockNote: stockNote.trim(),
        tags: tags.join(","),
        isActive,
        imageUrl: primaryImage,
        images,
        variants: variants.map((v) => {
          const stockEdited =
            mode === "create" || !v.id || initialStockMap[v.id] !== v.stockQty;
          return {
            ...(v.id ? { id: v.id } : {}),
            sku: v.sku.trim().toUpperCase(),
            color: v.color.trim() || "Mặc định",
            size: v.size.trim() || "Tiêu chuẩn",
            dimensions: v.dimensions.trim() || dimensions.trim(),
            imageUrl: v.imageUrl || primaryImage,
            packUnit: v.packUnit.trim() || "Cái",
            packSize: Math.max(1, v.packSize || 1),
            moq: Math.max(1, v.moq || 1),
            wholesalePrice: Math.max(1, v.wholesalePrice),
            ...(stockEdited ? { stockQty: Math.max(0, v.stockQty) } : {}),
            stockStatus: v.stockStatus,
            tierPrices: v.tierPrices,
          };
        }),
      };

      const url =
        mode === "create"
          ? "/api/admin/products"
          : `/api/admin/products/${initial.id}`;
      const method = mode === "create" ? "POST" : "PATCH";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không thể lưu sản phẩm");
        return;
      }

      broadcastInventoryUpdate();
      setSuccessMsg(
        mode === "create"
          ? "Đã tạo sản phẩm mới thành công!"
          : "Đã cập nhật sản phẩm & đồng bộ bảng giá sỉ!"
      );
      router.refresh();
      if (mode === "create" && data.product?.id) {
        setTimeout(() => router.push("/admin/products"), 700);
      }
    } catch {
      setError("Lỗi kết nối máy chủ");
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!initial.id) return;
    setDeleting(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/products/${initial.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không thể xóa sản phẩm");
        setShowDeleteModal(false);
        return;
      }
      router.push("/admin/products");
      router.refresh();
    } catch {
      setError("Lỗi kết nối máy chủ");
      setShowDeleteModal(false);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5 pb-24 lg:pb-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/admin/products"
            className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Quay lại danh sách sản phẩm
          </Link>
          <h1 className="mt-1 text-xl font-bold text-slate-900">
            {mode === "create"
              ? "Thêm sản phẩm mới"
              : `Chỉnh sửa sản phẩm: ${initial.code}`}
          </h1>
          <p className="text-xs text-slate-500">
            Thiết lập đầy đủ thông tin, ảnh chính/phụ trên Cloudflare R2 và phân loại Màu × Size
          </p>
        </div>

        <div className="hidden items-center gap-2 lg:flex">
          {mode === "edit" && (
            <button
              type="button"
              onClick={() => setShowDeleteModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Xóa sản phẩm
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-teal-800 disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            {saving
              ? "Đang lưu..."
              : mode === "create"
                ? "Tạo sản phẩm"
                : "Lưu thay đổi"}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}
      {successMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <Check className="h-4 w-4" />
          {successMsg}
        </div>
      )}

      {/* Section 1: Basic Info */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">
            1. Thông tin sản phẩm
          </h2>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-teal-700"
            />
            Hiển thị trên bảng giá sỉ
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Mã sản phẩm *
            </label>
            <input
              type="text"
              required
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="VD: S99, A12, D05"
              className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-bold uppercase text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Tên sản phẩm *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="VD: Balo phi hành gia nhựa cứng thoáng khí cao cấp"
              className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Danh mục *
            </label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:border-teal-600 focus:outline-none"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Kích thước chung
            </label>
            <input
              type="text"
              value={dimensions}
              onChange={(e) => setDimensions(e.target.value)}
              placeholder="VD: 42x25x30cm"
              className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Ghi chú kho (hiển thị badge)
            </label>
            <input
              type="text"
              value={stockNote}
              onChange={(e) => setStockNote(e.target.value)}
              placeholder="VD: Hàng mới về kho HCM"
              className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700">
            Nhãn nổi bật (Tags)
          </label>
          <div className="flex flex-wrap gap-2">
            {tagChoices.map((t) => {
              const active = tags.includes(t.key);
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => toggleTag(t.key)}
                  className={`min-h-[36px] rounded-full border px-3 py-1 text-xs font-bold transition-colors ${
                    active
                      ? "border-teal-700 bg-teal-700 text-white"
                      : "border-slate-200 bg-slate-50 text-slate-600 hover:border-teal-500"
                  }`}
                >
                  {active ? "✓ " : "+ "}
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Mô tả chi tiết sản phẩm
          </label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Chất liệu, tải trọng thú cưng phù hợp, quy cách đóng kiện..."
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
          />
        </div>
      </section>

      {/* Section 2: Primary & Secondary Images */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              2. Ảnh chính & Bộ ảnh phụ ({images.length} ảnh)
            </h2>
            <p className="text-[11px] text-slate-500">
              Ảnh đầu tiên là Ảnh chính. Bấm biểu tượng ngôi sao để đặt ảnh phụ làm Ảnh chính.
            </p>
          </div>
          <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800">
            <ImagePlus className="h-4 w-4 text-teal-400" />
            {uploadingGallery ? "Đang tải lên R2..." : "Tải ảnh lên R2"}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              className="hidden"
              onChange={(e) => handleUploadGalleryFiles(e.target.files)}
            />
          </label>
        </div>

        {images.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
            Chưa có ảnh sản phẩm. Bấm &ldquo;Tải ảnh lên R2&rdquo; để thêm ảnh chính & ảnh các phân loại màu.
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5 lg:grid-cols-6">
            {images.map((url, idx) => (
              <div
                key={url}
                className={`group relative overflow-hidden rounded-xl border-2 bg-slate-50 ${
                  idx === 0 ? "border-teal-600" : "border-slate-200"
                }`}
              >
                <img
                  src={url}
                  alt={`Ảnh ${idx + 1}`}
                  className="aspect-square w-full object-cover"
                />
                {idx === 0 ? (
                  <span className="absolute left-1.5 top-1.5 rounded-md bg-teal-700 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-xs">
                    Ảnh chính
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAsPrimaryImage(url)}
                    title="Đặt làm ảnh chính"
                    className="absolute left-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-lg bg-white/90 text-slate-700 shadow-xs hover:bg-amber-400 hover:text-white"
                  >
                    <Star className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => removeGalleryImage(url)}
                  title="Xóa ảnh"
                  className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-lg bg-white/90 text-rose-600 shadow-xs hover:bg-rose-600 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Section 3: Variants (Color x Size) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              3. Phân loại (Màu sắc × Kích thước) — {variants.length} SKU
            </h2>
            <p className="text-[11px] text-slate-500">
              Thiết lập ảnh riêng từng màu, giá sỉ, MOQ, quy cách và tồn kho từng phân loại
            </p>
          </div>
          <button
            type="button"
            onClick={addEmptyVariant}
            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-teal-600 bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-800 hover:bg-teal-700 hover:text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            Thêm 1 phân loại
          </button>
        </div>

        {/* Bulk Edit Price & Stock (edit mode) OR Matrix Quick Generator (create mode) */}
        {mode === "edit" ? (
          <div className="rounded-xl border border-teal-200 bg-teal-50/45 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-teal-950">
                <Sparkles className="h-3.5 w-3.5 text-teal-700" />
                Sửa giá &amp; số lượng hàng loạt
              </div>
              <span className="text-[11px] text-slate-500">
                Để trống ô nào sẽ giữ nguyên giá trị hiện tại của ô đó
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-12">
              <div className="lg:col-span-3">
                <label className="mb-1 block text-[10px] font-bold uppercase text-slate-600">
                  Áp dụng cho
                </label>
                <select
                  value={bulkScope}
                  onChange={(e) => setBulkScope(e.target.value)}
                  className="h-[38px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:border-teal-600 focus:outline-none"
                >
                  <option value="ALL">
                    Tất cả phân loại ({variants.length} SKU)
                  </option>
                  {uniqueColors.length > 1 && (
                    <optgroup label="Theo Màu sắc">
                      {uniqueColors.map((c) => (
                        <option key={`c-${c}`} value={`COLOR:${c}`}>
                          Màu: {c} (
                          {variants.filter((v) => v.color.trim() === c).length}{" "}
                          SKU)
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {uniqueSizes.length > 1 && (
                    <optgroup label="Theo Kích thước">
                      {uniqueSizes.map((s) => (
                        <option key={`s-${s}`} value={`SIZE:${s}`}>
                          Size: {s} (
                          {variants.filter((v) => v.size.trim() === s).length}{" "}
                          SKU)
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>

              <div className="lg:col-span-3">
                <label className="mb-1 block text-[10px] font-bold uppercase text-slate-600">
                  Giá sỉ mới (VND)
                </label>
                <input
                  type="number"
                  min={1000}
                  step={1000}
                  value={bulkPrice}
                  onChange={(e) => setBulkPrice(e.target.value)}
                  placeholder="VD: 85000 (trống = giữ nguyên)"
                  className="h-[38px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-bold tabular-nums focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div className="lg:col-span-4">
                <label className="mb-1 block text-[10px] font-bold uppercase text-slate-600">
                  Số lượng tồn kho
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={bulkStockMode}
                    onChange={(e) =>
                      setBulkStockMode(e.target.value as "SET" | "ADD")
                    }
                    className="h-[38px] rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold text-slate-700"
                  >
                    <option value="SET">Đặt =</option>
                    <option value="ADD">Cộng/Trừ ±</option>
                  </select>
                  <input
                    type="number"
                    value={bulkStock}
                    onChange={(e) => setBulkStock(e.target.value)}
                    placeholder={
                      bulkStockMode === "SET"
                        ? "VD: 50 (trống = giữ nguyên)"
                        : "VD: +20 hoặc -5"
                    }
                    className="h-[38px] min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-bold tabular-nums focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-end lg:col-span-2">
                <button
                  type="button"
                  onClick={handleBulkEditVariants}
                  className="h-[38px] w-full rounded-lg bg-teal-700 px-3 text-xs font-bold text-white shadow-2xs hover:bg-teal-800"
                >
                  Áp dụng
                </button>
              </div>
            </div>

            {bulkMsg && (
              <div className="rounded-lg border border-teal-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-teal-800">
                {bulkMsg}
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <Sparkles className="h-3.5 w-3.5 text-teal-700" />
              Sinh nhanh nhiều phân loại (Màu × Size)
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
              <input
                type="text"
                value={matrixColors}
                onChange={(e) => setMatrixColors(e.target.value)}
                placeholder="Màu (phẩy): Hồng, Vàng, Đen"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
              />
              <input
                type="text"
                value={matrixSizes}
                onChange={(e) => setMatrixSizes(e.target.value)}
                placeholder="Size (phẩy): Size M, Size L"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
              />
              <input
                type="number"
                value={matrixPrice}
                onChange={(e) => setMatrixPrice(e.target.value)}
                placeholder="Giá sỉ mặc định"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
              />
              <input
                type="number"
                value={matrixStock}
                onChange={(e) => setMatrixStock(e.target.value)}
                placeholder="Tồn kho mặc định"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
              />
              <button
                type="button"
                onClick={handleGenerateMatrix}
                className="min-h-[38px] rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800"
              >
                + Sinh SKU tự động
              </button>
            </div>
          </div>
        )}

        {/* Variant Cards (Mobile-first & clean on Desktop) */}
        <div className="space-y-3">
          {variants.map((v, idx) => (
            <div
              key={v.tempKey}
              className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                {/* Variant image picker */}
                <div className="flex items-start gap-3">
                  <label className="group relative h-16 w-16 shrink-0 cursor-pointer overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                    {v.imageUrl || primaryImage ? (
                      <img
                        src={v.imageUrl || primaryImage}
                        alt={v.sku}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[10px] text-slate-400">
                        Ảnh R2
                      </div>
                    )}
                    <span className="absolute inset-0 flex items-center justify-center bg-slate-900/60 text-[10px] font-bold text-white opacity-0 transition-opacity group-hover:opacity-100">
                      {uploadingVarKey === v.tempKey ? "..." : "Tải R2"}
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) =>
                        handleUploadVariantImg(v.tempKey, e.target.files?.[0])
                      }
                    />
                  </label>

                  <div>
                    <div className="text-[11px] font-bold text-slate-500">
                      Phân loại #{idx + 1}
                    </div>
                    {images.length > 1 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {images.slice(0, 8).map((imgUrl) => (
                          <button
                            key={imgUrl}
                            type="button"
                            onClick={() =>
                              updateVariantField(v.tempKey, "imageUrl", imgUrl)
                            }
                            title="Chọn ảnh này cho phân loại"
                            className={`h-7 w-7 overflow-hidden rounded-md border-2 ${
                              v.imageUrl === imgUrl
                                ? "border-teal-600 ring-1 ring-teal-500"
                                : "border-slate-200 opacity-70 hover:opacity-100"
                            }`}
                          >
                            <img
                              src={imgUrl}
                              alt=""
                              className="h-full w-full object-cover"
                            />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openTierModal(v)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:border-teal-600 hover:text-teal-700"
                  >
                    <Layers className="h-3.5 w-3.5" />
                    {v.tierPrices.length > 0
                      ? `${v.tierPrices.length} bậc giá`
                      : "Bậc giá sỉ"}
                  </button>
                  <button
                    type="button"
                    onClick={() => removeVariant(v.tempKey)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-600 hover:text-white"
                    title="Xóa phân loại"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
                <div>
                  <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                    Mã SKU *
                  </label>
                  <input
                    type="text"
                    required
                    value={v.sku}
                    onChange={(e) =>
                      updateVariantField(
                        v.tempKey,
                        "sku",
                        e.target.value.toUpperCase()
                      )
                    }
                    className="min-h-[38px] w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs font-bold uppercase"
                  />
                </div>
                <div>
                  <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                    Màu sắc
                  </label>
                  <input
                    type="text"
                    value={v.color}
                    onChange={(e) =>
                      updateVariantField(v.tempKey, "color", e.target.value)
                    }
                    placeholder="Hồng / Xanh..."
                    className="min-h-[38px] w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                    Kích cỡ / Size
                  </label>
                  <input
                    type="text"
                    value={v.size}
                    onChange={(e) =>
                      updateVariantField(v.tempKey, "size", e.target.value)
                    }
                    placeholder="Size M / Tiêu chuẩn"
                    className="min-h-[38px] w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                    Giá sỉ (₫) *
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={v.wholesalePrice}
                    onChange={(e) =>
                      updateVariantField(
                        v.tempKey,
                        "wholesalePrice",
                        Math.max(0, parseInt(e.target.value || "0", 10))
                      )
                    }
                    className="min-h-[38px] w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-right text-xs font-bold tabular-nums text-teal-800"
                  />
                </div>
                <div>
                  <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                    Tồn kho
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={v.stockQty}
                    onChange={(e) =>
                      updateVariantField(
                        v.tempKey,
                        "stockQty",
                        Math.max(0, parseInt(e.target.value || "0", 10))
                      )
                    }
                    className="min-h-[38px] w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-right text-xs font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                    MOQ / ĐVT
                  </label>
                  <div className="flex gap-1">
                    <input
                      type="number"
                      min={1}
                      value={v.moq}
                      onChange={(e) =>
                        updateVariantField(
                          v.tempKey,
                          "moq",
                          Math.max(1, parseInt(e.target.value || "1", 10))
                        )
                      }
                      className="min-h-[38px] w-14 rounded-lg border border-slate-200 px-2 py-1.5 text-center text-xs font-bold"
                    />
                    <input
                      type="text"
                      value={v.packUnit}
                      onChange={(e) =>
                        updateVariantField(v.tempKey, "packUnit", e.target.value)
                      }
                      className="min-h-[38px] min-w-0 flex-1 rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
                    />
                  </div>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                    Trạng thái kho
                  </label>
                  <select
                    value={v.stockStatus}
                    onChange={(e) =>
                      updateVariantField(
                        v.tempKey,
                        "stockStatus",
                        e.target.value as VariantDraft["stockStatus"]
                      )
                    }
                    className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold"
                  >
                    <option value="IN_STOCK">Còn hàng</option>
                    <option value="LOW_STOCK">Sắp hết</option>
                    <option value="OUT_OF_STOCK">Hết hàng</option>
                    <option value="INCOMING">Sắp về</option>
                  </select>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Mobile Sticky Action Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-30 flex items-center gap-2 border-t border-slate-200 bg-white/95 p-3 backdrop-blur lg:hidden">
        {mode === "edit" && (
          <button
            type="button"
            onClick={() => setShowDeleteModal(true)}
            className="flex min-h-[44px] items-center justify-center rounded-xl border border-rose-200 bg-rose-50 px-3.5 text-xs font-bold text-rose-700"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
        <button
          type="submit"
          disabled={saving}
          className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-bold text-white shadow-sm hover:bg-teal-800 disabled:opacity-60"
        >
          <Save className="h-4 w-4" />
          {saving
            ? "Đang lưu..."
            : mode === "create"
              ? "Tạo sản phẩm mới"
              : "Lưu thay đổi sản phẩm"}
        </button>
      </div>

      {/* Tier Pricing Modal */}
      {tierEditKey && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Thiết lập bậc giá sỉ theo số lượng
              </h3>
              <button
                type="button"
                onClick={() => setTierEditKey(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2">
              {tierDraft.map((t, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="number"
                    min={2}
                    value={t.minQty}
                    onChange={(e) =>
                      setTierDraft((prev) =>
                        prev.map((x, i) =>
                          i === idx
                            ? { ...x, minQty: parseInt(e.target.value || "0", 10) }
                            : x
                        )
                      )
                    }
                    placeholder="Từ SL"
                    className="w-24 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-bold"
                  />
                  <span className="text-xs text-slate-500">cái → giá</span>
                  <input
                    type="number"
                    min={1000}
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
                    placeholder="Giá sỉ (₫)"
                    className="flex-1 rounded-lg border border-slate-200 px-2.5 py-2 text-right text-xs font-bold"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setTierDraft((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="rounded-lg p-2 text-rose-500 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setTierDraft((prev) => [...prev, { minQty: 20, price: 0 }])
                }
                className="text-xs font-bold text-teal-700 hover:underline"
              >
                + Thêm mốc số lượng
              </button>
            </div>
            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => saveTierDraft(true)}
                className="rounded-xl border border-teal-600 bg-teal-50 px-3 py-2 text-xs font-bold text-teal-800 hover:bg-teal-100"
              >
                Áp dụng cho TẤT CẢ phân loại
              </button>
              <button
                type="button"
                onClick={() => saveTierDraft(false)}
                className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800"
              >
                Áp dụng phân loại này
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Popup */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-600">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Xác nhận xóa sản phẩm {initial.code}?
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Nếu sản phẩm chưa phát sinh đơn hàng sẽ được <strong>xóa vĩnh viễn</strong>. Nếu đã có trong lịch sử đơn hàng, hệ thống sẽ tự động <strong>ẩn hoàn toàn khỏi bảng giá sỉ</strong> để bảo toàn dữ liệu hóa đơn cũ.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {deleting ? "Đang xóa..." : "Chắc chắn xóa"}
              </button>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}
