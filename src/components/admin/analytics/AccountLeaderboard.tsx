"use client";

import { useMemo, useState } from "react";
import { Search, Users, ListFilter } from "lucide-react";
import {
  EVENT_LABELS,
  formatRelativeVi,
  getCountryMeta,
  type IntentTagKey,
} from "@/lib/analytics-labels";

export interface AccountBehaviorRow {
  userId: string;
  shopName: string;
  fullName: string;
  phone: string;
  role: string;
  ownerAdminTag: string;
  visits: number;
  logins: number;
  activeDays: number;
  productViews: number;
  addToCart: number;
  beginCheckout: number;
  orders: number;
  lastIp: string;
  lastCountry: string;
  lastCity: string;
  lastDevice: string;
  lastActionVi: string;
  lastSeenAt: string;
  intent: { key: IntentTagKey; label: string; badgeCls: string };
}

export interface RecentEventRow {
  id: string;
  userId: string | null;
  shopName: string;
  phone: string;
  role: string;
  eventType: string;
  actionTextVi: string;
  path: string;
  ipAddress: string;
  countryCode: string;
  city: string;
  deviceLabel: string;
  value: number;
  createdAt: string;
}

export function AccountLeaderboard({
  accounts,
  recentEvents,
  activeCountry,
  onClearCountry,
}: {
  accounts: AccountBehaviorRow[];
  recentEvents: RecentEventRow[];
  activeCountry: string | null;
  onClearCountry: () => void;
}) {
  const [subTab, setSubTab] = useState<"accounts" | "events">("accounts");
  const [search, setSearch] = useState("");
  const [intentFilter, setIntentFilter] = useState<string>("ALL");
  const [eventTypeFilter, setEventTypeFilter] = useState<string>("ALL");

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter((a) => {
      if (activeCountry && a.lastCountry !== activeCountry) return false;
      if (intentFilter !== "ALL" && a.intent.key !== intentFilter) return false;
      if (!q) return true;
      return (
        a.shopName.toLowerCase().includes(q) ||
        a.fullName.toLowerCase().includes(q) ||
        a.phone.toLowerCase().includes(q) ||
        a.lastIp.toLowerCase().includes(q) ||
        a.lastCity.toLowerCase().includes(q)
      );
    });
  }, [accounts, activeCountry, intentFilter, search]);

  const filteredEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return recentEvents.filter((e) => {
      if (activeCountry && e.countryCode !== activeCountry) return false;
      if (eventTypeFilter !== "ALL" && e.eventType !== eventTypeFilter) return false;
      if (!q) return true;
      return (
        e.shopName.toLowerCase().includes(q) ||
        e.phone.toLowerCase().includes(q) ||
        e.ipAddress.toLowerCase().includes(q) ||
        e.actionTextVi.toLowerCase().includes(q)
      );
    });
  }, [recentEvents, activeCountry, eventTypeFilter, search]);

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
      {/* Header + Sub-tabs */}
      <div className="space-y-3 border-b border-slate-100 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 rounded-xl bg-slate-100 p-1 text-xs">
            <button
              type="button"
              onClick={() => setSubTab("accounts")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold transition-colors ${
                subTab === "accounts"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Users className="h-3.5 w-3.5 text-teal-700" />
              Tần suất từng tài khoản ({filteredAccounts.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab("events")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold transition-colors ${
                subTab === "events"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <ListFilter className="h-3.5 w-3.5 text-teal-700" />
              Nhật ký sự kiện chuẩn hóa ({filteredEvents.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeCountry && (
              <button
                type="button"
                onClick={onClearCountry}
                className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800 hover:bg-amber-100"
              >
                Đang lọc: {getCountryMeta(activeCountry).flag}{" "}
                {getCountryMeta(activeCountry).nameVi} ✕
              </button>
            )}
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm tên shop, SĐT, IP, hành động..."
                className="h-8 w-56 rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs focus:border-teal-600 focus:bg-white focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Filter Pills */}
        {subTab === "accounts" ? (
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {[
              { id: "ALL", label: "Tất cả tài khoản" },
              { id: "HOT_CHECKOUT", label: "🔥 Sắp chốt đơn" },
              { id: "ABANDONED_CART", label: "🛒 Bỏ giỏ chưa đặt" },
              { id: "LOYAL_ACTIVE", label: "⭐ Khách quen tích cực" },
              { id: "NEW_VISITOR", label: "👀 Mới ghé thăm" },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setIntentFilter(f.id)}
                className={`rounded-full px-3 py-1 font-bold transition-colors ${
                  intentFilter === f.id
                    ? "bg-slate-900 text-white"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        ) : (
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {[
              { id: "ALL", label: "Tất cả sự kiện" },
              { id: "LOGIN", label: "Đăng nhập" },
              { id: "PAGE_VIEW", label: "Truy cập web" },
              { id: "VIEW_PRODUCT", label: "Xem sản phẩm" },
              { id: "ADD_TO_CART", label: "Thêm giỏ hàng" },
              { id: "BEGIN_CHECKOUT", label: "Bấm thanh toán" },
              { id: "PURCHASE", label: "Đặt đơn sỉ" },
              { id: "DROPSHIP_ORDER", label: "Đơn Dropship" },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setEventTypeFilter(f.id)}
                className={`rounded-full px-3 py-1 font-bold transition-colors ${
                  eventTypeFilter === f.id
                    ? "bg-slate-900 text-white"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Table Content */}
      {subTab === "accounts" ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Tài khoản</th>
                <th className="px-3 py-3">Phân loại ý định</th>
                <th className="px-3 py-3 text-center">Tần suất (Xem / ĐN / Ngày)</th>
                <th className="px-3 py-3 text-center">Hành vi mua</th>
                <th className="px-3 py-3">Vị trí &amp; IP gần nhất</th>
                <th className="px-4 py-3">Hoạt động gần nhất</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredAccounts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-400">
                    Chưa có dữ liệu tài khoản nào trong khoảng thời gian này.
                  </td>
                </tr>
              ) : (
                filteredAccounts.map((a) => {
                  const country = getCountryMeta(a.lastCountry);
                  return (
                    <tr key={a.userId} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-slate-900">
                            {a.shopName}
                          </span>
                          {a.role === "DROPSHIP" && (
                            <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[9px] font-bold text-indigo-700">
                              Dropship
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {a.phone}
                          {a.ownerAdminTag && (
                            <span className="ml-1.5 font-sans text-[10px] text-teal-700">
                              · {a.ownerAdminTag}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${a.intent.badgeCls}`}
                        >
                          {a.intent.label}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-center tabular-nums">
                        <span className="font-extrabold text-slate-900">
                          {a.visits}
                        </span>
                        <span className="mx-1 text-slate-300">/</span>
                        <span className="font-bold text-sky-700">
                          {a.logins}
                        </span>
                        <span className="mx-1 text-slate-300">/</span>
                        <span className="font-semibold text-slate-600">
                          {a.activeDays} ngày
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center justify-center gap-1.5 text-[10px] font-bold tabular-nums">
                          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-800">
                            +{a.addToCart} giỏ
                          </span>
                          <span className="rounded bg-violet-50 px-1.5 py-0.5 text-violet-700">
                            {a.beginCheckout} TT
                          </span>
                          <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-700">
                            {a.orders} đơn
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-semibold text-slate-800">
                          {country.flag} {a.lastCity ? `${a.lastCity}, ` : ""}
                          {country.nameVi}
                        </div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {a.lastIp} · {a.lastDevice}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="max-w-[240px] truncate font-medium text-slate-800">
                          {a.lastActionVi}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {formatRelativeVi(a.lastSeenAt)}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Thời gian</th>
                <th className="px-3 py-3">Tài khoản / Khách</th>
                <th className="px-3 py-3">Sự kiện &amp; Mô tả chi tiết</th>
                <th className="px-3 py-3">Quốc gia &amp; IP</th>
                <th className="px-4 py-3">Thiết bị</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredEvents.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-slate-400">
                    Chưa có sự kiện nào khớp bộ lọc.
                  </td>
                </tr>
              ) : (
                filteredEvents.map((ev) => {
                  const meta =
                    EVENT_LABELS[ev.eventType] || EVENT_LABELS.PAGE_VIEW;
                  const country = getCountryMeta(ev.countryCode);
                  return (
                    <tr key={ev.id} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-4 py-2.5 text-[11px] text-slate-500 tabular-nums">
                        {new Date(ev.createdAt).toLocaleString("vi-VN", {
                          day: "2-digit",
                          month: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                        <div className="text-[10px] text-slate-400">
                          {formatRelativeVi(ev.createdAt)}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-bold text-slate-900">
                          {ev.shopName}
                        </div>
                        {ev.phone && (
                          <div className="font-mono text-[10px] text-slate-500">
                            {ev.phone}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`mr-1.5 inline-block rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${meta.badgeCls}`}
                        >
                          {meta.shortLabel}
                        </span>
                        <span className="font-medium text-slate-800">
                          {ev.actionTextVi}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-slate-800">
                          {country.flag} {ev.city ? `${ev.city}, ` : ""}
                          {country.nameVi}
                        </div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {ev.ipAddress}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-[11px] text-slate-600">
                        {ev.deviceLabel}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
