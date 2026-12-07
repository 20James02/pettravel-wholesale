"use client";

import { useState } from "react";
import {
  X,
  MessageCircle,
  ExternalLink,
  Copy,
  Check,
  ShieldCheck,
  UserPlus,
  KeyRound,
  Users,
} from "lucide-react";
import { formatPhoneDisplay } from "@/lib/zalo-config";
import { useContactChannel } from "@/components/ContactChannelProvider";
import { useI18n } from "@/components/I18nProvider";
import { getExtendedStrings } from "@/lib/i18n/extended-strings";

interface ZaloRegisterModalProps {
  open: boolean;
  onClose: () => void;
}

export function ZaloRegisterModal({ open, onClose }: ZaloRegisterModalProps) {
  const contact = useContactChannel();
  const { ui, dict, locale } = useI18n();
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState(false);

  if (!open) return null;

  const chatUrl = contact.buildChatUrl(contact.sampleMessage);
  const sampleMessage = contact.sampleMessage;

  const handleCopyPhone = () => {
    navigator.clipboard?.writeText(contact.adminPhone);
    setCopiedPhone(true);
    setTimeout(() => setCopiedPhone(false), 1800);
  };

  const handleCopyMsg = () => {
    navigator.clipboard?.writeText(sampleMessage);
    setCopiedMsg(true);
    setTimeout(() => setCopiedMsg(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="zalo-register-title"
    >
      <div className="relative w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between bg-gradient-to-r from-teal-700 to-teal-600 px-5 py-4 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15">
              <UserPlus className="h-5 w-5" />
            </div>
            <div>
              <h2 id="zalo-register-title" className="text-base font-bold">
                {ui.quickLeadTitle}
              </h2>
              <p className="text-xs text-teal-100">
                {contact.isWhatsApp
                  ? `WhatsApp: ${contact.adminPhone}`
                  : "Liên hệ Admin qua Zalo để xác thực & cấp tài khoản"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={dict.catalog.cancel}
            className="rounded-lg p-1 text-white/80 hover:bg-white/15 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-4 p-5">
          {/* 3-step guide */}
          <div className="space-y-2.5 rounded-xl border border-slate-100 bg-slate-50 p-3.5 text-xs text-slate-700">
            <p className="font-bold text-slate-900">
              {locale === "vi"
                ? "Quy trình kích hoạt tài khoản B2B (chỉ 3 phút):"
                : "B2B Wholesale Account Activation (3 minutes):"}
            </p>
            <div className="flex items-start gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-700 text-[10px] font-bold text-white">
                1
              </span>
              <p>
                {contact.isWhatsApp
                  ? "Tap Open WhatsApp Admin below and send your Pet Shop / business details."
                  : "Bấm nút Mở Zalo Admin bên dưới và gửi thông tin cửa hàng / Hộ kinh doanh của bạn."}
              </p>
            </div>
            <div className="flex items-start gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-700 text-[10px] font-bold text-white">
                2
              </span>
              <p>
                {contact.isWhatsApp
                  ? "Admin verifies and sends your Phone + Temporary Password directly via WhatsApp."
                  : "Admin xác thực và cấp Số điện thoại + Mật khẩu tạm gửi trực tiếp qua Zalo."}
              </p>
            </div>
            <div className="flex items-start gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-700 text-[10px] font-bold text-white">
                3
              </span>
              <p className="flex items-center gap-1">
                {locale === "vi" ? (
                  <span>
                    Quay lại web đăng nhập, <strong>đổi mật khẩu cá nhân</strong>{" "}
                    lần đầu và xem toàn bộ bảng giá sỉ.
                  </span>
                ) : (
                  <span>
                    Return to sign in, set your personal password, and unlock full factory wholesale pricing.
                  </span>
                )}
              </p>
            </div>
          </div>

          {/* Admin Contact Box */}
          <div
            className={`flex items-center justify-between rounded-xl border px-4 py-3 ${
              contact.isWhatsApp
                ? "border-emerald-200 bg-emerald-50/70"
                : "border-sky-200 bg-sky-50/70"
            }`}
          >
            <div className="flex items-center gap-3">
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-full text-white ${
                  contact.isWhatsApp ? "bg-emerald-600" : "bg-sky-600"
                }`}
              >
                <MessageCircle className="h-5 w-5" />
              </div>
              <div>
                <div
                  className={`text-xs font-semibold ${
                    contact.isWhatsApp ? "text-emerald-900" : "text-sky-900"
                  }`}
                >
                  {contact.adminName} ({contact.label})
                </div>
                <div
                  className={`font-mono text-sm font-bold ${
                    contact.isWhatsApp ? "text-emerald-700" : "text-sky-700"
                  }`}
                >
                  {contact.isWhatsApp
                    ? contact.adminPhone
                    : formatPhoneDisplay(contact.adminPhone)}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCopyPhone}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {copiedPhone ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  {contact.isWhatsApp ? "Copied" : "Đã copy"}
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  {contact.isWhatsApp ? "Copy" : "Copy SĐT"}
                </>
              )}
            </button>
          </div>

          {/* Copyable Message Template */}
          <div className="rounded-xl border border-slate-200 p-3">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {locale === "vi" ? "Mẫu tin nhắn gửi nhanh" : "Quick Message Template"}
              </span>
              <button
                type="button"
                onClick={handleCopyMsg}
                className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800"
              >
                {copiedMsg ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    {dict.account.copied}
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    {dict.account.copyCode}
                  </>
                )}
              </button>
            </div>
            <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-600">
              {sampleMessage}
            </pre>
          </div>

          {/* Primary CTA */}
          <div className="flex flex-col gap-2 pt-1">
            <a
              href={chatUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold text-white shadow-sm ${
                contact.isWhatsApp
                  ? "bg-emerald-600 hover:bg-emerald-700"
                  : "bg-sky-600 hover:bg-sky-700"
              }`}
            >
              <MessageCircle className="h-4 w-4" />
              {ui.directSupportBtn}
              <ExternalLink className="h-4 w-4" />
            </a>
            {contact.groupUrl && (
              <a
                href={contact.groupUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs font-bold text-teal-800 hover:bg-teal-100"
              >
                <Users className="h-4 w-4" />
                {ui.joinWholesaleGroupBtn}
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              {getExtendedStrings(locale).security.backToLoginBtn}
            </button>
          </div>

          <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-teal-600" />
            <span>LyePet WholeSale B2B</span>
            <KeyRound className="h-3 w-3 text-slate-300" />
          </div>
        </div>
      </div>
    </div>
  );
}
