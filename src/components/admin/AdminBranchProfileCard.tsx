"use client";

import { useState } from "react";
import {
  Bell,
  Building2,
  Check,
  Copy,
  Link2,
  Loader2,
  Phone,
  Save,
  Send,
  Sparkles,
  Tag,
} from "lucide-react";
import {
  ADMIN_TAG_COLORS,
  getAdminTagStyle,
  type AdminTagColor,
} from "@/lib/admin-scope";

export interface AdminBranchProfileDTO {
  userId: string;
  refSlug: string;
  tagName: string;
  tagColor: string;
  isLinkActive: boolean;
  zaloPhone: string;
  zaloName: string;
  zaloSampleMessage: string;
  zaloGroupUrl: string;
  whatsappPhone: string;
  whatsappName: string;
  whatsappSampleMessage: string;
  whatsappGroupUrl: string;
  supportHotline: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountName: string;
  telegramBotToken: string;
  telegramBotTokenMasked: string;
  hasTelegramBotToken: boolean;
  telegramChatId: string;
  telegramAlertOnOrder: boolean;
  telegramAlertOnCancel: boolean;
  telegramAlertOnLead: boolean;
}

export function AdminBranchProfileCard({
  initialProfile,
  isSuperAdmin,
}: {
  initialProfile: AdminBranchProfileDTO;
  isSuperAdmin: boolean;
}) {
  const [form, setForm] = useState<AdminBranchProfileDTO>(initialProfile);
  const [clearToken, setClearToken] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [copiedKey, setCopiedKey] = useState<"" | "short" | "query">("");
  const [tgTesting, setTgTesting] = useState(false);
  const [tgDetecting, setTgDetecting] = useState(false);
  const [detectedChats, setDetectedChats] = useState<
    Array<{ id: string; type: string; title: string; username: string }>
  >([]);
  const [tgMsg, setTgMsg] = useState("");
  const [tgErr, setTgErr] = useState("");

  const tagStyle = getAdminTagStyle(form.tagColor);

  const copyLink = (kind: "short" | "query") => {
    if (typeof window === "undefined" || !form.refSlug.trim()) return;
    const slug = form.refSlug.trim().toLowerCase();
    const url =
      kind === "short"
        ? `${window.location.origin}/r/${slug}`
        : `${window.location.origin}/?ref=${slug}`;
    navigator.clipboard.writeText(url).then(() => {
      setCopiedKey(kind);
      setTimeout(() => setCopiedKey(""), 2000);
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg("");
    setErr("");
    try {
      const res = await fetch("/api/admin/my-profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          refSlug: form.refSlug,
          tagName: form.tagName,
          tagColor: form.tagColor,
          isLinkActive: form.isLinkActive,
          zaloPhone: form.zaloPhone,
          zaloName: form.zaloName,
          zaloSampleMessage: form.zaloSampleMessage,
          zaloGroupUrl: form.zaloGroupUrl,
          whatsappPhone: form.whatsappPhone,
          whatsappName: form.whatsappName,
          whatsappSampleMessage: form.whatsappSampleMessage,
          whatsappGroupUrl: form.whatsappGroupUrl,
          supportHotline: form.supportHotline,
          bankName: form.bankName,
          bankAccountNumber: form.bankAccountNumber,
          bankAccountName: form.bankAccountName,
          telegramBotToken: form.telegramBotToken,
          clearTelegramToken: clearToken,
          telegramChatId: form.telegramChatId,
          telegramAlertOnOrder: form.telegramAlertOnOrder,
          telegramAlertOnCancel: form.telegramAlertOnCancel,
          telegramAlertOnLead: form.telegramAlertOnLead,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || "Không thể lưu hồ sơ nhánh");
        return;
      }
      if (data.profile) {
        setForm(data.profile);
        setClearToken(false);
      }
      setMsg(data.message || "Đã lưu hồ sơ riêng của bạn!");
    } catch {
      setErr("Lỗi kết nối máy chủ");
    } finally {
      setSaving(false);
    }
  };

  const handleDetectChats = async () => {
    setTgDetecting(true);
    setTgErr("");
    setTgMsg("");
    try {
      const res = await fetch("/api/admin/my-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "DETECT_CHATS",
          botToken: form.telegramBotToken || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTgErr(data.error || "Không lấy được Chat ID");
        return;
      }
      const chats = data.chats || [];
      setDetectedChats(chats);
      if (chats.length === 1) {
        setForm((p) => ({ ...p, telegramChatId: chats[0].id }));
        setTgMsg(`Đã tự điền Chat ID: ${chats[0].title} (${chats[0].id})`);
      } else if (chats.length === 0) {
        setTgErr(
          `Chưa thấy tin nhắn nào tới @${data.botUsername || "Bot"}. Hãy mở Bot trên Telegram bấm /start rồi thử lại!`
        );
      } else {
        setTgMsg(`Tìm thấy ${chats.length} cuộc trò chuyện, bấm chọn bên dưới.`);
      }
    } catch {
      setTgErr("Lỗi kết nối Telegram");
    } finally {
      setTgDetecting(false);
    }
  };

  const handleSendTest = async () => {
    setTgTesting(true);
    setTgErr("");
    setTgMsg("");
    try {
      const res = await fetch("/api/admin/my-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SEND_TEST",
          botToken: form.telegramBotToken || undefined,
          chatId: form.telegramChatId || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTgErr(data.error || "Gửi tin test thất bại");
        return;
      }
      setTgMsg(data.message || "Đã gửi tin test thành công!");
    } catch {
      setTgErr("Lỗi kết nối máy chủ");
    } finally {
      setTgTesting(false);
    }
  };

  return (
    <form
      onSubmit={handleSave}
      className="space-y-5 rounded-2xl border-2 border-teal-200 bg-white p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-teal-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
              <Sparkles className="h-3 w-3" /> Multi-Admin
            </span>
            <h2 className="text-lg font-bold text-slate-900">
              Hồ sơ &amp; Link điều hướng riêng của bạn
            </h2>
            {isSuperAdmin && (
              <span className="rounded-full bg-slate-900 px-2 py-0.5 text-[10px] font-bold text-white">
                Super Admin
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Khi khách lạ bấm link của bạn, toàn bộ website sẽ tự động hiển thị Zalo / Hotline / WhatsApp của bạn. Yêu cầu mở tài khoản &amp; mọi đơn hàng từ đại lý của bạn sẽ bắn Telegram riêng về đây và gắn tag cố định của bạn.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500">Xem trước Tag đơn:</span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${tagStyle.badgeClass}`}
          >
            <span className={`h-2 w-2 rounded-full ${tagStyle.dotClass}`} />
            {form.tagName || "Tag Admin"}
          </span>
        </div>
      </div>

      {/* 1. Referral Link & Fixed Order Tag */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-teal-100 bg-teal-50/40 p-4">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-xs font-bold text-teal-900">
              <Link2 className="h-4 w-4 text-teal-700" />
              Mã link điều hướng riêng (Ref Slug)
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isLinkActive}
                onChange={(e) =>
                  setForm((p) => ({ ...p, isLinkActive: e.target.checked }))
                }
                className="h-4 w-4 rounded accent-teal-600"
              />
              Đang bật link
            </label>
          </div>
          <input
            type="text"
            value={form.refSlug}
            onChange={(e) =>
              setForm((p) => ({
                ...p,
                refSlug: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ""),
              }))
            }
            placeholder="vd: admin-nam, team-hcm..."
            className="w-full rounded-xl border border-teal-200 bg-white px-3 py-2 font-mono text-sm font-semibold text-slate-900 focus:border-teal-600 focus:outline-none"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => copyLink("short")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-800"
            >
              {copiedKey === "short" ? (
                <>
                  <Check className="h-3.5 w-3.5" /> Đã copy /r/{form.refSlug}
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" /> Copy link ngắn (/r/{form.refSlug || "..."})
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => copyLink("query")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-white px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-50"
            >
              {copiedKey === "query" ? (
                <>
                  <Check className="h-3.5 w-3.5" /> Đã copy ?ref=
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" /> Copy dạng ?ref={form.refSlug || "..."}
                </>
              )}
            </button>
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
          <label className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
            <Tag className="h-4 w-4 text-teal-700" />
            Tên Tag cố định gắn trên đơn hàng
          </label>
          <input
            type="text"
            value={form.tagName}
            onChange={(e) => setForm((p) => ({ ...p, tagName: e.target.value }))}
            placeholder="VD: Team Nam, CN Hà Nội..."
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-teal-600 focus:outline-none"
          />
          <div className="flex flex-wrap items-center gap-1.5">
            {(Object.keys(ADMIN_TAG_COLORS) as AdminTagColor[]).map((color) => {
              const c = ADMIN_TAG_COLORS[color];
              const selected = form.tagColor === color;
              return (
                <button
                  key={color}
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, tagColor: color }))}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                    c.badgeClass
                  } ${selected ? "ring-2 ring-slate-900 ring-offset-1" : "opacity-75 hover:opacity-100"}`}
                >
                  <span className={`h-2 w-2 rounded-full ${c.dotClass}`} />
                  {c.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 2. Custom Contact Info */}
      <div className="space-y-3 rounded-xl border border-slate-200 p-4">
        <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
          <Phone className="h-4 w-4 text-teal-700" />
          Thông tin liên hệ hiển thị khi khách vào link của bạn (Để trống = dùng mặc định Kho Tổng)
        </h3>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Tên hiển thị Zalo
            </label>
            <input
              type="text"
              value={form.zaloName}
              onChange={(e) => setForm((p) => ({ ...p, zaloName: e.target.value }))}
              placeholder="VD: Admin Nam - LyePet"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Số Zalo riêng
            </label>
            <input
              type="text"
              value={form.zaloPhone}
              onChange={(e) => setForm((p) => ({ ...p, zaloPhone: e.target.value }))}
              placeholder="09xxxxxxxx"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Hotline hỗ trợ riêng
            </label>
            <input
              type="text"
              value={form.supportHotline}
              onChange={(e) =>
                setForm((p) => ({ ...p, supportHotline: e.target.value }))
              }
              placeholder="09xxxxxxxx"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Link nhóm Zalo sỉ riêng (https://...)
            </label>
            <input
              type="text"
              value={form.zaloGroupUrl}
              onChange={(e) =>
                setForm((p) => ({ ...p, zaloGroupUrl: e.target.value }))
              }
              placeholder="https://zalo.me/g/..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Số WhatsApp quốc tế (tùy chọn)
            </label>
            <input
              type="text"
              value={form.whatsappPhone}
              onChange={(e) =>
                setForm((p) => ({ ...p, whatsappPhone: e.target.value }))
              }
              placeholder="+84..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Tên hiển thị WhatsApp
            </label>
            <input
              type="text"
              value={form.whatsappName}
              onChange={(e) =>
                setForm((p) => ({ ...p, whatsappName: e.target.value }))
              }
              placeholder="LyePet - Team Nam"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-teal-600 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* 3. Optional Bank Account Override */}
      <div className="space-y-3 rounded-xl border border-slate-200 p-4">
        <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
          <Building2 className="h-4 w-4 text-teal-700" />
          Tài khoản ngân hàng riêng (Tùy chọn — Để trống để dùng chung STK Kho Tổng)
        </h3>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <input
            type="text"
            value={form.bankName}
            onChange={(e) => setForm((p) => ({ ...p, bankName: e.target.value }))}
            placeholder="Tên ngân hàng (VD: MB Bank)"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-teal-600 focus:outline-none"
          />
          <input
            type="text"
            value={form.bankAccountNumber}
            onChange={(e) =>
              setForm((p) => ({ ...p, bankAccountNumber: e.target.value }))
            }
            placeholder="Số tài khoản"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs focus:border-teal-600 focus:outline-none"
          />
          <input
            type="text"
            value={form.bankAccountName}
            onChange={(e) =>
              setForm((p) => ({ ...p, bankAccountName: e.target.value }))
            }
            placeholder="Tên chủ tài khoản"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-teal-600 focus:outline-none"
          />
        </div>
      </div>

      {/* 4. Private Telegram Alerts */}
      <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-sky-900">
            <Bell className="h-4 w-4 text-sky-700" />
            Telegram thông báo riêng của nhánh bạn
          </h3>
          {form.hasTelegramBotToken && !clearToken && (
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
              Đã lưu Token: {form.telegramBotTokenMasked}
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Bot Token riêng (để trống nếu giữ nguyên token cũ)
            </label>
            <input
              type="password"
              value={form.telegramBotToken}
              onChange={(e) => {
                setClearToken(false);
                setForm((p) => ({ ...p, telegramBotToken: e.target.value }));
              }}
              placeholder={
                form.hasTelegramBotToken
                  ? "Nhập token mới để thay thế..."
                  : "123456789:AAH..."
              }
              className="w-full rounded-xl border border-sky-200 bg-white px-3 py-2 font-mono text-xs focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Chat ID / Group ID nhận thông báo
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={form.telegramChatId}
                onChange={(e) =>
                  setForm((p) => ({ ...p, telegramChatId: e.target.value }))
                }
                placeholder="VD: 123456789 hoặc -100..."
                className="flex-1 rounded-xl border border-sky-200 bg-white px-3 py-2 font-mono text-xs focus:border-sky-600 focus:outline-none"
              />
              <button
                type="button"
                disabled={tgDetecting}
                onClick={handleDetectChats}
                className="shrink-0 rounded-xl border border-sky-300 bg-white px-3 py-2 text-xs font-bold text-sky-800 hover:bg-sky-100 disabled:opacity-50"
              >
                {tgDetecting ? "..." : "Tự lấy Chat ID"}
              </button>
            </div>
          </div>
        </div>

        {detectedChats.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {detectedChats.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => setForm((p) => ({ ...p, telegramChatId: ch.id }))}
                className="rounded-lg border border-sky-300 bg-white px-2.5 py-1 text-xs font-semibold text-sky-900 hover:bg-sky-100"
              >
                {ch.title} ({ch.id})
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-700">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={form.telegramAlertOnLead}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    telegramAlertOnLead: e.target.checked,
                  }))
                }
                className="h-4 w-4 rounded accent-sky-600"
              />
              Báo khách đăng ký mới
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={form.telegramAlertOnOrder}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    telegramAlertOnOrder: e.target.checked,
                  }))
                }
                className="h-4 w-4 rounded accent-sky-600"
              />
              Báo đơn mới &amp; gộp đơn
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={form.telegramAlertOnCancel}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    telegramAlertOnCancel: e.target.checked,
                  }))
                }
                className="h-4 w-4 rounded accent-sky-600"
              />
              Báo hủy đơn
            </label>
          </div>

          <div className="flex items-center gap-2">
            {form.hasTelegramBotToken && (
              <button
                type="button"
                onClick={() => {
                  setClearToken(true);
                  setForm((p) => ({ ...p, telegramBotToken: "", telegramChatId: "" }));
                }}
                className="rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
              >
                Xóa Bot riêng
              </button>
            )}
            <button
              type="button"
              disabled={tgTesting}
              onClick={handleSendTest}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-800 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {tgTesting ? "Đang gửi..." : "Gửi tin test"}
            </button>
          </div>
        </div>

        {tgErr && (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            {tgErr}
          </p>
        )}
        {tgMsg && (
          <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
            {tgMsg}
          </p>
        )}
      </div>

      {err && (
        <div className="rounded-xl bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
          {err}
        </div>
      )}
      {msg && (
        <div className="rounded-xl bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
          {msg}
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-teal-800 disabled:opacity-50"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          {saving ? "Đang lưu hồ sơ..." : "Lưu hồ sơ & link riêng của tôi"}
        </button>
      </div>
    </form>
  );
}
