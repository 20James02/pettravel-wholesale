"use client";

import { useState } from "react";
import {
  Download,
  Upload,
  SlidersHorizontal,
  X,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";

interface InventoryBulkToolsProps {
  categories: Array<{ id: string; name: string }>;
  selectedCategoryId: string;
  isSuperAdmin: boolean;
  onCompleted: () => void;
}

interface ImportPreview {
  matchedCount: number;
  changedCount: number;
  notFoundCount: number;
  notFoundSkus: string[];
  errors: string[];
  preview: Array<{
    sku: string;
    before: { wholesalePrice: number; costPrice: number; stockQty: number };
    after: { wholesalePrice: number; costPrice: number; stockQty: number };
  }>;
}

export function InventoryBulkTools({
  categories,
  selectedCategoryId,
  isSuperAdmin,
  onCompleted,
}: InventoryBulkToolsProps) {
  const [bulkOpen, setBulkOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  // Bulk operation state
  const [operation, setOperation] = useState<
    | "adjust_price_percent"
    | "adjust_price_fixed"
    | "set_stock"
    | "adjust_stock_delta"
    | "set_cost_price"
  >("adjust_price_percent");
  const [bulkCategory, setBulkCategory] = useState(selectedCategoryId || "ALL");
  const [bulkValue, setBulkValue] = useState("5");
  const [roundToThousand, setRoundToThousand] = useState(true);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [bulkMsg, setBulkMsg] = useState("");

  // Import state
  const [csvText, setCsvText] = useState("");
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [importLoading, setImportLoading] = useState(false);
  const [importMsg, setImportMsg] = useState("");

  const handleBulkApply = async () => {
    const num = Number(bulkValue);
    if (!Number.isFinite(num)) {
      setBulkMsg("Vui lòng nhập số hợp lệ");
      return;
    }
    setBulkLoading(true);
    setBulkMsg("");
    try {
      const res = await fetch("/api/admin/inventory/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operation,
          value: num,
          categoryId: bulkCategory,
          roundToThousand,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setBulkMsg(json.error || "Cập nhật thất bại");
        return;
      }
      setBulkMsg(`Đã cập nhật thành công ${json.updatedCount} phân loại!`);
      onCompleted();
    } finally {
      setBulkLoading(false);
    }
  };

  const handleFileRead = async (file: File) => {
    setFileName(file.name);
    setPreview(null);
    setImportMsg("");
    const text = await file.text();
    setCsvText(text);
    setImportLoading(true);
    try {
      const res = await fetch("/api/admin/inventory/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csvText: text, dryRun: true }),
      });
      const json = await res.json();
      if (!res.ok) {
        setImportMsg(json.error || "Không đọc được file CSV");
        return;
      }
      setPreview(json);
    } finally {
      setImportLoading(false);
    }
  };

  const handleImportCommit = async () => {
    if (!csvText) return;
    setImportLoading(true);
    setImportMsg("");
    try {
      const res = await fetch("/api/admin/inventory/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csvText, dryRun: false }),
      });
      const json = await res.json();
      if (!res.ok) {
        setImportMsg(json.error || "Nhập dữ liệu thất bại");
        return;
      }
      setImportMsg(`Đã nhập thành công ${json.updatedCount} SKU!`);
      setPreview(null);
      onCompleted();
    } finally {
      setImportLoading(false);
    }
  };

  const exportUrl = `/api/admin/inventory/export${
    selectedCategoryId ? `?categoryId=${encodeURIComponent(selectedCategoryId)}` : ""
  }`;

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <a
          href={exportUrl}
          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-teal-600 hover:text-teal-700"
        >
          <Download className="h-3.5 w-3.5" />
          Xuất Excel (CSV)
        </a>
        <button
          type="button"
          onClick={() => {
            setImportOpen(true);
            setImportMsg("");
          }}
          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-teal-600 hover:text-teal-700"
        >
          <Upload className="h-3.5 w-3.5" />
          Nhập Excel (CSV)
        </button>
        <button
          type="button"
          onClick={() => {
            setBulkCategory(selectedCategoryId || "ALL");
            setBulkMsg("");
            setBulkOpen(true);
          }}
          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-800"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Điều chỉnh hàng loạt
        </button>
      </div>

      {/* Bulk Modal */}
      {bulkOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Điều chỉnh Giá / Tồn kho hàng loạt
              </h3>
              <button
                type="button"
                onClick={() => setBulkOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Phạm vi danh mục
                </label>
                <select
                  value={bulkCategory}
                  onChange={(e) => setBulkCategory(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-semibold"
                >
                  <option value="ALL">Toàn bộ sản phẩm đang bán</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Thao tác
                </label>
                <select
                  value={operation}
                  onChange={(e) =>
                    setOperation(e.target.value as typeof operation)
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-semibold"
                >
                  <option value="adjust_price_percent">
                    Tăng / Giảm giá sỉ theo % (VD: 5 hoặc -10)
                  </option>
                  <option value="adjust_price_fixed">
                    Cộng / Trừ giá sỉ cố định (VD: 5000 hoặc -5000)
                  </option>
                  <option value="set_stock">Đặt cố định số lượng tồn kho</option>
                  <option value="adjust_stock_delta">
                    Cộng / Trừ tồn kho hiện tại (VD: +20)
                  </option>
                  {isSuperAdmin && (
                    <option value="set_cost_price">
                      [Chủ kho] Đặt cố định Giá vốn (VND)
                    </option>
                  )}
                </select>
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Giá trị áp dụng
                </label>
                <input
                  type="number"
                  value={bulkValue}
                  onChange={(e) => setBulkValue(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold tabular-nums"
                />
              </div>

              {operation === "adjust_price_percent" && (
                <label className="flex items-center gap-2 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={roundToThousand}
                    onChange={(e) => setRoundToThousand(e.target.checked)}
                    className="h-4 w-4 rounded accent-teal-700"
                  />
                  Làm tròn giá về bội số 1.000đ
                </label>
              )}

              {bulkMsg && (
                <div className="rounded-xl bg-teal-50 px-3 py-2 font-semibold text-teal-800">
                  {bulkMsg}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBulkOpen(false)}
                  className="rounded-xl border border-slate-200 px-3.5 py-2 font-bold text-slate-600"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  disabled={bulkLoading}
                  onClick={handleBulkApply}
                  className="rounded-xl bg-teal-700 px-4 py-2 font-bold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {bulkLoading ? "Đang xử lý..." : "Áp dụng ngay"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CSV Import Modal */}
      {importOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Nhập cập nhật Kho &amp; Giá từ Excel (CSV)
              </h3>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-1 text-xs text-slate-500">
              Bấm <b>Xuất Excel (CSV)</b> để lấy file mẫu chuẩn cột{" "}
              <code>SKU, GiaSi, {isSuperAdmin ? "GiaVon, " : ""}TonKho</code>, chỉnh sửa trên Excel rồi lưu lại dưới dạng CSV UTF-8 và tải lên đây.
            </p>

            <div className="mt-3">
              <input
                type="file"
                accept=".csv,.txt"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFileRead(f);
                }}
                className="block w-full rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 text-xs font-semibold text-slate-700"
              />
              {fileName && (
                <div className="mt-1 text-[11px] text-slate-500">
                  Đã chọn: <b>{fileName}</b>
                </div>
              )}
            </div>

            {importMsg && (
              <div className="mt-3 flex items-center gap-1.5 rounded-xl bg-teal-50 px-3 py-2 text-xs font-bold text-teal-800">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                {importMsg}
              </div>
            )}

            {preview && (
              <div className="mt-3 space-y-2 text-xs">
                <div className="flex flex-wrap gap-2">
                  <span className="rounded-lg bg-emerald-50 px-2.5 py-1 font-bold text-emerald-800">
                    Khớp: {preview.matchedCount} SKU
                  </span>
                  <span className="rounded-lg bg-teal-50 px-2.5 py-1 font-bold text-teal-800">
                    Sẽ thay đổi: {preview.changedCount} SKU
                  </span>
                  {preview.notFoundCount > 0 && (
                    <span className="rounded-lg bg-amber-50 px-2.5 py-1 font-bold text-amber-800">
                      Không tìm thấy: {preview.notFoundCount} SKU
                    </span>
                  )}
                </div>

                {preview.errors.length > 0 && (
                  <div className="rounded-xl bg-rose-50 p-2.5 text-[11px] text-rose-700">
                    <div className="flex items-center gap-1 font-bold">
                      <AlertTriangle className="h-3.5 w-3.5" /> Lỗi dữ liệu:
                    </div>
                    {preview.errors.slice(0, 5).map((e, idx) => (
                      <div key={idx}>• {e}</div>
                    ))}
                  </div>
                )}

                {preview.preview.length > 0 && (
                  <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-200">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-slate-50 font-bold text-slate-600">
                        <tr>
                          <th className="px-2.5 py-1.5">SKU</th>
                          <th className="px-2.5 py-1.5">Giá sỉ</th>
                          {isSuperAdmin && (
                            <th className="px-2.5 py-1.5">Giá vốn</th>
                          )}
                          <th className="px-2.5 py-1.5">Tồn kho</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {preview.preview.map((row) => (
                          <tr key={row.sku}>
                            <td className="px-2.5 py-1.5 font-mono font-bold">
                              {row.sku}
                            </td>
                            <td className="px-2.5 py-1.5 tabular-nums">
                              {row.before.wholesalePrice.toLocaleString("vi-VN")} →{" "}
                              <b className="text-teal-700">
                                {row.after.wholesalePrice.toLocaleString("vi-VN")}
                              </b>
                            </td>
                            {isSuperAdmin && (
                              <td className="px-2.5 py-1.5 tabular-nums">
                                {row.before.costPrice.toLocaleString("vi-VN")} →{" "}
                                <b className="text-emerald-700">
                                  {row.after.costPrice.toLocaleString("vi-VN")}
                                </b>
                              </td>
                            )}
                            <td className="px-2.5 py-1.5 tabular-nums">
                              {row.before.stockQty} →{" "}
                              <b className="text-teal-700">{row.after.stockQty}</b>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-600"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={importLoading || !preview || preview.changedCount === 0}
                onClick={handleImportCommit}
                className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                {importLoading
                  ? "Đang nhập..."
                  : `Xác nhận cập nhật (${preview?.changedCount || 0} SKU)`}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
