"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Copy, Link2, Settings, ShieldCheck } from "lucide-react";
import { getAdminTagStyle } from "@/lib/admin-scope";

export function AdminInviteBanner({
  refSlug,
  tagName,
  tagColor,
  isLinkActive,
  isSuperAdmin,
}: {
  refSlug: string;
  tagName: string;
  tagColor: string;
  isLinkActive: boolean;
  isSuperAdmin: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const tagStyle = getAdminTagStyle(tagColor);

  const handleCopy = () => {
    if (typeof window === "undefined" || !refSlug) return;
    const url = `${window.location.origin}/r/${refSlug}`;
    navigator.clipboard.writeText(url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div className="rounded-2xl border border-teal-200 bg-gradient-to-r from-teal-50/90 via-white to-sky-50/70 p-4 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold ${tagStyle.badgeClass}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${tagStyle.dotClass}`} />
              Nhánh: {tagName}
            </span>
            {isSuperAdmin && (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white">
                <ShieldCheck className="h-3 w-3" /> Super Admin
              </span>
            )}
            <span className="text-xs font-medium text-slate-600">
              Danh sách Khách đăng ký &amp; Đại lý được cách ly riêng cho nhánh của bạn
            </span>
          </div>
          {refSlug && (
            <p className="text-xs text-slate-500">
              Gửi link riêng cho khách để tự động hiển thị thông tin liên hệ &amp; gắn khách vào nhánh của bạn:{" "}
              <code className="rounded bg-white px-1.5 py-0.5 font-mono text-teal-700 border border-teal-100">
                /r/{refSlug}
              </code>
              {!isLinkActive && (
                <span className="ml-2 text-rose-600 font-semibold">(Link đang tắt)</span>
              )}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {refSlug && (
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-teal-700 transition"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5" /> Đã copy link mời
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" /> Copy link mời khách
                </>
              )}
            </button>
          )}
          <Link
            href="/admin/settings"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            <Settings className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Tùy chỉnh nhánh</span>
            <Link2 className="h-3.5 w-3.5 sm:hidden" />
          </Link>
        </div>
      </div>
    </div>
  );
}
