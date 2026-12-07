"use client";

import { useState } from "react";
import { CheckCircle2, MessageCircle, Send, Sparkles, Users } from "lucide-react";
import { useContactChannel } from "@/components/ContactChannelProvider";
import { useI18n } from "@/components/I18nProvider";
import { getExtendedStrings } from "@/lib/i18n/extended-strings";
import { getAttributionParams } from "@/lib/analytics-client";
import { firePixelEvent } from "@/components/MarketingPixels";

const SHOP_TYPES = [
  { key: "PET_SHOP", label: "Pet Shop bán lẻ", enLabel: "Retail Pet Shop" },
  { key: "GROOMING_SPA", label: "Spa & Grooming thú cưng", enLabel: "Pet Grooming & Spa" },
  { key: "ONLINE_SHOP", label: "Shop Online / Shopee / TikTok", enLabel: "Online Store (Shopee / TikTok / FB)" },
  { key: "VET_CLINIC", label: "Phòng khám Thú y", enLabel: "Veterinary Clinic" },
  { key: "NEW_SHOP", label: "Chuẩn bị mở Pet Shop", enLabel: "Opening a New Pet Shop" },
] as const;

const INTEREST_OPTIONS = [
  { vi: "Quần áo thú cưng (đủ dây XS–2XL)", en: "Pet Apparel (XS–2XL Full Runs)" },
  { vi: "Balo & Túi vận chuyển", en: "Pet Carrier Backpacks & Bags" },
  { vi: "Dây dắt & Vòng cổ", en: "Leashes, Collars & Harnesses" },
  { vi: "Ổ nệm & Nhà thú cưng", en: "Pet Beds, Cushions & Houses" },
  { vi: "Bát ăn & Phụ kiện chăm sóc", en: "Bowls & Grooming Accessories" },
];

export function WholesaleLeadForm() {
  const contact = useContactChannel();
  const { locale } = useI18n();
  const extSec = getExtendedStrings(locale).security;
  const [shopName, setShopName] = useState("");
  const [contactName, setContactName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [shopType, setShopType] = useState<
    "PET_SHOP" | "GROOMING_SPA" | "ONLINE_SHOP" | "VET_CLINIC" | "NEW_SHOP"
  >("PET_SHOP");
  const [interestedCats, setInterestedCats] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [website, setWebsite] = useState(""); // honeypot
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const toggleCat = (cat: string) =>
    setInterestedCats((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const attr = getAttributionParams();
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shopName,
          contactName,
          phone,
          address,
          shopType,
          interestedCats,
          note,
          website,
          contactChannel: contact.channel,
          countryCode: contact.geoCountry,
          utmSource: attr.utmSource || attr.referrer || "",
          utmCampaign: attr.utmCampaign || "",
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(
          locale === "vi"
            ? json.error || "Không thể gửi yêu cầu"
            : "Unable to submit registration. Please verify your phone number and store name."
        );
        return;
      }
      firePixelEvent("Lead", {
        content_name: shopType,
      });
      setSuccessMsg(
        locale === "vi"
          ? json.message || "Đã gửi đăng ký thành công!"
          : "Your wholesale registration has been received! Message our Admin on WhatsApp below for immediate activation."
      );
      setShopName("");
      setContactName("");
      setPhone("");
      setAddress("");
      setInterestedCats([]);
      setNote("");
    } catch {
      setError(
        contact.isWhatsApp
          ? "Connection error. Please message our Admin directly on WhatsApp."
          : "Lỗi kết nối máy chủ. Bạn vui lòng nhắn trực tiếp Zalo Admin nhé."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const directChatHref = contact.buildChatUrl(contact.sampleMessage);

  if (successMsg) {
    return (
      <div className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
        <h3 className="text-base font-bold text-emerald-950">
          {contact.isWhatsApp
            ? "Wholesale registration submitted!"
            : "Đăng ký mở tài khoản sỉ thành công!"}
        </h3>
        <p className="text-xs leading-relaxed text-emerald-900">{successMsg}</p>
        <div className="flex flex-wrap justify-center gap-2 pt-1">
          <a
            href={directChatHref}
            target="_blank"
            rel="noreferrer"
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold text-white ${
              contact.isWhatsApp
                ? "bg-emerald-600 hover:bg-emerald-700"
                : "bg-blue-600 hover:bg-blue-700"
            }`}
          >
            <MessageCircle className="h-4 w-4" />{" "}
            {contact.isWhatsApp
              ? "Chat WhatsApp for fast approval"
              : "Nhắn Zalo ngay để duyệt siêu tốc"}
          </a>
          {contact.groupUrl && (
            <a
              href={contact.groupUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-teal-300 bg-white px-4 py-2.5 text-xs font-bold text-teal-800 hover:bg-teal-50"
            >
              <Users className="h-4 w-4" />
              {contact.isWhatsApp ? "WhatsApp Group" : "Nhóm sỉ Zalo"}
            </a>
          )}
          <button
            type="button"
            onClick={() => setSuccessMsg("")}
            className="rounded-xl border border-emerald-300 bg-white px-4 py-2.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
          >
            {extSec.registerAnotherBtn}
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-3.5 rounded-2xl border border-teal-200 bg-white p-5 text-xs shadow-sm"
    >
      <div className="flex items-center gap-2">
        <Sparkles className="h-4.5 w-4.5 text-teal-700" />
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            {contact.isWhatsApp
              ? "Register for Factory Wholesale Pricing & Buyer Account (30s)"
              : "Đăng ký nhận Bảng Giá Sỉ & Mở Tài Khoản Đại Lý (30 giây)"}
          </h2>
          <p className="text-[11px] text-slate-500">
            {contact.isWhatsApp
              ? "100% Free · Account approval & wholesale catalog sent via WhatsApp within minutes"
              : "Hoàn toàn miễn phí · Duyệt tài khoản và gửi bảng giá sỉ qua Zalo trong 2 phút"}
          </p>
        </div>
      </div>

      {/* Honeypot hidden field */}
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        className="hidden"
        aria-hidden="true"
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block font-bold text-slate-700">
            {contact.isWhatsApp
              ? "Pet Shop / Spa / Company Name"
              : "Tên Pet Shop / Spa / Cửa hàng"}{" "}
            <span className="text-rose-600">*</span>
          </label>
          <input
            type="text"
            required
            placeholder={
              contact.isWhatsApp
                ? "e.g. Happy Paws Pet Shop Singapore"
                : "VD: PetHouse Quận 3, Mèo Cưng Spa..."
            }
            value={shopName}
            onChange={(e) => setShopName(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2.5 focus:border-teal-600 focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block font-bold text-slate-700">
            {contact.isWhatsApp
              ? "WhatsApp Number (with country code)"
              : "Số điện thoại / Zalo"}{" "}
            <span className="text-rose-600">*</span>
          </label>
          <input
            type="tel"
            required
            placeholder={contact.isWhatsApp ? "e.g. +65 9123 4567" : "VD: 0909123456"}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-mono font-bold focus:border-teal-600 focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block font-bold text-slate-700">
            {contact.isWhatsApp ? "Contact Person" : "Tên người liên hệ"}
          </label>
          <input
            type="text"
            placeholder={contact.isWhatsApp ? "e.g. Alex Tan" : "VD: Anh Minh / Chị Lan"}
            value={contactName}
            onChange={(e) => setContactName(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2.5 focus:border-teal-600 focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block font-bold text-slate-700">
            {contact.isWhatsApp ? "Business Type" : "Mô hình kinh doanh"}
          </label>
          <select
            value={shopType}
            onChange={(e) => setShopType(e.target.value as typeof shopType)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-semibold text-slate-800 focus:border-teal-600 focus:outline-none"
          >
            {SHOP_TYPES.map((st) => (
              <option key={st.key} value={st.key}>
                {contact.isWhatsApp ? st.enLabel : st.label}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-2">
          <label className="mb-1 block font-bold text-slate-700">
            {contact.isWhatsApp
              ? "Country / City / Store Address"
              : "Khu vực / Địa chỉ cửa hàng"}
          </label>
          <input
            type="text"
            placeholder={
              contact.isWhatsApp
                ? "e.g. Singapore, Bangkok, Kuala Lumpur..."
                : "VD: TP.HCM, Hà Nội, Đà Nẵng, Cần Thơ..."
            }
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2.5 focus:border-teal-600 focus:outline-none"
          />
        </div>
      </div>

      <div>
        <label className="mb-1.5 block font-bold text-slate-700">
          {contact.isWhatsApp
            ? "Wholesale Product Categories of Interest (multi-select):"
            : "Nhóm hàng đang cần nhập sỉ (chọn nhiều):"}
        </label>
        <div className="flex flex-wrap gap-1.5">
          {INTEREST_OPTIONS.map((opt) => {
            const val = contact.isWhatsApp ? opt.en : opt.vi;
            const active = interestedCats.includes(val);
            return (
              <button
                key={opt.vi}
                type="button"
                onClick={() => toggleCat(val)}
                className={`rounded-full border px-3 py-1 text-[11px] font-bold transition-colors ${
                  active
                    ? "border-teal-700 bg-teal-700 text-white"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-500"
                }`}
              >
                {active ? "✓ " : "+ "}
                {val}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <label className="mb-1 block font-bold text-slate-700">
          {contact.isWhatsApp
            ? "Additional Notes / Preferred Forwarder (optional)"
            : "Nhu cầu thêm / Chành xe quen (tùy chọn)"}
        </label>
        <textarea
          rows={2}
          placeholder={
            contact.isWhatsApp
              ? "e.g. Looking for 300+ pcs pet apparel, sea/air freight forwarder..."
              : "VD: Cần tư vấn combo khai trương, gửi chành xe Phương Trang..."
          }
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-teal-600 focus:outline-none"
        />
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 font-semibold text-rose-700">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-4 py-3 text-xs font-bold text-white shadow-xs hover:bg-teal-800 disabled:opacity-60"
        >
          <Send className="h-4 w-4" />
          {submitting
            ? contact.isWhatsApp
              ? "Submitting..."
              : "Đang gửi đăng ký..."
            : contact.isWhatsApp
              ? "Submit Wholesale Registration"
              : "Gửi đăng ký nhận bảng giá sỉ"}
        </button>
        <a
          href={directChatHref}
          target="_blank"
          rel="noreferrer"
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-4 py-3 text-xs font-bold ${
            contact.isWhatsApp
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
              : "border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100"
          }`}
        >
          <MessageCircle className="h-4 w-4" />{" "}
          {contact.isWhatsApp ? "Chat WhatsApp" : "Chat Zalo ngay"}
        </a>
      </div>
    </form>
  );
}
