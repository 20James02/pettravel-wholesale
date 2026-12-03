"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  FileText,
  Copy,
  Check,
  Upload,
  ExternalLink,
  Download,
  Search,
  X,
} from "lucide-react";
import { formatDateTimeVN, formatVnd } from "@/lib/text";

export interface AdminInvoiceRow {
  id: string;
  orderCode: string;
  shopName: string;
  totalAmount: number;
  invoiceStatus: string;
  invoiceRequestedAt: string | null;
  invoiceBusinessName: string;
  invoiceTaxCode: string;
  invoiceTaxAddress: string;
  invoiceEmail: string;
  invoiceNumber: string;
  invoiceFileName: string;
  invoiceIssuedAt: string | null;
}

export function AdminInvoicesClient({
  initialRows,
}: {
  initialRows: AdminInvoiceRow[];
}) {
  const [rows, setRows] = useState(initialRows);
  const [tab, setTab] = useState<"REQUESTED" | "ISSUED" | "ALL">("REQUESTED");
  const [search, setSearch] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Upload modal state
  const [uploadTarget, setUploadTarget] = useState<AdminInvoiceRow | null>(null);
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");

  const requestedCount = rows.filter((r) => r.invoiceStatus === "REQUESTED").length;
  const issuedCount = rows.filter((r) => r.invoiceStatus === "ISSUED").length;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (tab !== "ALL" && r.invoiceStatus !== tab) return false;
      if (q) {
        return (
          r.orderCode.toLowerCase().includes(q) ||
          r.invoiceBusinessName.toLowerCase().includes(q) ||
          r.invoiceTaxCode.toLowerCase().includes(q) ||
          r.shopName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [rows, tab, search]);

  const copyTaxInfo = (r: AdminInvoiceRow) => {
    const text = `Đơn vị: ${r.invoiceBusinessName}\nMST: ${r.invoiceTaxCode}\nĐịa chỉ: ${r.invoiceTaxAddress}\nEmail nhận HĐ: ${r.invoiceEmail}\nMã đơn: ${r.orderCode} | Tổng tiền: ${formatVnd(r.totalAmount)}`;
    navigator.clipboard?.writeText(text);
    setCopiedId(r.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const openUploadModal = (row: AdminInvoiceRow) => {
    setUploadTarget(row);
    setInvoiceNumber(row.invoiceNumber || "");
    setFile(null);
    setUploadError("");
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadTarget || !file) {
      setUploadError("Vui lòng chọn file PDF");
      return;
    }
    setUploading(true);
    setUploadError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("invoiceNumber", invoiceNumber);
      const res = await fetch(`/api/admin/orders/${uploadTarget.id}/invoice`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setUploadError(data.error || "Không thể tải lên file PDF");
        return;
      }
      setRows((prev) =>
        prev.map((r) =>
          r.id === uploadTarget.id
            ? {
                ...r,
                invoiceStatus: "ISSUED",
                invoiceNumber: data.order?.invoiceNumber || invoiceNumber,
                invoiceFileName: data.order?.invoiceFileName || file.name,
                invoiceIssuedAt: new Date().toISOString(),
              }
            : r
        )
      );
      setUploadTarget(null);
    } catch {
      setUploadError("Lỗi kết nối máy chủ");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Trung tâm Hóa đơn Điện tử (PDF)
          </h1>
          <p className="text-xs text-slate-500">
            Tiếp nhận yêu cầu xuất HĐĐT, copy nhanh thông tin HKD/MST và tải file PDF gắn vào đơn cho đại lý
          </p>
        </div>

        <a
          href="/api/admin/invoices/export"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 hover:border-teal-600 hover:text-teal-700"
        >
          <Download className="h-3.5 w-3.5 text-teal-700" />
          Xuất bảng kê HĐĐT (CSV)
        </a>
      </div>

      {/* Tabs + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5">
        <div className="flex rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs">
          {[
            { id: "REQUESTED", label: `Chờ xuất (${requestedCount})` },
            { id: "ISSUED", label: `Đã phát hành (${issuedCount})` },
            { id: "ALL", label: `Tất cả (${rows.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as "REQUESTED" | "ISSUED" | "ALL")}
              className={`rounded-lg px-3 py-1.5 font-bold ${
                tab === t.id
                  ? "bg-teal-700 text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm mã đơn, MST, tên HKD..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs focus:border-teal-600 focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      {/* List */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
            Không có yêu cầu hóa đơn nào trong mục này.
          </div>
        ) : (
          filtered.map((r) => (
            <div
              key={r.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/admin/orders/${r.id}`}
                      className="font-mono text-sm font-bold text-teal-800 hover:underline"
                    >
                      {r.orderCode}
                    </Link>
                    {r.invoiceStatus === "ISSUED" ? (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                        Đã phát hành PDF
                      </span>
                    ) : (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                        Chờ xuất hóa đơn
                      </span>
                    )}
                    {r.invoiceNumber && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                        Số HĐ: {r.invoiceNumber}
                      </span>
                    )}
                  </div>

                  <div className="font-bold text-slate-900">
                    {r.invoiceBusinessName || r.shopName} ·{" "}
                    <span className="font-mono text-teal-800">
                      MST: {r.invoiceTaxCode || "—"}
                    </span>
                  </div>
                  <div className="text-slate-600">
                    Địa chỉ: {r.invoiceTaxAddress || "—"}
                  </div>
                  <div className="text-slate-500">
                    Email nhận HĐ: <strong>{r.invoiceEmail || "—"}</strong>
                    {r.invoiceRequestedAt && (
                      <span>
                        {" "}
                        · Yêu cầu lúc{" "}
                        {formatDateTimeVN(r.invoiceRequestedAt)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-sm font-bold tabular-nums text-teal-700">
                    {formatVnd(r.totalAmount)}
                  </div>
                  <div className="mt-2 flex flex-wrap justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => copyTaxInfo(r)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      {copiedId === r.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          Đã copy
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy thông tin xuất
                        </>
                      )}
                    </button>

                    {r.invoiceStatus === "ISSUED" && (
                      <a
                        href={`/api/orders/${r.id}/invoice`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Xem PDF
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={() => openUploadModal(r)}
                      className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-800"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      {r.invoiceStatus === "ISSUED"
                        ? "Thay PDF"
                        : "Upload PDF"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Inline Upload Modal */}
      {uploadTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-slate-900 px-5 py-3.5 text-white">
              <div className="flex items-center gap-2 text-sm font-bold">
                <FileText className="h-4 w-4 text-teal-400" />
                Tải lên Hóa đơn PDF — {uploadTarget.orderCode}
              </div>
              <button
                type="button"
                onClick={() => setUploadTarget(null)}
                className="rounded-lg p-1 text-white/70 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleUpload} className="space-y-4 p-5 text-xs">
              <div className="rounded-xl bg-slate-50 p-3 text-slate-700">
                <div className="font-bold text-slate-900">
                  {uploadTarget.invoiceBusinessName}
                </div>
                <div className="font-mono">MST: {uploadTarget.invoiceTaxCode}</div>
                <div>Tổng tiền: {formatVnd(uploadTarget.totalAmount)}</div>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Số / Ký hiệu hóa đơn (tùy chọn)
                </label>
                <input
                  type="text"
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  placeholder="VD: 1C26TPT-0000123"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  File Hóa đơn điện tử (.pdf, tối đa 10MB) *
                </label>
                <input
                  type="file"
                  required
                  accept="application/pdf,.pdf"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                  className="block w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-teal-700 file:px-3 file:py-1 file:text-xs file:font-bold file:text-white"
                />
              </div>

              {uploadError && (
                <div className="rounded-lg bg-rose-50 px-3 py-2 font-medium text-rose-700">
                  {uploadError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setUploadTarget(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={uploading || !file}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 font-bold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {uploading ? "Đang tải lên..." : "Phát hành & Gửi khách"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
