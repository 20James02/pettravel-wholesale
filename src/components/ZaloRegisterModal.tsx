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
} from "lucide-react";
import { formatPhoneDisplay } from "@/lib/zalo-config";
import { useSettings } from "@/components/SettingsProvider";

interface ZaloRegisterModalProps {
  open: boolean;
  onClose: () => void;
}

export function ZaloRegisterModal({ open, onClose }: ZaloRegisterModalProps) {
  const settings = useSettings();
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState(false);

  if (!open) return null;

  const cleanZaloPhone = settings.zaloPhone.replace(/\D/g, "") || "0901888999";
  const zaloUrl = `https://zalo.me/${cleanZaloPhone}`;
  const sampleMessage = settings.zaloSampleMessage;

  const handleCopyPhone = () => {
    navigator.clipboard?.writeText(settings.zaloPhone);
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
                Đăng ký tài khoản Đại lý Sỉ
              </h2>
              <p className="text-xs text-teal-100">
                Liên hệ Admin qua Zalo để xác thực & cấp tài khoản
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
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
              Quy trình kích hoạt tài khoản B2B (chỉ 3 phút):
            </p>
            <div className="flex items-start gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-700 text-[10px] font-bold text-white">
                1
              </span>
              <p>
                Bấm nút <strong>Mở Zalo Admin</strong> bên dưới và gửi thông tin
                cửa hàng / Hộ kinh doanh của bạn.
              </p>
            </div>
            <div className="flex items-start gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-700 text-[10px] font-bold text-white">
                2
              </span>
              <p>
                Admin xác thực và cấp <strong>Số điện thoại + Mật khẩu tạm</strong>{" "}
                gửi trực tiếp qua Zalo.
              </p>
            </div>
            <div className="flex items-start gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-700 text-[10px] font-bold text-white">
                3
              </span>
              <p className="flex items-center gap-1">
                <span>
                  Quay lại web đăng nhập, <strong>đổi mật khẩu cá nhân</strong>{" "}
                  lần đầu và xem toàn bộ bảng giá sỉ.
                </span>
              </p>
            </div>
          </div>

          {/* Admin Zalo Contact Box */}
          <div className="flex items-center justify-between rounded-xl border border-sky-200 bg-sky-50/70 px-4 py-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-sky-600 text-white">
                <MessageCircle className="h-5 w-5" />
              </div>
              <div>
                <div className="text-xs font-semibold text-sky-900">
                  {settings.zaloName}
                </div>
                <div className="font-mono text-sm font-bold text-sky-700">
                  {formatPhoneDisplay(settings.zaloPhone)}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCopyPhone}
              className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100"
            >
              {copiedPhone ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  Đã copy
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy SĐT
                </>
              )}
            </button>
          </div>

          {/* Copyable Message Template */}
          <div className="rounded-xl border border-slate-200 p-3">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Mẫu tin nhắn gửi nhanh
              </span>
              <button
                type="button"
                onClick={handleCopyMsg}
                className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800"
              >
                {copiedMsg ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Đã copy mẫu
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy mẫu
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
              href={zaloUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-sky-700"
            >
              <MessageCircle className="h-4 w-4" />
              Mở Zalo Admin để tạo tài khoản
              <ExternalLink className="h-4 w-4" />
            </a>
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Tôi đã có tài khoản — Quay lại đăng nhập
            </button>
          </div>

          <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-teal-600" />
            <span>Bảo mật bảng giá sỉ độc quyền cho đại lý LyePet WholeSale</span>
            <KeyRound className="h-3 w-3 text-slate-300" />
          </div>
        </div>
      </div>
    </div>
  );
}
