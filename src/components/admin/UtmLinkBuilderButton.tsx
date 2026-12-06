"use client";

import { useState } from "react";
import { Link2, Copy, Check, X, Share2 } from "lucide-react";

const TARGET_PAGES = [
  { path: "/", label: "Trang chủ — Bảng giá sỉ 315+ mẫu" },
  { path: "/chinh-sach-si", label: "Trang Chính sách sỉ & Form đăng ký 30s" },
  { path: "/danh-muc/ao", label: "Danh mục Sỉ Quần Áo thú cưng (118 mẫu)" },
  { path: "/danh-muc/balo-van-chuyen", label: "Danh mục Sỉ Balo vận chuyển" },
  { path: "/kien-thuc", label: "Cẩm nang Mở Pet Shop & Nhập sỉ" },
];

const SOURCES = [
  { key: "facebook-group", label: "Hội nhóm Facebook Sỉ Pet" },
  { key: "zalo-nhom-si", label: "Nhóm Zalo Sỉ" },
  { key: "facebook-ads", label: "Quảng cáo Facebook Ads" },
  { key: "tiktok", label: "TikTok / Bio Link" },
  { key: "zalo-oa", label: "Zalo OA / Tin nhắn CSKH" },
];

export function UtmLinkBuilderButton() {
  const [open, setOpen] = useState(false);
  const [targetPath, setTargetPath] = useState("/chinh-sach-si");
  const [customPath, setCustomPath] = useState("");
  const [utmSource, setUtmSource] = useState("facebook-group");
  const [utmCampaign, setUtmCampaign] = useState("nguon-si-petshop");
  const [copiedMode, setCopiedMode] = useState<"" | "link" | "post">("");

  const cleanPath = (customPath.trim() || targetPath).startsWith("/")
    ? customPath.trim() || targetPath
    : `/${customPath.trim()}`;

  const params = new URLSearchParams();
  if (utmSource.trim()) params.set("utm_source", utmSource.trim().toLowerCase());
  if (utmCampaign.trim())
    params.set(
      "utm_campaign",
      utmCampaign
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "-")
    );

  const builtUrl = `https://wholesale.lyepet.com${cleanPath}${
    params.toString() ? `?${params.toString()}` : ""
  }`;

  const samplePost = [
    `🐾 NGUỒN SỈ PHỤ KIỆN & QUẦN ÁO THÚ CƯNG TẬN KHO — LYEPET WHOLESALE`,
    `✅ 315+ mẫu sẵn kho (118 mẫu áo đủ dây XS–2XL, balo vận chuyển, dây dắt, phụ kiện thiết yếu cho Pet Shop & Spa)`,
    `✅ Đơn sỉ từ 2 triệu — trộn màu, trộn size tự do không ép ôm lô`,
    `✅ Đóng kiện gửi chành xe toàn quốc · Xuất Hóa đơn điện tử đầy đủ`,
    `👉 Xem mẫu sẵn kho & đăng ký lấy bảng giá sỉ trong 30 giây:`,
    builtUrl,
  ].join("\n");

  const copyText = (text: string, mode: "link" | "post") => {
    navigator.clipboard?.writeText(text);
    setCopiedMode(mode);
    setTimeout(() => setCopiedMode(""), 1800);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 shadow-2xs hover:border-teal-600 hover:text-teal-700"
      >
        <Link2 className="h-3.5 w-3.5 text-teal-700" />
        Tạo Link UTM
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 text-xs shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Share2 className="h-4 w-4 text-teal-700" />
                Trình tạo Link Chiến dịch (UTM Tracking)
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Trang đích cần kéo Traffic
                </label>
                <select
                  value={targetPath}
                  onChange={(e) => {
                    setTargetPath(e.target.value);
                    setCustomPath("");
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-semibold"
                >
                  {TARGET_PAGES.map((p) => (
                    <option key={p.path} value={p.path}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Hoặc dán đường dẫn sản phẩm cụ thể{" "}
                  <span className="font-normal text-slate-400">(tùy chọn)</span>
                </label>
                <input
                  type="text"
                  placeholder="/san-pham/s03-balo-van-chuyen-..."
                  value={customPath}
                  onChange={(e) => setCustomPath(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Kênh chia sẻ (utm_source)
                  </label>
                  <select
                    value={utmSource}
                    onChange={(e) => setUtmSource(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-semibold"
                  >
                    {SOURCES.map((s) => (
                      <option key={s.key} value={s.key}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Tên chiến dịch (utm_campaign)
                  </label>
                  <input
                    type="text"
                    placeholder="VD: si-ao-tet, tuyen-dai-ly"
                    value={utmCampaign}
                    onChange={(e) => setUtmCampaign(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-3">
                <div className="mb-1 font-bold text-teal-900">
                  Link đo lường tự động về Analytics Pro:
                </div>
                <div className="break-all rounded-lg bg-white p-2 font-mono text-[11px] text-teal-800">
                  {builtUrl}
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => copyText(builtUrl, "link")}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-teal-800"
                >
                  {copiedMode === "link" ? (
                    <>
                      <Check className="h-3.5 w-3.5" /> Đã copy Link UTM!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copy Link UTM
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => copyText(samplePost, "post")}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-teal-700 bg-white px-4 py-2.5 text-xs font-bold text-teal-800 hover:bg-teal-50"
                >
                  {copiedMode === "post" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" /> Đã copy bài mẫu!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copy bài đăng kèm Link
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
