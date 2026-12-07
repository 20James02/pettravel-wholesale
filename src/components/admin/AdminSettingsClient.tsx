"use client";

import { useRef, useState } from "react";
import {
  Save,
  CheckCircle2,
  MessageCircle,
  CreditCard,
  Shield,
  Share2,
  Upload,
  RotateCcw,
  Image as ImageIcon,
  Bell,
  Send,
} from "lucide-react";
import type { WholesaleSettings } from "@/lib/settings";
import { broadcastSettingsUpdate } from "@/components/SettingsProvider";

export function AdminSettingsClient({
  initialSettings,
  initialTelegramMasked = "",
  initialHasTelegramToken = false,
  initialTelegramBotId = "",
}: {
  initialSettings: WholesaleSettings;
  initialTelegramMasked?: string;
  initialHasTelegramToken?: boolean;
  initialTelegramBotId?: string;
}) {
  const [form, setForm] = useState(initialSettings);
  const [telegramMasked, setTelegramMasked] = useState(initialTelegramMasked);
  const [hasTelegramToken, setHasTelegramToken] = useState(
    initialHasTelegramToken
  );
  const [savedBotId, setSavedBotId] = useState(initialTelegramBotId);
  const [clearTelegramToken, setClearTelegramToken] = useState(false);
  const [testingTelegram, setTestingTelegram] = useState(false);
  const [detectingChatId, setDetectingChatId] = useState(false);
  const [telegramBotUsername, setTelegramBotUsername] = useState("");
  const [telegramStatusOk, setTelegramStatusOk] = useState<boolean | null>(null);
  const [telegramMsg, setTelegramMsg] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploadingOg, setUploadingOg] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleUploadOgImage = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingOg(true);
    setError("");
    setMsg("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", "branding");
      const res = await fetch("/api/admin/upload", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok || !data.url) {
        setError(data.error || "Không thể tải ảnh thumbnail lên");
        return;
      }
      setForm((prev) => ({ ...prev, ogImageUrl: data.url as string }));
      setMsg(
        "Đã tải ảnh thumbnail lên thành công! Bấm \"Lưu cấu hình hệ thống\" để áp dụng."
      );
    } catch {
      setError("Lỗi kết nối khi tải ảnh thumbnail");
    } finally {
      setUploadingOg(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg("");
    setError("");
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          clearTelegramToken,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không thể lưu cấu hình");
        return;
      }
      const savedSettings = (data.settings as WholesaleSettings & {
        telegramBotTokenMasked?: string;
        hasTelegramBotToken?: boolean;
        telegramBotId?: string;
      }) || form;
      setForm({ ...savedSettings, telegramBotToken: "" });
      setTelegramMasked(savedSettings.telegramBotTokenMasked || "");
      setHasTelegramToken(Boolean(savedSettings.hasTelegramBotToken));
      setSavedBotId(savedSettings.telegramBotId || "");
      setClearTelegramToken(false);
      broadcastSettingsUpdate(savedSettings);
      setMsg("Đã lưu cấu hình & đồng bộ thời gian thực tới toàn bộ khách hàng!");
    } catch {
      setError("Lỗi kết nối máy chủ");
    } finally {
      setSaving(false);
    }
  };

  const previewImg = form.ogImageUrl?.trim() || "/brand-logo.png";
  const previewTitle =
    form.ogTitle?.trim() || "LyePet WholeSale - Tổng kho Phụ Kiện Thú Cưng";
  const previewDesc =
    form.ogDescription?.trim() ||
    "Bảng giá sỉ phụ kiện thú cưng cập nhật thời gian thực, tìm kiếm SKU tức thì và đặt hàng siêu tốc.";

  return (
    <form onSubmit={handleSave} className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">
          Cấu hình Hệ thống & Vận hành
        </h1>
        <p className="text-xs text-slate-500">
          Quản lý ảnh thumbnail khi gửi link (Zalo / Facebook), thông tin Zalo Admin và chính sách sỉ
        </p>
      </div>

      {/* Link Share Thumbnail (Open Graph) */}
      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 text-xs shadow-xs">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Share2 className="h-4 w-4 text-teal-700" />
            Thumbnail &amp; Xem trước Link chia sẻ (Zalo / Facebook / Telegram)
          </div>
          <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[10px] font-bold text-teal-800">
            Tỉ lệ khuyên dùng 1200×630px
          </span>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left: Form controls */}
          <div className="space-y-3 lg:col-span-7">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Ảnh Thumbnail link chia sẻ (og:image)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleUploadOgImage}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingOg}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-teal-800 disabled:opacity-60"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingOg ? "Đang tải ảnh lên..." : "Tải ảnh lên (R2)"}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setForm({ ...form, ogImageUrl: "/brand-logo.png" })
                  }
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Dùng logo mặc định
                </button>
              </div>
              <input
                type="text"
                value={form.ogImageUrl || ""}
                onChange={(e) =>
                  setForm({ ...form, ogImageUrl: e.target.value })
                }
                placeholder="https://... hoặc /brand-logo.png"
                className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-[11px] text-slate-700"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Hỗ trợ JPG, PNG, WebP (tối đa 5MB). Sau khi đổi ảnh và lưu, Zalo/Facebook có thể mất vài phút hoặc cần dán link mới để cập nhật cache.
              </p>
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Tiêu đề hiển thị khi gửi link (og:title)
              </label>
              <input
                type="text"
                maxLength={160}
                value={form.ogTitle || ""}
                onChange={(e) => setForm({ ...form, ogTitle: e.target.value })}
                placeholder="LyePet WholeSale - Tổng kho Phụ Kiện Thú Cưng"
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Mô tả ngắn khi gửi link (og:description)
              </label>
              <textarea
                rows={2}
                maxLength={360}
                value={form.ogDescription || ""}
                onChange={(e) =>
                  setForm({ ...form, ogDescription: e.target.value })
                }
                placeholder="Bảng giá sỉ phụ kiện thú cưng cập nhật thời gian thực..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
            </div>
          </div>

          {/* Right: Live Preview Card */}
          <div className="lg:col-span-5">
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
              <ImageIcon className="h-3.5 w-3.5" />
              Xem trước khi gửi qua Zalo / Messenger
            </div>
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 text-white shadow-sm">
              <div className="relative aspect-[1.91/1] w-full overflow-hidden bg-slate-800">
                {previewImg ? (
                  <img
                    src={previewImg}
                    alt="Xem trước thumbnail link"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-slate-500">
                    Chưa có ảnh thumbnail
                  </div>
                )}
              </div>
              <div className="space-y-1 p-3">
                <div className="line-clamp-1 text-xs font-bold text-white">
                  {previewTitle}
                </div>
                <div className="line-clamp-2 text-[11px] leading-snug text-slate-300">
                  {previewDesc}
                </div>
                <div className="pt-0.5 text-[10px] font-medium text-sky-300">
                  wholesale.lyepet.com
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Zalo Config */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-xs shadow-xs">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5 text-sm font-bold text-slate-900">
          <MessageCircle className="h-4 w-4 text-sky-600" />
          Thông tin Zalo Admin &amp; Đăng ký đại lý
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
              Liên kết Nhóm sỉ Zalo (tùy chọn)
            </label>
            <input
              type="url"
              value={form.zaloGroupUrl || ""}
              onChange={(e) =>
                setForm({ ...form, zaloGroupUrl: e.target.value })
              }
              placeholder="https://zalo.me/g/..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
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

      {/* WhatsApp International Contact Config */}
      <div className="space-y-3 rounded-2xl border border-emerald-200 bg-white p-5 text-xs shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <MessageCircle className="h-4 w-4 text-emerald-600" />
            Kênh WhatsApp Quốc tế (Tự động bật khi khách chọn ngôn ngữ ngoài Tiếng Việt / IP ngoài VN)
          </div>
          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
            International Buyers
          </span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Số WhatsApp Admin (kèm mã quốc gia, VD: +84868247625)
            </label>
            <input
              type="text"
              value={form.whatsappPhone || ""}
              onChange={(e) =>
                setForm({ ...form, whatsappPhone: e.target.value })
              }
              placeholder="+84868247625"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Tên hiển thị WhatsApp Admin
            </label>
            <input
              type="text"
              value={form.whatsappName || ""}
              onChange={(e) =>
                setForm({ ...form, whatsappName: e.target.value })
              }
              placeholder="LyePet WholeSale Global"
              className="w-full rounded-xl border border-slate-200 px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Liên kết Nhóm sỉ WhatsApp (tùy chọn)
            </label>
            <input
              type="url"
              value={form.whatsappGroupUrl || ""}
              onChange={(e) =>
                setForm({ ...form, whatsappGroupUrl: e.target.value })
              }
              placeholder="https://chat.whatsapp.com/..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Tỷ giá quy đổi USD tham khảo (1 USD = ? VNĐ cho khách quốc tế)
            </label>
            <input
              type="number"
              min={10000}
              max={100000}
              step={100}
              value={form.usdExchangeRate ?? 25500}
              onChange={(e) =>
                setForm({
                  ...form,
                  usdExchangeRate: Math.max(10000, Number(e.target.value || 25500)),
                })
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block font-semibold text-slate-700">
              Mẫu tin nhắn gợi ý cho khách đăng ký qua WhatsApp (Tiếng Anh)
            </label>
            <textarea
              rows={3}
              value={form.whatsappSampleMessage || ""}
              onChange={(e) =>
                setForm({ ...form, whatsappSampleMessage: e.target.value })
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
          Chính sách bán sỉ &amp; Hỗ trợ
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Đơn hàng tối thiểu (VND)
            </label>
            <input
              type="number"
              min={0}
              step={100000}
              value={form.minOrderAmount ?? 2000000}
              onChange={(e) =>
                setForm({
                  ...form,
                  minOrderAmount: Math.max(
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

      {/* Telegram Real-Time Admin Alerts */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-xs shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Bell className="h-4 w-4 text-teal-700" />
            Cảnh báo tức thì qua Telegram Bot (Dành riêng cho Chủ kho)
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
              hasTelegramToken && form.telegramChatId
                ? "bg-emerald-50 text-emerald-700"
                : "bg-slate-100 text-slate-500"
            }`}
          >
            {hasTelegramToken && form.telegramChatId
              ? "Đã cấu hình"
              : "Chưa kết nối"}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Telegram Bot Token{" "}
              {hasTelegramToken && !clearTelegramToken && (
                <span className="font-mono text-[10px] text-emerald-700">
                  ({telegramMasked})
                </span>
              )}
            </label>
            <input
              type="password"
              autoComplete="off"
              placeholder={
                hasTelegramToken
                  ? "Để trống để giữ nguyên token hiện tại"
                  : "123456789:AAH..."
              }
              value={form.telegramBotToken}
              onChange={(e) => {
                setClearTelegramToken(false);
                setForm({ ...form, telegramBotToken: e.target.value });
              }}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
            />
            {hasTelegramToken && (
              <button
                type="button"
                onClick={() => {
                  setClearTelegramToken(true);
                  setForm({ ...form, telegramBotToken: "" });
                }}
                className="mt-1 text-[10px] font-semibold text-rose-600 hover:underline"
              >
                {clearTelegramToken
                  ? "Sẽ xóa token khi bấm Lưu"
                  : "Xóa Bot Token đã lưu"}
              </button>
            )}
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label className="font-semibold text-slate-700">
                Chat ID / Group ID nhận tin
              </label>
              <button
                type="button"
                disabled={detectingChatId || (!hasTelegramToken && !form.telegramBotToken.trim())}
                onClick={async () => {
                  setDetectingChatId(true);
                  setTelegramMsg("");
                  setTelegramStatusOk(null);
                  try {
                    const res = await fetch("/api/admin/settings/test-telegram", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        action: "detect",
                        telegramBotToken: form.telegramBotToken,
                      }),
                    });
                    const json = await res.json();
                    if (!res.ok || !json.ok) {
                      setTelegramStatusOk(false);
                      setTelegramMsg(json.error || "Không thể tự lấy Chat ID");
                      return;
                    }
                    if (json.botUsername) setTelegramBotUsername(json.botUsername);
                    if (json.botId) setSavedBotId(String(json.botId));
                    const chats = Array.isArray(json.chats) ? json.chats : [];
                    if (chats.length === 0) {
                      const handle = json.botUsername ? `@${json.botUsername}` : "Bot Telegram";
                      setTelegramStatusOk(false);
                      setTelegramMsg(
                        `Bot ${handle} đang hoạt động nhưng chưa có ai nhắn tin cho Bot! Hãy bấm mở t.me/${json.botUsername || ""} trên Telegram, bấm nút Start (/start), rồi bấm lại "Tự lấy Chat ID".`
                      );
                      return;
                    }
                    const latest = chats[0];
                    setForm((prev) => ({ ...prev, telegramChatId: String(latest.id) }));
                    setTelegramStatusOk(true);
                    setTelegramMsg(
                      `Đã tự điền Chat ID ${latest.id} (${latest.title} — ${latest.type === "private" ? "Cá nhân" : "Nhóm"}). Hãy bấm "Gửi tin nhắn thử" và "Lưu cấu hình hệ thống" bên dưới!`
                    );
                  } catch {
                    setTelegramStatusOk(false);
                    setTelegramMsg("Lỗi kết nối khi lấy Chat ID từ Telegram.");
                  } finally {
                    setDetectingChatId(false);
                  }
                }}
                className="text-[11px] font-bold text-teal-700 hover:text-teal-800 hover:underline disabled:cursor-not-allowed disabled:text-slate-400"
              >
                {detectingChatId ? "Đang dò..." : "⚡ Tự lấy Chat ID"}
              </button>
            </div>
            <input
              type="text"
              placeholder="VD: 5123456789 hoặc -1001234567890"
              value={form.telegramChatId || ""}
              onChange={(e) =>
                setForm({ ...form, telegramChatId: e.target.value })
              }
              className={`w-full rounded-xl border px-3 py-2 font-mono ${
                (() => {
                  const typedPrefix = form.telegramBotToken.includes(":")
                    ? form.telegramBotToken.trim().split(":")[0]
                    : "";
                  const activeBotId = typedPrefix || savedBotId;
                  return Boolean(
                    activeBotId &&
                      (form.telegramChatId || "").trim() === activeBotId
                  );
                })()
                  ? "border-rose-400 bg-rose-50/60 text-rose-900"
                  : "border-slate-200"
              }`}
            />
            {(() => {
              const typedPrefix = form.telegramBotToken.includes(":")
                ? form.telegramBotToken.trim().split(":")[0]
                : "";
              const activeBotId = typedPrefix || savedBotId;
              if (
                activeBotId &&
                (form.telegramChatId || "").trim() === activeBotId
              ) {
                return (
                  <p className="mt-1 text-[10.5px] font-semibold text-rose-600">
                    ⚠️ Số {activeBotId} là ID của chính con Bot (không phải ID người nhận). Hãy mở Bot trên Telegram bấm Start rồi nhấn &ldquo;⚡ Tự lấy Chat ID&rdquo;.
                  </p>
                );
              }
              return null;
            })()}
          </div>
          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Ngưỡng cảnh báo tồn kho thấp
            </label>
            <input
              type="number"
              min={1}
              max={500}
              value={form.lowStockThreshold ?? 10}
              onChange={(e) =>
                setForm({
                  ...form,
                  lowStockThreshold: Math.max(
                    1,
                    parseInt(e.target.value || "10", 10)
                  ),
                })
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono font-bold"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-1.5 font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={form.telegramAlertOnOrder ?? true}
                onChange={(e) =>
                  setForm({ ...form, telegramAlertOnOrder: e.target.checked })
                }
                className="h-4 w-4 rounded accent-teal-700"
              />
              Báo đơn sỉ mới
            </label>
            <label className="flex items-center gap-1.5 font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={form.telegramAlertOnCancel ?? true}
                onChange={(e) =>
                  setForm({ ...form, telegramAlertOnCancel: e.target.checked })
                }
                className="h-4 w-4 rounded accent-teal-700"
              />
              Báo hủy đơn
            </label>
            <label className="flex items-center gap-1.5 font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={form.telegramAlertOnLowStock ?? true}
                onChange={(e) =>
                  setForm({
                    ...form,
                    telegramAlertOnLowStock: e.target.checked,
                  })
                }
                className="h-4 w-4 rounded accent-teal-700"
              />
              Báo SKU chạm ngưỡng tồn thấp
            </label>
          </div>

          <button
            type="button"
            disabled={testingTelegram}
            onClick={async () => {
              if (clearTelegramToken && !form.telegramBotToken.trim()) {
                setTelegramStatusOk(false);
                setTelegramMsg(
                  "Bạn vừa chọn xóa Bot Token. Hãy nhập Bot Token mới hoặc tải lại trang để giữ token cũ."
                );
                return;
              }
              setTestingTelegram(true);
              setTelegramMsg("");
              setTelegramStatusOk(null);
              try {
                const res = await fetch("/api/admin/settings/test-telegram", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    telegramBotToken: form.telegramBotToken,
                    telegramChatId: form.telegramChatId,
                  }),
                });
                const json = await res.json();
                setTelegramStatusOk(res.ok && Boolean(json.ok));
                setTelegramMsg(
                  res.ok
                    ? "✅ Đã gửi tin nhắn thử tới Telegram thành công! Hãy bấm \"Lưu cấu hình hệ thống\" bên dưới nếu bạn vừa thay đổi thông tin."
                    : json.error || "Không gửi được tin nhắn thử"
                );
              } catch {
                setTelegramStatusOk(false);
                setTelegramMsg("Lỗi kết nối máy chủ khi gửi tin nhắn thử.");
              } finally {
                setTestingTelegram(false);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-800 hover:bg-teal-100 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            {testingTelegram ? "Đang gửi..." : "Gửi tin nhắn thử"}
          </button>
        </div>

        {telegramMsg && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold leading-relaxed ${
              telegramStatusOk
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-amber-200 bg-amber-50 text-amber-900"
            }`}
          >
            <div>{telegramMsg}</div>
            {telegramBotUsername && !telegramStatusOk && (
              <a
                href={`https://t.me/${telegramBotUsername}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1.5 inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-teal-800"
              >
                Mở @{telegramBotUsername} trên Telegram để bấm Start ↗
              </a>
            )}
          </div>
        )}
      </div>

      {/* Marketing & Retargeting Pixels (GA4 / Meta / TikTok) */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-xs shadow-xs">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Share2 className="h-4 w-4 text-teal-700" />
            Mã theo dõi Traffic &amp; Retargeting (GA4 · Meta Pixel · TikTok Pixel)
          </div>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-600">
            Tự động tắt trong trang /admin
          </span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Google Analytics 4 (Measurement ID)
            </label>
            <input
              type="text"
              placeholder="G-XXXXXXXXXX"
              value={form.ga4MeasurementId || ""}
              onChange={(e) =>
                setForm({
                  ...form,
                  ga4MeasurementId: e.target.value.toUpperCase(),
                })
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono uppercase"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Meta / Facebook Pixel ID
            </label>
            <input
              type="text"
              placeholder="123456789012345"
              value={form.metaPixelId || ""}
              onChange={(e) =>
                setForm({ ...form, metaPixelId: e.target.value })
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              TikTok Pixel ID
            </label>
            <input
              type="text"
              placeholder="CXXXXXXXXXXXX"
              value={form.tiktokPixelId || ""}
              onChange={(e) =>
                setForm({
                  ...form,
                  tiktokPixelId: e.target.value.toUpperCase(),
                })
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono uppercase"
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
