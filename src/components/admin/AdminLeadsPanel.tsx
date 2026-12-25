"use client";

import { useEffect, useState } from "react";
import {
  UserPlus,
  MessageCircle,
  CheckCircle2,
  Copy,
  Check,
  RefreshCw,
  Sparkles,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { formatDateTimeVN } from "@/lib/text";
import {
  buildWhatsAppUrl,
  buildZaloUrl,
  formatCountryBadge,
} from "@/lib/contact-channel";

interface LeadRow {
  id: string;
  shopName: string;
  contactName: string;
  phone: string;
  address: string;
  shopType: string;
  interestedCats: string;
  note: string;
  utmSource: string;
  countryCode?: string;
  contactChannel?: string;
  status: string;
  createdAt: string;
}

const SHOP_TYPE_LABELS: Record<string, string> = {
  PET_SHOP: "Pet Shop",
  GROOMING_SPA: "Spa Grooming",
  ONLINE_SHOP: "Bán Online",
  VET_CLINIC: "Phòng khám Thú y",
  NEW_SHOP: "Sắp mở shop",
};

export function AdminLeadsPanel() {
  const [leads, setLeads] = useState<LeadRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<"NEW" | "CONTACTED" | "CONVERTED" | "ALL">("NEW");
  const [showHistory, setShowHistory] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [convertedCreds, setConvertedCreds] = useState<{
    shopName: string;
    phone: string;
    tempPassword: string;
    linkedOrdersCount: number;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const loadLeads = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/leads", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setLeads(json.leads || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLeads();
  }, []);

  const newCount = leads.filter((l) => l.status === "NEW").length;
  const activeFilter = showHistory ? statusFilter : "NEW";
  const visible = leads.filter((l) =>
    activeFilter === "ALL" ? l.status !== "ARCHIVED" : l.status === activeFilter
  );
  const isCompactEmpty = !showHistory && !loading && newCount === 0 && !convertedCreds;

  const handleAction = async (
    lead: LeadRow,
    action: "MARK_CONTACTED" | "ARCHIVE" | "CONVERT_TO_CUSTOMER"
  ) => {
    setBusyId(lead.id);
    try {
      const res = await fetch("/api/admin/leads", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: lead.id, action }),
      });
      const json = await res.json();
      if (!res.ok) return;

      if (action === "CONVERT_TO_CUSTOMER" && json.tempPassword) {
        setConvertedCreds({
          shopName: lead.shopName,
          phone: lead.phone,
          tempPassword: json.tempPassword,
          linkedOrdersCount: json.linkedOrdersCount || 0,
        });
      }
      setLeads((prev) =>
        prev.map((l) =>
          l.id === lead.id
            ? {
                ...l,
                status:
                  action === "CONVERT_TO_CUSTOMER"
                    ? "CONVERTED"
                    : action === "MARK_CONTACTED"
                      ? "CONTACTED"
                      : "ARCHIVED",
              }
            : l
        )
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section
      className={`rounded-2xl border bg-white text-xs shadow-xs transition-all ${
        newCount > 0 ? "border-teal-300" : "border-slate-200"
      } ${isCompactEmpty || collapsed ? "px-3.5 py-2.5" : "space-y-2.5 p-3.5"}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-teal-700" />
          <h2 className="text-xs font-bold text-slate-900 sm:text-sm">
            Yêu cầu cấp tài khoản mới
          </h2>
          {newCount > 0 ? (
            <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
              {newCount} mới
            </span>
          ) : (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
              {loading ? "Đang tải..." : "Không có yêu cầu mới"}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {showHistory && (
            <div className="flex flex-wrap items-center gap-1">
              {(["NEW", "CONTACTED", "CONVERTED", "ALL"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-lg px-2 py-1 text-[11px] font-bold ${
                    statusFilter === st
                      ? "bg-teal-700 text-white"
                      : "border border-slate-200 bg-slate-50 text-slate-600"
                  }`}
                >
                  {st === "NEW"
                    ? `Mới (${newCount})`
                    : st === "CONTACTED"
                      ? "Đã liên hệ"
                      : st === "CONVERTED"
                        ? "Đã mở TK"
                        : "Tất cả"}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              if (showHistory) {
                setShowHistory(false);
                setStatusFilter("NEW");
              } else {
                setShowHistory(true);
                setCollapsed(false);
                setStatusFilter("ALL");
              }
            }}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
          >
            {showHistory ? "Chỉ xem yêu cầu mới" : `Lịch sử (${leads.length})`}
          </button>

          {newCount > 0 && !showHistory && (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
            >
              {collapsed ? (
                <>
                  Mở <ChevronDown className="h-3 w-3" />
                </>
              ) : (
                <>
                  Gọn <ChevronUp className="h-3 w-3" />
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={loadLeads}
            className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50"
            title="Làm mới"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {convertedCreds && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
          <div>
            <div className="font-bold">
              <CheckCircle2 className="mr-1 inline h-4 w-4 text-emerald-600" />
              Đã tạo tài khoản đại lý cho {convertedCreds.shopName}!
            </div>
            <div className="mt-0.5 font-mono">
              SĐT: <b>{convertedCreds.phone}</b> · MK tạm:{" "}
              <b>{convertedCreds.tempPassword}</b>
              {convertedCreds.linkedOrdersCount > 0 &&
                ` · Đã tự động gắn ${convertedCreds.linkedOrdersCount} đơn cũ`}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const txt = `Chào ${convertedCreds.shopName}, tài khoản sỉ LyePet WholeSale đã được kích hoạt!\nLink: https://wholesale.lyepet.com/login\nSĐT: ${convertedCreds.phone}\nMật khẩu tạm: ${convertedCreds.tempPassword}`;
              navigator.clipboard?.writeText(txt);
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-800"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Đã copy gửi Zalo" : "Copy gửi Zalo"}
          </button>
        </div>
      )}

      {!collapsed && !isCompactEmpty && (visible.length === 0 ? (
        <p className="py-2 text-center text-[11px] text-slate-400">
          {loading
            ? "Đang tải..."
            : "Chưa có yêu cầu đăng ký sỉ nào ở trạng thái này."}
        </p>
      ) : (
        <div className="max-h-[360px] divide-y divide-slate-100 overflow-y-auto pr-1">
          {visible.map((lead) => (
            <div
              key={lead.id}
              className="flex flex-col gap-2.5 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-bold text-slate-900">{lead.shopName}</span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                    {SHOP_TYPE_LABELS[lead.shopType] || lead.shopType}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      lead.status === "NEW"
                        ? "bg-rose-100 text-rose-700"
                        : lead.status === "CONVERTED"
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {lead.status === "NEW"
                      ? "Mới"
                      : lead.status === "CONVERTED"
                        ? "Đã mở TK"
                        : "Đã liên hệ"}
                  </span>
                  {lead.utmSource && (
                    <span className="max-w-full truncate rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold text-teal-800">
                      Nguồn: {lead.utmSource}
                    </span>
                  )}
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      lead.contactChannel === "WHATSAPP" || (lead.countryCode && lead.countryCode !== "VN")
                        ? "bg-emerald-50 text-emerald-800"
                        : "bg-sky-50 text-sky-800"
                    }`}
                  >
                    {formatCountryBadge(lead.countryCode)} ·{" "}
                    {lead.contactChannel === "WHATSAPP" ? "WhatsApp" : "Zalo"}
                  </span>
                </div>
                <div className="break-words text-[11px] text-slate-600">
                  {lead.contactName ? `${lead.contactName} · ` : ""}
                  <strong className="font-mono text-slate-900">{lead.phone}</strong>
                  {lead.address ? ` · ${lead.address}` : ""} ·{" "}
                  <span className="text-slate-400">
                    {formatDateTimeVN(lead.createdAt)}
                  </span>
                </div>
                {(lead.interestedCats || lead.note) && (
                  <div className="break-words text-[11px] text-slate-500">
                    {lead.interestedCats && (
                      <span>Quan tâm: {lead.interestedCats}</span>
                    )}
                    {lead.note && <span className="ml-2 italic">· {lead.note}</span>}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0">
                <a
                  href={
                    lead.contactChannel === "WHATSAPP"
                      ? buildWhatsAppUrl(
                          lead.phone,
                          `Hello ${lead.shopName}, this is LyePet WholeSale regarding your wholesale account registration.`
                        )
                      : buildZaloUrl(lead.phone)
                  }
                  target="_blank"
                  rel="noreferrer"
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-white ${
                    lead.contactChannel === "WHATSAPP"
                      ? "bg-emerald-600 hover:bg-emerald-700"
                      : "bg-blue-600 hover:bg-blue-700"
                  }`}
                >
                  <MessageCircle className="h-3 w-3" />{" "}
                  {lead.contactChannel === "WHATSAPP" ? "WhatsApp" : "Zalo"}
                </a>
                {lead.status === "NEW" && (
                  <button
                    type="button"
                    disabled={busyId === lead.id}
                    onClick={() => handleAction(lead, "MARK_CONTACTED")}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Đã liên hệ
                  </button>
                )}
                {lead.status !== "CONVERTED" && (
                  <button
                    type="button"
                    disabled={busyId === lead.id}
                    onClick={() => handleAction(lead, "CONVERT_TO_CUSTOMER")}
                    className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-teal-800 disabled:opacity-50"
                  >
                    <UserPlus className="h-3 w-3" /> Mở TK đại lý
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}
