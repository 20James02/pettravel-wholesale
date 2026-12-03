"use client";

import { useState } from "react";
import { Save, CheckCircle2, MessageCircle, CreditCard, Shield } from "lucide-react";
import type { WholesaleSettings } from "@/lib/settings";
import { broadcastSettingsUpdate } from "@/components/SettingsProvider";

export function AdminSettingsClient({
  initialSettings,
}: {
  initialSettings: WholesaleSettings;
}) {
  const [form, setForm] = useState(initialSettings);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg("");
    setError("");
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không thể lưu cấu hình");
        return;
      }
      const savedSettings = (data.settings as WholesaleSettings) || form;
      setForm(savedSettings);
      broadcastSettingsUpdate(savedSettings);
      setMsg("Đã lưu cấu hình & đồng bộ thời gian thực tới toàn bộ khách hàng!");
    } catch {
      setError("Lỗi kết nối máy chủ");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">
          Cấu hình Hệ thống & Vận hành
        </h1>
        <p className="text-xs text-slate-500">
          Quản lý thông tin Zalo Admin tiếp nhận đăng ký, tài khoản ngân hàng nhận cọc và chính sách sỉ
        </p>
      </div>

      {/* Zalo Config */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-xs shadow-xs">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5 text-sm font-bold text-slate-900">
          <MessageCircle className="h-4 w-4 text-sky-600" />
          Thông tin Zalo Admin & Đăng ký đại lý
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Số điện thoại Zalo Admin *
            </label>
            <input
              type="text"
              required
              value={form.zaloPhone}
              onChange={(e) => setForm({ ...form, zaloPhone: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Tên hiển thị Zalo *
            </label>
            <input
              type="text"
              required
              value={form.zaloName}
              onChange={(e) => setForm({ ...form, zaloName: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block font-semibold text-slate-700">
              Mẫu tin nhắn gợi ý cho khách đăng ký qua Zalo
            </label>
            <textarea
              rows={3}
              value={form.zaloSampleMessage}
              onChange={(e) =>
                setForm({ ...form, zaloSampleMessage: e.target.value })
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2"
            />
          </div>
        </div>
      </div>

      {/* Bank Config */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-xs shadow-xs">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5 text-sm font-bold text-slate-900">
          <CreditCard className="h-4 w-4 text-emerald-600" />
          Tài khoản Ngân hàng nhận cọc / chuyển khoản
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Ngân hàng
            </label>
            <input
              type="text"
              required
              value={form.bankName}
              onChange={(e) => setForm({ ...form, bankName: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Số tài khoản
            </label>
            <input
              type="text"
              required
              value={form.bankAccountNumber}
              onChange={(e) =>
                setForm({ ...form, bankAccountNumber: e.target.value })
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Chủ tài khoản
            </label>
            <input
              type="text"
              required
              value={form.bankAccountName}
              onChange={(e) =>
                setForm({ ...form, bankAccountName: e.target.value })
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2"
            />
          </div>
        </div>
      </div>

      {/* Wholesale Policy */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-xs shadow-xs">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5 text-sm font-bold text-slate-900">
          <Shield className="h-4 w-4 text-teal-700" />
          Chính sách bán sỉ & Hỗ trợ
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Tiền cọc mặc định đơn đầu (VND)
            </label>
            <input
              type="number"
              min={0}
              step={50000}
              value={form.firstOrderDepositAmount}
              onChange={(e) =>
                setForm({
                  ...form,
                  firstOrderDepositAmount: Math.max(
                    0,
                    parseInt(e.target.value || "0", 10)
                  ),
                })
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono font-bold"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Ngưỡng Freeship (VND)
            </label>
            <input
              type="number"
              min={0}
              step={100000}
              value={form.freeshipThreshold}
              onChange={(e) =>
                setForm({
                  ...form,
                  freeshipThreshold: Math.max(
                    0,
                    parseInt(e.target.value || "0", 10)
                  ),
                })
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono font-bold"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Hotline CSKH
            </label>
            <input
              type="text"
              required
              value={form.supportHotline}
              onChange={(e) =>
                setForm({ ...form, supportHotline: e.target.value })
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}
      {msg && (
        <div className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4" />
          {msg}
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-6 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-teal-800 disabled:opacity-60"
        >
          <Save className="h-4 w-4" />
          {saving ? "Đang lưu..." : "Lưu cấu hình hệ thống"}
        </button>
      </div>
    </form>
  );
}
