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
  Receipt,
  Send,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Clock,
  MessageCircle,
  ShieldAlert,
} from "lucide-react";
import { formatDateTimeVN, formatVnd } from "@/lib/text";

export interface InvoiceBillItem {
  id: string;
  sku: string;
  productName: string;
  variantName: string;
  imageUrl: string;
  packUnit: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface AdminInvoiceRow {
  id: string;
  orderCode: string;
  shopName: string;
  customerPhone: string;
  subtotal: number;
  discountAmount: number;
  shippingFee: number;
  totalAmount: number;
  invoiceStatus: string;
  invoiceRequestedAt: string | null;
  invoiceBusinessName: string;
  invoiceTaxCode: string;
  invoiceTaxAddress: string;
  invoiceEmail: string;
  invoiceDraftFileName: string;
  invoiceDraftNote: string;
  invoiceDraftSentAt: string | null;
  invoiceConfirmedAt: string | null;
  invoiceRejectReason: string;
  invoiceRejectedAt: string | null;
  invoiceNumber: string;
  invoiceFileName: string;
  invoiceIssuedAt: string | null;
  items: InvoiceBillItem[];
}

type InvoiceTab =
  | "ACTIONABLE"
  | "DRAFT_SENT"
  | "CUSTOMER_CONFIRMED"
  | "CUSTOMER_REJECTED"
  | "ISSUED"
  | "ALL";

const STATUS_META: Record<
  string,
  { label: string; badgeClass: string }
> = {
  REQUESTED: {
    label: "Mới yêu cầu — Chờ gửi bản nháp",
    badgeClass: "border-amber-200 bg-amber-50 text-amber-800",
  },
  DRAFT_SENT: {
    label: "Đã gửi bản nháp — Chờ khách xác nhận",
    badgeClass: "border-blue-200 bg-blue-50 text-blue-800",
  },
  CUSTOMER_CONFIRMED: {
    label: "Khách đã xác nhận — Sẵn sàng xuất chính thức",
    badgeClass: "border-emerald-300 bg-emerald-50 text-emerald-800",
  },
  CUSTOMER_REJECTED: {
    label: "Khách từ chối bản nháp — Cần chỉnh sửa",
    badgeClass: "border-rose-300 bg-rose-50 text-rose-800",
  },
  ISSUED: {
    label: "Đã phát hành hóa đơn chính thức",
    badgeClass: "border-teal-200 bg-teal-50 text-teal-800",
  },
};

export function AdminInvoicesClient({
  initialRows,
}: {
  initialRows: AdminInvoiceRow[];
}) {
  const [rows, setRows] = useState(initialRows);
  const [tab, setTab] = useState<InvoiceTab>("ACTIONABLE");
  const [search, setSearch] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Quick Bill Preview Drawer
  const [billTarget, setBillTarget] = useState<AdminInvoiceRow | null>(null);

  // Step 1: Draft upload modal + confirm popup
  const [draftTarget, setDraftTarget] = useState<AdminInvoiceRow | null>(null);
  const [draftFile, setDraftFile] = useState<File | null>(null);
  const [draftNote, setDraftNote] = useState("");
  const [confirmDraftPopup, setConfirmDraftPopup] = useState(false);
  const [draftUploading, setDraftUploading] = useState(false);
  const [draftError, setDraftError] = useState("");

  // Step 2: Official invoice upload modal + confirm popup
  const [issueTarget, setIssueTarget] = useState<AdminInvoiceRow | null>(null);
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [issueFile, setIssueFile] = useState<File | null>(null);
  const [confirmIssuePopup, setConfirmIssuePopup] = useState(false);
  const [issueUploading, setIssueUploading] = useState(false);
  const [issueError, setIssueError] = useState("");

  const counts = useMemo(() => {
    let actionable = 0;
    let draftSent = 0;
    let confirmed = 0;
    let rejected = 0;
    let issued = 0;
    for (const r of rows) {
      if (
        r.invoiceStatus === "REQUESTED" ||
        r.invoiceStatus === "CUSTOMER_CONFIRMED" ||
        r.invoiceStatus === "CUSTOMER_REJECTED"
      ) {
        actionable++;
      }
      if (r.invoiceStatus === "DRAFT_SENT") draftSent++;
      if (r.invoiceStatus === "CUSTOMER_CONFIRMED") confirmed++;
      if (r.invoiceStatus === "CUSTOMER_REJECTED") rejected++;
      if (r.invoiceStatus === "ISSUED") issued++;
    }
    return { actionable, draftSent, confirmed, rejected, issued };
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (tab === "ACTIONABLE") {
        if (
          !["REQUESTED", "CUSTOMER_CONFIRMED", "CUSTOMER_REJECTED"].includes(
            r.invoiceStatus
          )
        ) {
          return false;
        }
      } else if (tab !== "ALL" && r.invoiceStatus !== tab) {
        return false;
      }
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

  const openDraftModal = (row: AdminInvoiceRow) => {
    setDraftTarget(row);
    setDraftFile(null);
    setDraftNote(row.invoiceDraftNote || "");
    setDraftError("");
    setConfirmDraftPopup(false);
  };

  const openIssueModal = (row: AdminInvoiceRow) => {
    setIssueTarget(row);
    setInvoiceNumber(row.invoiceNumber || "");
    setIssueFile(null);
    setIssueError("");
    setConfirmIssuePopup(false);
  };

  const executeSendDraft = async () => {
    if (!draftTarget || !draftFile) return;
    setDraftUploading(true);
    setDraftError("");
    try {
      const fd = new FormData();
      fd.append("file", draftFile);
      fd.append("draftNote", draftNote);
      const res = await fetch(`/api/admin/orders/${draftTarget.id}/invoice-draft`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setDraftError(data.error || "Không thể tải bản nháp PDF");
        setConfirmDraftPopup(false);
        return;
      }
      setRows((prev) =>
        prev.map((r) =>
          r.id === draftTarget.id
            ? {
                ...r,
                invoiceStatus: "DRAFT_SENT",
                invoiceDraftFileName: data.order?.invoiceDraftFileName || draftFile.name,
                invoiceDraftNote: draftNote,
                invoiceDraftSentAt: new Date().toISOString(),
                invoiceRejectReason: "",
                invoiceRejectedAt: null,
              }
            : r
        )
      );
      setConfirmDraftPopup(false);
      setDraftTarget(null);
    } catch {
      setDraftError("Lỗi kết nối máy chủ");
      setConfirmDraftPopup(false);
    } finally {
      setDraftUploading(false);
    }
  };

  const executeIssueOfficial = async () => {
    if (!issueTarget || !issueFile) return;
    setIssueUploading(true);
    setIssueError("");
    try {
      const fd = new FormData();
      fd.append("file", issueFile);
      fd.append("invoiceNumber", invoiceNumber);
      const res = await fetch(`/api/admin/orders/${issueTarget.id}/invoice`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setIssueError(data.error || "Không thể phát hành hóa đơn PDF");
        setConfirmIssuePopup(false);
        return;
      }
      setRows((prev) =>
        prev.map((r) =>
          r.id === issueTarget.id
            ? {
                ...r,
                invoiceStatus: "ISSUED",
                invoiceNumber: data.order?.invoiceNumber || invoiceNumber,
                invoiceFileName: data.order?.invoiceFileName || issueFile.name,
                invoiceIssuedAt: new Date().toISOString(),
              }
            : r
        )
      );
      setConfirmIssuePopup(false);
      setIssueTarget(null);
    } catch {
      setIssueError("Lỗi kết nối máy chủ");
      setConfirmIssuePopup(false);
    } finally {
      setIssueUploading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Trung tâm Hóa đơn Điện tử (Quy trình 2 bước)
          </h1>
          <p className="text-xs text-slate-500">
            Xem nhanh Bill đối chiếu → Bước 1: Gửi bản nháp cho khách xác nhận → Bước 2: Phát hành & tải PDF hóa đơn chính thức
          </p>
        </div>

        <a
          href="/api/admin/invoices/export"
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 hover:border-teal-600 hover:text-teal-700"
        >
          <Download className="h-3.5 w-3.5 text-teal-700" />
          Xuất bảng kê HĐĐT (CSV)
        </a>
      </div>

      {/* Status Filter Pills + Search */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3.5">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "ACTIONABLE", label: `Cần xử lý (${counts.actionable})`, cls: "bg-slate-900 text-white" },
            { id: "CUSTOMER_CONFIRMED", label: `Khách đã xác nhận (${counts.confirmed})`, cls: "bg-emerald-600 text-white" },
            { id: "CUSTOMER_REJECTED", label: `Khách báo sai (${counts.rejected})`, cls: "bg-rose-600 text-white" },
            { id: "DRAFT_SENT", label: `Chờ khách duyệt nháp (${counts.draftSent})`, cls: "bg-blue-600 text-white" },
            { id: "ISSUED", label: `Đã phát hành (${counts.issued})`, cls: "bg-teal-700 text-white" },
            { id: "ALL", label: `Tất cả (${rows.length})`, cls: "bg-slate-700 text-white" },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as InvoiceTab)}
              className={`min-h-[36px] rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${
                tab === t.id
                  ? t.cls
                  : "border border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-600"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm mã đơn, tên Hộ KD / Công ty, MST, tên shop..."
            className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs focus:border-teal-600 focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      {/* Invoice Cards List */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
            Không có phiếu yêu cầu hóa đơn nào trong mục này.
          </div>
        ) : (
          filtered.map((r) => {
            const meta =
              STATUS_META[r.invoiceStatus] || STATUS_META.REQUESTED;
            const cleanZalo = (r.customerPhone || "").replace(/\D/g, "");

            return (
              <div
                key={r.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/admin/orders/${r.id}`}
                        className="inline-flex items-center gap-1 font-mono text-sm font-bold text-teal-800 hover:underline"
                      >
                        {r.orderCode}
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600">
                      <strong className="text-slate-900">
                        {r.invoiceBusinessName || r.shopName}
                      </strong>{" "}
                      · MST:{" "}
                      <span className="font-mono font-bold text-slate-900">
                        {r.invoiceTaxCode || "—"}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Địa chỉ: {r.invoiceTaxAddress || "—"} · Email:{" "}
                      {r.invoiceEmail || "—"}
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-sm font-bold tabular-nums text-teal-700">
                      {formatVnd(r.totalAmount)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {r.items.length} dòng sản phẩm
                    </div>
                  </div>
                </div>

                {/* Rejection reason alert */}
                {r.invoiceStatus === "CUSTOMER_REJECTED" && r.invoiceRejectReason && (
                  <div className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
                    <div className="flex items-start gap-2">
                      <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                      <div>
                        <div className="font-bold">
                          Lý do khách từ chối bản nháp ({formatDateTimeVN(r.invoiceRejectedAt)}):
                        </div>
                        <p className="mt-0.5">{r.invoiceRejectReason}</p>
                      </div>
                    </div>
                    {cleanZalo && (
                      <a
                        href={`https://zalo.me/${cleanZalo}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-blue-700"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        Chat Zalo khách
                      </a>
                    )}
                  </div>
                )}

                {/* Customer Confirmed alert */}
                {r.invoiceStatus === "CUSTOMER_CONFIRMED" && (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    Đại lý đã xác nhận bản nháp chính xác lúc{" "}
                    {formatDateTimeVN(r.invoiceConfirmedAt)} — Bạn có thể xuất hóa đơn chính thức và tải PDF lên ngay.
                  </div>
                )}

                {/* Draft sent info */}
                {r.invoiceStatus === "DRAFT_SENT" && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
                    <span className="flex items-center gap-1.5 font-medium">
                      <Clock className="h-4 w-4 text-blue-600" />
                      Đã gửi bản nháp ({r.invoiceDraftFileName}) lúc{" "}
                      {formatDateTimeVN(r.invoiceDraftSentAt)}. Đang chờ đại lý xác nhận.
                    </span>
                    <a
                      href={`/api/orders/${r.id}/invoice?type=draft`}
                      target="_blank"
                      rel="noreferrer"
                      className="font-bold text-blue-700 underline"
                    >
                      Xem bản nháp PDF
                    </a>
                  </div>
                )}

                {/* Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setBillTarget(r)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
                    >
                      <Receipt className="h-3.5 w-3.5 text-teal-400" />
                      Xem nhanh Bill ({r.items.length} SP)
                    </button>

                    <button
                      type="button"
                      onClick={() => copyTaxInfo(r)}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-teal-600 hover:text-teal-700"
                    >
                      {copiedId === r.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          Đã copy MST
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy thông tin thuế
                        </>
                      )}
                    </button>

                    {cleanZalo && (
                      <a
                        href={`https://zalo.me/${cleanZalo}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-bold text-blue-800 hover:bg-blue-100"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        Zalo
                      </a>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {r.invoiceStatus !== "ISSUED" && (
                      <button
                        type="button"
                        onClick={() => openDraftModal(r)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-blue-600 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-800 hover:bg-blue-600 hover:text-white"
                      >
                        <Send className="h-3.5 w-3.5" />
                        {r.invoiceDraftFileName ? "Gửi lại bản nháp" : "Bước 1: Gửi bản nháp"}
                      </button>
                    )}

                    {r.invoiceStatus === "ISSUED" ? (
                      <div className="flex items-center gap-1.5">
                        <a
                          href={`/api/orders/${r.id}/invoice`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-800"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          Xem HĐ chính ({r.invoiceNumber || "PDF"})
                        </a>
                        <button
                          type="button"
                          onClick={() => openIssueModal(r)}
                          className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                        >
                          Tải lại PDF
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openIssueModal(r)}
                        className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold text-white shadow-xs ${
                          r.invoiceStatus === "CUSTOMER_CONFIRMED"
                            ? "bg-emerald-600 hover:bg-emerald-700"
                            : "bg-teal-700 hover:bg-teal-800"
                        }`}
                      >
                        <Upload className="h-3.5 w-3.5" />
                        Bước 2: Xuất HĐ chính thức
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* QUICK BILL DRAWER (Mobile full-screen / Desktop right slide-over) */}
      {billTarget && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50">
          <div
            className="hidden flex-1 sm:block"
            onClick={() => setBillTarget(null)}
          />
          <div className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 sm:px-5">
              <div>
                <div className="flex items-center gap-2">
                  <Receipt className="h-4 w-4 text-teal-700" />
                  <h2 className="text-sm font-bold text-slate-900">
                    Bill đối chiếu xuất HĐĐT — {billTarget.orderCode}
                  </h2>
                </div>
                <p className="text-[11px] text-slate-500">
                  {billTarget.invoiceBusinessName || billTarget.shopName} · MST:{" "}
                  {billTarget.invoiceTaxCode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBillTarget(null)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {/* Tax Snapshot */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800">
                    Thông tin xuất hóa đơn:
                  </span>
                  <button
                    type="button"
                    onClick={() => copyTaxInfo(billTarget)}
                    className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-bold text-teal-700 ring-1 ring-slate-200"
                  >
                    <Copy className="h-3 w-3" />
                    {copiedId === billTarget.id ? "Đã copy!" : "Copy"}
                  </button>
                </div>
                <div>
                  Đơn vị: <strong>{billTarget.invoiceBusinessName}</strong>
                </div>
                <div>
                  MST: <strong className="font-mono">{billTarget.invoiceTaxCode}</strong>
                </div>
                <div>Địa chỉ: {billTarget.invoiceTaxAddress}</div>
                <div>Email nhận HĐ: {billTarget.invoiceEmail}</div>
              </div>

              {/* Product List with Variant Thumbnails */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-800">
                  Danh sách hàng hóa ({billTarget.items.length} SKU):
                </div>
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {billTarget.items.map((it) => (
                    <div key={it.id} className="flex items-center gap-3 p-3 text-xs">
                      {it.imageUrl ? (
                        <img
                          src={it.imageUrl}
                          alt={it.variantName}
                          className="h-11 w-11 shrink-0 rounded-lg border border-slate-200 bg-slate-50 object-cover"
                        />
                      ) : (
                        <div className="h-11 w-11 shrink-0 rounded-lg bg-slate-100" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="font-mono text-[10px] font-bold text-teal-800">
                          {it.sku}
                        </div>
                        <div className="font-semibold text-slate-900">
                          {it.productName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {it.variantName} · {it.quantity} {it.packUnit} ×{" "}
                          {formatVnd(it.unitPrice)}
                        </div>
                      </div>
                      <div className="text-right font-bold tabular-nums text-slate-900">
                        {formatVnd(it.lineTotal)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Bill Totals */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-600">Tạm tính hàng hóa</span>
                  <span className="font-semibold tabular-nums">
                    {formatVnd(billTarget.subtotal)}
                  </span>
                </div>
                {billTarget.discountAmount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Chiết khấu / Voucher</span>
                    <span className="font-semibold tabular-nums">
                      -{formatVnd(billTarget.discountAmount)}
                    </span>
                  </div>
                )}
                {billTarget.shippingFee > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-600">Phí vận chuyển</span>
                    <span className="font-semibold tabular-nums">
                      {formatVnd(billTarget.shippingFee)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-900">
                  <span>Tổng giá trị hóa đơn</span>
                  <span className="tabular-nums text-teal-700">
                    {formatVnd(billTarget.totalAmount)}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 p-4">
              {billTarget.invoiceStatus !== "ISSUED" && (
                <button
                  type="button"
                  onClick={() => {
                    const target = billTarget;
                    setBillTarget(null);
                    openDraftModal(target);
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700"
                >
                  <Send className="h-3.5 w-3.5" />
                  Gửi bản nháp PDF
                </button>
              )}
              <button
                type="button"
                onClick={() => setBillTarget(null)}
                className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 1 MODAL: Upload Draft Invoice */}
      {draftTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Bước 1: Gửi Bản nháp HĐĐT — {draftTarget.orderCode}
              </h3>
              <button
                type="button"
                onClick={() => setDraftTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Khách hàng sẽ nhận được thông báo và bản nháp PDF này để kiểm tra thông tin MST, tên đơn vị, danh sách sản phẩm trước khi bạn phát hành hóa đơn chính thức.
            </p>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  File bản nháp HĐĐT (PDF, tối đa 10MB) *
                </label>
                <input
                  type="file"
                  accept="application/pdf"
                  onChange={(e) => setDraftFile(e.target.files?.[0] || null)}
                  className="w-full rounded-xl border border-slate-200 p-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Ghi chú gửi kèm cho đại lý (tùy chọn)
                </label>
                <textarea
                  rows={2}
                  value={draftNote}
                  onChange={(e) => setDraftNote(e.target.value)}
                  placeholder="VD: Shop kiểm tra kỹ MST và địa chỉ, bấm xác nhận để bên em phát hành hóa đơn gốc nhé!"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-teal-600 focus:outline-none"
                />
              </div>
              {draftError && (
                <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                  {draftError}
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setDraftTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!draftFile) {
                    setDraftError("Vui lòng chọn file bản nháp PDF");
                    return;
                  }
                  setDraftError("");
                  setConfirmDraftPopup(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700"
              >
                <Send className="h-3.5 w-3.5" />
                Tiếp tục gửi bản nháp
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 1 CONFIRM POPUP */}
      {confirmDraftPopup && draftTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/65 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
                <Send className="h-5 w-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  Xác nhận gửi Bản nháp HĐĐT?
                </h4>
                <p className="mt-1 text-xs text-slate-600">
                  Gửi file <strong>{draftFile?.name}</strong> tới đại lý{" "}
                  <strong>{draftTarget.shopName}</strong> (đơn{" "}
                  <strong>{draftTarget.orderCode}</strong>) để khách kiểm tra & xác nhận.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                disabled={draftUploading}
                onClick={() => setConfirmDraftPopup(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700"
              >
                Quay lại
              </button>
              <button
                type="button"
                disabled={draftUploading}
                onClick={executeSendDraft}
                className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {draftUploading ? "Đang gửi..." : "Chắc chắn gửi bản nháp"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 2 MODAL: Upload Official Issued Invoice */}
      {issueTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Bước 2: Phát hành HĐĐT chính thức — {issueTarget.orderCode}
              </h3>
              <button
                type="button"
                onClick={() => setIssueTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {issueTarget.invoiceStatus !== "CUSTOMER_CONFIRMED" &&
              issueTarget.invoiceStatus !== "ISSUED" && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <span>
                    Lưu ý: Đại lý <strong>chưa xác nhận bản nháp</strong>. Khuyến nghị gửi Bản nháp ở Bước 1 trước để tránh sai sót phải hủy/xuất lại hóa đơn.
                  </span>
                </div>
              )}

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Số hóa đơn điện tử (VD: 00001234)
                </label>
                <input
                  type="text"
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  placeholder="Nhập số hóa đơn..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-bold focus:border-teal-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  File Hóa đơn điện tử chính thức (PDF, tối đa 10MB) *
                </label>
                <input
                  type="file"
                  accept="application/pdf"
                  onChange={(e) => setIssueFile(e.target.files?.[0] || null)}
                  className="w-full rounded-xl border border-slate-200 p-2 text-xs"
                />
              </div>
              {issueError && (
                <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                  {issueError}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setIssueTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!issueFile) {
                    setIssueError("Vui lòng chọn file PDF hóa đơn chính thức");
                    return;
                  }
                  setIssueError("");
                  setConfirmIssuePopup(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
              >
                <Upload className="h-3.5 w-3.5" />
                Tiếp tục phát hành
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 2 CONFIRM POPUP */}
      {confirmIssuePopup && issueTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/65 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  Chắc chắn phát hành Hóa đơn chính thức?
                </h4>
                <p className="mt-1 text-xs text-slate-600">
                  File <strong>{issueFile?.name}</strong>{" "}
                  {invoiceNumber ? `(Số HĐ: ${invoiceNumber})` : ""} sẽ được gắn chính thức vào đơn{" "}
                  <strong>{issueTarget.orderCode}</strong> và gửi thông báo tới đại lý{" "}
                  <strong>{issueTarget.shopName}</strong>.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                disabled={issueUploading}
                onClick={() => setConfirmIssuePopup(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700"
              >
                Kiểm tra lại
              </button>
              <button
                type="button"
                disabled={issueUploading}
                onClick={executeIssueOfficial}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {issueUploading ? "Đang phát hành..." : "Chắc chắn phát hành"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
