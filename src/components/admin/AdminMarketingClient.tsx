"use client";

import { useState } from "react";
import { Ticket, Megaphone, Trash2, Send, CheckCircle2 } from "lucide-react";
import { formatVnd } from "@/lib/text";

export interface AdminVoucherRow {
  id: string;
  code: string;
  title: string;
  description: string;
  discountType: string;
  discountValue: number;
  minOrderValue: number;
  maxDiscount: number | null;
  expiresAt: string;
  isActive: boolean;
}

export function AdminMarketingClient({
  initialVouchers,
  activeDealerCount,
}: {
  initialVouchers: AdminVoucherRow[];
  activeDealerCount: number;
}) {
  const [vouchers, setVouchers] = useState(initialVouchers);
  const [vForm, setVForm] = useState({
    code: "",
    title: "",
    description: "",
    discountType: "FIXED",
    discountValue: "100000",
    minOrderValue: "3000000",
    maxDiscount: "",
    expiresAt: new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10),
  });
  const [vMsg, setVMsg] = useState("");

  // Broadcast state
  const [bTitle, setBTitle] = useState("");
  const [bMessage, setBMessage] = useState("");
  const [bLink, setBLink] = useState("/");
  const [bSending, setBSending] = useState(false);
  const [bResult, setBResult] = useState("");

  const handleCreateVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    setVMsg("");
    const res = await fetch("/api/admin/vouchers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: vForm.code,
        title: vForm.title,
        description: vForm.description,
        discountType: vForm.discountType,
        discountValue: parseInt(vForm.discountValue || "0", 10),
        minOrderValue: parseInt(vForm.minOrderValue || "0", 10),
        maxDiscount: vForm.maxDiscount
          ? parseInt(vForm.maxDiscount, 10)
          : null,
        expiresAt: vForm.expiresAt,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setVMsg(data.error || "Không thể tạo voucher");
      return;
    }
    setVouchers((prev) => [data.voucher, ...prev]);
    setVForm((p) => ({ ...p, code: "", title: "", description: "" }));
    setVMsg("Đã tạo mã voucher mới!");
  };

  const handleToggleVoucher = async (v: AdminVoucherRow) => {
    const res = await fetch("/api/admin/vouchers", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: v.id, isActive: !v.isActive }),
    });
    if (res.ok) {
      setVouchers((prev) =>
        prev.map((x) => (x.id === v.id ? { ...x, isActive: !v.isActive } : x))
      );
    }
  };

  const handleDeleteVoucher = async (id: string) => {
    const res = await fetch("/api/admin/vouchers", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    if (res.ok) {
      setVouchers((prev) => prev.filter((x) => x.id !== id));
    }
  };

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    setBSending(true);
    setBResult("");
    try {
      const res = await fetch("/api/admin/notifications/broadcast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: bTitle,
          message: bMessage,
          type: "VOUCHER",
          linkUrl: bLink || "/",
        }),
      });
      const data = await res.json();
      setBResult(data.message || data.error || "Đã gửi thông báo");
      if (res.ok) {
        setBTitle("");
        setBMessage("");
      }
    } finally {
      setBSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">
          Voucher & Thông báo Đại lý
        </h1>
        <p className="text-xs text-slate-500">
          Tạo mã giảm giá đơn sỉ và gửi thông báo hàng loạt tới {activeDealerCount} đại lý đang hoạt động
        </p>
      </div>

      {/* Broadcast Box */}
      <form
        onSubmit={handleBroadcast}
        className="space-y-3 rounded-2xl border border-teal-200 bg-white p-5 text-xs shadow-xs"
      >
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Megaphone className="h-4 w-4 text-teal-700" />
          Gửi Thông báo cho Toàn bộ Đại lý ({activeDealerCount} shop)
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <input
            type="text"
            required
            placeholder="Tiêu đề thông báo (VD: Lô balo mới T12 đã cập kho!) *"
            value={bTitle}
            onChange={(e) => setBTitle(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 sm:col-span-2"
          />
          <input
            type="text"
            placeholder="Link đích (VD: / hoặc /account?tab=vouchers)"
            value={bLink}
            onChange={(e) => setBLink(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 font-mono"
          />
        </div>
        <textarea
          rows={2}
          required
          placeholder="Nội dung chi tiết gửi tới đại lý..."
          value={bMessage}
          onChange={(e) => setBMessage(e.target.value)}
          className="w-full rounded-xl border border-slate-200 px-3 py-2"
        />
        {bResult && (
          <div className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 font-semibold text-emerald-700">
            <CheckCircle2 className="h-4 w-4" />
            {bResult}
          </div>
        )}
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={bSending}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-5 py-2.5 font-bold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            <Send className="h-3.5 w-3.5" />
            {bSending ? "Đang gửi..." : "Gửi thông báo ngay"}
          </button>
        </div>
      </form>

      {/* Vouchers Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <form
          onSubmit={handleCreateVoucher}
          className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-xs lg:col-span-5"
        >
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Ticket className="h-4 w-4 text-teal-700" />
            Tạo mã Voucher sỉ mới
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="text"
              required
              placeholder="Mã (VD: SI300K) *"
              value={vForm.code}
              onChange={(e) => setVForm({ ...vForm, code: e.target.value })}
              className="rounded-xl border border-slate-200 px-3 py-2 font-mono uppercase"
            />
            <select
              value={vForm.discountType}
              onChange={(e) =>
                setVForm({ ...vForm, discountType: e.target.value })
              }
              className="rounded-xl border border-slate-200 bg-white px-3 py-2"
            >
              <option value="FIXED">Giảm tiền cố định (VND)</option>
              <option value="PERCENT">Giảm theo phần trăm (%)</option>
            </select>
          </div>
          <input
            type="text"
            required
            placeholder="Tiêu đề khuyến mãi *"
            value={vForm.title}
            onChange={(e) => setVForm({ ...vForm, title: e.target.value })}
            className="w-full rounded-xl border border-slate-200 px-3 py-2"
          />
          <input
            type="text"
            placeholder="Mô tả ngắn"
            value={vForm.description}
            onChange={(e) =>
              setVForm({ ...vForm, description: e.target.value })
            }
            className="w-full rounded-xl border border-slate-200 px-3 py-2"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                {vForm.discountType === "PERCENT"
                  ? "Phần trăm giảm (%)"
                  : "Số tiền giảm (VND)"}
              </label>
              <input
                type="number"
                required
                min={1}
                value={vForm.discountValue}
                onChange={(e) =>
                  setVForm({ ...vForm, discountValue: e.target.value })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                Đơn tối thiểu (VND)
              </label>
              <input
                type="number"
                min={0}
                value={vForm.minOrderValue}
                onChange={(e) =>
                  setVForm({ ...vForm, minOrderValue: e.target.value })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                Giảm tối đa (nếu %)
              </label>
              <input
                type="number"
                min={0}
                placeholder="Không giới hạn"
                value={vForm.maxDiscount}
                onChange={(e) =>
                  setVForm({ ...vForm, maxDiscount: e.target.value })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                Ngày hết hạn *
              </label>
              <input
                type="date"
                required
                value={vForm.expiresAt}
                onChange={(e) =>
                  setVForm({ ...vForm, expiresAt: e.target.value })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
            </div>
          </div>
          {vMsg && (
            <div className="rounded-lg bg-teal-50 px-3 py-2 font-semibold text-teal-800">
              {vMsg}
            </div>
          )}
          <button
            type="submit"
            className="w-full rounded-xl bg-teal-700 py-2.5 font-bold text-white hover:bg-teal-800"
          >
            Tạo Voucher
          </button>
        </form>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white lg:col-span-7">
          <div className="divide-y divide-slate-100 text-xs">
            {vouchers.length === 0 ? (
              <div className="p-8 text-center text-slate-400">
                Chưa có voucher nào.
              </div>
            ) : (
              vouchers.map((v) => (
                <div
                  key={v.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-teal-50 px-2 py-0.5 font-mono font-bold text-teal-800">
                        {v.code}
                      </span>
                      <span className="font-bold text-slate-900">{v.title}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          v.isActive
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {v.isActive ? "Đang bật" : "Đã tắt"}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      Giảm:{" "}
                      <strong>
                        {v.discountType === "PERCENT"
                          ? `${v.discountValue}%`
                          : formatVnd(v.discountValue)}
                      </strong>{" "}
                      · Đơn tối thiểu: {formatVnd(v.minOrderValue)} · HSD:{" "}
                      {new Date(v.expiresAt).toLocaleDateString("vi-VN")}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleToggleVoucher(v)}
                      className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      {v.isActive ? "Tắt" : "Bật"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteVoucher(v.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
