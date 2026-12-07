"use client";

import { useState } from "react";
import {
  X,
  Sparkles,
  CheckCircle2,
  MessageCircle,
  Loader2,
  AlertCircle,
  Users,
} from "lucide-react";
import { useContactChannel } from "@/components/ContactChannelProvider";
import { useI18n } from "@/components/I18nProvider";
import { firePixelEvent } from "@/components/MarketingPixels";

interface QuickLeadModalProps {
  open: boolean;
  onClose: () => void;
}

export function QuickLeadModal({ open, onClose }: QuickLeadModalProps) {
  const contact = useContactChannel();
  const { ui, dict, locale } = useI18n();
  const [shopName, setShopName] = useState("");
  const [phone, setPhone] = useState("");
  const [shopType, setShopType] = useState("PET_SHOP");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  if (!open) return null;

  const handleClose = () => {
    setSubmitted(false);
    setError("");
    onClose();
  };

  const directChatHref = contact.buildChatUrl(
    contact.isWhatsApp
      ? `Hello LyePet WholeSale, I just submitted a wholesale request for ${shopName || "my shop"} (${phone}).`
      : undefined
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const sp =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search)
          : new URLSearchParams();

      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shopName: shopName.trim(),
          phone: phone.trim(),
          shopType,
          contactChannel: contact.channel,
          countryCode: contact.geoCountry,
          utmSource: sp.get("utm_source") || "catalog_quick_modal",
          utmCampaign: sp.get("utm_campaign") || "",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(
          data.error ||
            (locale === "vi"
              ? "Không thể gửi yêu cầu. Vui lòng thử lại."
              : "Could not submit request. Please try again.")
        );
        return;
      }
      firePixelEvent("Lead", {
        content_name: "Quick Wholesale Account Request",
        content_category: shopType,
      });
      setSubmitted(true);
    } catch {
      setError(
        contact.isWhatsApp
          ? "Connection error. Please chat with us directly on WhatsApp."
          : "Lỗi kết nối máy chủ. Vui lòng nhắn trực tiếp Zalo."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-lead-title"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-gradient-to-r from-teal-800 to-teal-700 px-5 py-4 text-white">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-300" />
            <h2 id="quick-lead-title" className="text-sm font-bold">
              {ui.quickLeadTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label={dict.catalog.cancel}
            className="rounded-lg p-1 text-white/80 hover:bg-white/15 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {submitted ? (
          <div className="space-y-4 p-5 text-center text-xs">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <div className="text-sm font-bold text-slate-900">
                {ui.quickLeadReceivedTitle}
              </div>
              <p className="leading-relaxed text-slate-600">
                {locale === "vi" ? (
                  <>
                    Quản lý kho <b>{contact.adminName}</b> đã nhận thông báo và sẽ cấp tài khoản xem bảng giá sỉ cho <b>{shopName}</b> trong vài phút.
                  </>
                ) : (
                  <>
                    <b>{contact.adminName}</b> ({contact.label}: {contact.adminPhone}) will activate wholesale pricing access for <b>{shopName}</b> shortly.
                  </>
                )}
              </p>
            </div>
            <div className="flex flex-col gap-2 pt-1">
              <a
                href={directChatHref}
                target="_blank"
                rel="noreferrer"
                className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold text-white ${
                  contact.isWhatsApp
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : "bg-blue-600 hover:bg-blue-700"
                }`}
              >
                <MessageCircle className="h-4 w-4" />
                {ui.directSupportBtn} ({contact.adminPhone})
              </a>
              {contact.groupUrl && (
                <a
                  href={contact.groupUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-4 text-xs font-bold text-teal-800 hover:bg-teal-100"
                >
                  <Users className="h-4 w-4" />
                  {ui.joinWholesaleGroupBtn}
                </a>
              )}
              <button
                type="button"
                onClick={handleClose}
                className="h-9 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                {dict.cart.continueShopping}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5 p-5 text-xs">
            <p className="leading-relaxed text-slate-600">
              {ui.guestPriceDesc}
            </p>

            <div>
              <label
                htmlFor="ql-shop-name"
                className="mb-1 block font-bold text-slate-700"
              >
                {ui.quickLeadShopLabel} *
              </label>
              <input
                id="ql-shop-name"
                type="text"
                required
                minLength={2}
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                placeholder={ui.quickLeadShopPlaceholder}
                className="h-10 w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="ql-phone"
                className="mb-1 block font-bold text-slate-700"
              >
                {ui.quickLeadPhoneLabel} *
              </label>
              <input
                id="ql-phone"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={
                  contact.isWhatsApp ? "+65 9123 4567" : "0909 123 456"
                }
                className="h-10 w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="ql-shop-type"
                className="mb-1 block font-bold text-slate-700"
              >
                {ui.quickLeadTypeLabel}
              </label>
              <select
                id="ql-shop-type"
                value={shopType}
                onChange={(e) => setShopType(e.target.value)}
                className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
              >
                <option value="PET_SHOP">
                  {locale === "vi" ? "Pet Shop bán lẻ" : "Retail Pet Shop"}
                </option>
                <option value="GROOMING_SPA">
                  {locale === "vi" ? "Spa Grooming thú cưng" : "Pet Grooming & Spa"}
                </option>
                <option value="ONLINE_SHOP">
                  {locale === "vi"
                    ? "Shop Online (Shopee / TikTok / FB)"
                    : "Online Store (Shopee / TikTok / FB)"}
                </option>
                <option value="VET_CLINIC">
                  {locale === "vi" ? "Phòng khám Thú y" : "Veterinary Clinic"}
                </option>
                <option value="NEW_SHOP">
                  {locale === "vi" ? "Chuẩn bị mở Pet Shop mới" : "Opening a New Pet Shop"}
                </option>
              </select>
            </div>

            {error && (
              <div className="flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-700">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-4 text-xs font-bold text-white shadow-xs hover:bg-teal-800 disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {submitting ? ui.leadSubmittingBtn : ui.leadSubmitBtn}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
