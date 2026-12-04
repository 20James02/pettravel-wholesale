"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  Activity,
  Users,
  Eye,
  ShoppingCart,
  CheckCircle2,
  Smartphone,
  Monitor,
  Crown,
  RefreshCw,
  TrendingUp,
} from "lucide-react";

interface AnalyticsPayload {
  days: number;
  summary: {
    totalPageViews: number;
    uniqueVisitors: number;
    guestViews: number;
    customerViews: number;
    uniqueGuests: number;
    uniqueCustomers: number;
    productViews: number;
    addToCarts: number;
    beginCheckouts: number;
    purchases: number;
    conversionRate: number;
  };
  dailyTraffic: Array<{
    key: string;
    label: string;
    guest: number;
    customer: number;
    total: number;
  }>;
  funnel: Array<{
    key: string;
    label: string;
    count: number;
    pct: number;
  }>;
  devices: { mobile: number; desktop: number };
  topViewedProducts: Array<{
    code: string;
    views: number;
    addToCarts: number;
  }>;
  loyaltyBreakdown: Array<{
    key: string;
    label: string;
    color: string;
    count: number;
  }>;
  totalCustomers: number;
}

export function AdminAnalyticsDashboard() {
  const [days, setDays] = useState<7 | 14 | 30>(14);
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [hoveredDay, setHoveredDay] = useState<string | null>(null);

  const loadAnalytics = async (targetDays: number) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/analytics?days=${targetDays}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = await res.json();
        setData(json);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnalytics(days);
  }, [days]);

  const maxDaily = Math.max(
    1,
    ...(data?.dailyTraffic.map((b) => b.total) || [1])
  );
  const totalDevices = Math.max(
    1,
    (data?.devices.mobile || 0) + (data?.devices.desktop || 0)
  );
  const mobilePct = Math.round(((data?.devices.mobile || 0) / totalDevices) * 100);
  const desktopPct = 100 - mobilePct;

  const totalTrafficSplit = Math.max(
    1,
    (data?.summary.guestViews || 0) + (data?.summary.customerViews || 0)
  );
  const customerSharePct = Math.round(
    ((data?.summary.customerViews || 0) / totalTrafficSplit) * 100
  );
  const guestSharePct = 100 - customerSharePct;

  return (
    <section className="space-y-4">
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Activity className="h-4.5 w-4.5 text-teal-700" />
            Thống kê Truy cập &amp; Hành vi Khách hàng
          </h2>
          <p className="text-xs text-slate-500">
            Phân tách lượt truy cập vãng lai và đại lý có tài khoản · Phễu chuyển đổi &amp; Hạng thân thiết
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex rounded-xl border border-slate-200 bg-white p-0.5 text-xs">
            {([7, 14, 30] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                  days === d
                    ? "bg-teal-700 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {d} ngày
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => loadAnalytics(days)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:border-teal-600 hover:text-teal-700"
            title="Làm mới số liệu"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* 4 Traffic & Behavior KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span>Tổng lượt truy cập</span>
            <Eye className="h-4 w-4 text-teal-700" />
          </div>
          <div className="mt-1.5 text-xl font-extrabold tabular-nums text-slate-900">
            {(data?.summary.totalPageViews || 0).toLocaleString("vi-VN")}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {data?.summary.uniqueVisitors || 0} khách duy nhất ({days} ngày)
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span>Vãng lai vs Đại lý</span>
            <Users className="h-4 w-4 text-sky-600" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-lg font-extrabold tabular-nums text-sky-700">
              {data?.summary.guestViews || 0}
            </span>
            <span className="text-xs text-slate-400">/</span>
            <span className="text-lg font-extrabold tabular-nums text-teal-700">
              {data?.summary.customerViews || 0}
            </span>
          </div>
          <div className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div
              className="bg-sky-500 transition-all"
              style={{ width: `${guestSharePct}%` }}
            />
            <div
              className="bg-teal-600 transition-all"
              style={{ width: `${customerSharePct}%` }}
            />
          </div>
          <div className="mt-1 flex justify-between text-[10px] font-semibold text-slate-500">
            <span>Vãng lai {guestSharePct}%</span>
            <span>Có TK {customerSharePct}%</span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span>Xem SP &amp; Thêm giỏ</span>
            <ShoppingCart className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-1.5 text-xl font-extrabold tabular-nums text-slate-900">
            {(data?.summary.productViews || 0).toLocaleString("vi-VN")}
            <span className="ml-1 text-xs font-semibold text-slate-400">xem</span>
          </div>
          <div className="mt-0.5 text-[11px] font-semibold text-teal-700">
            +{data?.summary.addToCarts || 0} lượt thêm vào giỏ hàng
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span>Chuyển đổi đơn hàng</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-1.5 text-xl font-extrabold tabular-nums text-emerald-700">
            {data?.summary.conversionRate || 0}%
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {data?.summary.purchases || 0} đơn / {data?.summary.beginCheckouts || 0} vào checkout
          </div>
        </div>
      </div>

      {/* Main Charts Row: Daily Traffic Stacked Chart + Conversion Funnel */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Stacked Daily Traffic Chart (Guest vs Customer) */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Biểu đồ lượng truy cập {days} ngày gần nhất
              </h3>
              <p className="text-[11px] text-slate-500">
                So sánh lượt xem trang của Khách vãng lai và Khách có tài khoản
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1.5 text-slate-700">
                <span className="h-2.5 w-2.5 rounded-sm bg-sky-400" />
                Vãng lai ({data?.summary.uniqueGuests || 0} người)
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-700">
                <span className="h-2.5 w-2.5 rounded-sm bg-teal-600" />
                Có tài khoản ({data?.summary.uniqueCustomers || 0} người)
              </span>
            </div>
          </div>

          <div className="flex h-48 items-end gap-1.5 border-b border-slate-100 pb-2 pt-4">
            {(data?.dailyTraffic || []).map((b) => {
              const totalH = Math.max(4, Math.round((b.total / maxDaily) * 145));
              const custH =
                b.total > 0 ? Math.round((b.customer / b.total) * totalH) : 0;
              const guestH = Math.max(0, totalH - custH);
              const isHovered = hoveredDay === b.key;

              return (
                <div
                  key={b.key}
                  onMouseEnter={() => setHoveredDay(b.key)}
                  onMouseLeave={() => setHoveredDay(null)}
                  className="relative flex flex-1 flex-col items-center justify-end"
                >
                  {isHovered && (
                    <div className="pointer-events-none absolute -top-12 z-20 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1.5 text-[10px] font-semibold text-white shadow-lg">
                      <div>Ngày {b.label}: {b.total} lượt</div>
                      <div className="text-sky-300">Vãng lai: {b.guest} · Có TK: {b.customer}</div>
                    </div>
                  )}
                  <div className="flex w-full max-w-[28px] flex-col justify-end overflow-hidden rounded-t-md bg-slate-100">
                    {guestH > 0 && (
                      <motion.div
                        initial={{ height: 0 }}
                        animate={{ height: guestH }}
                        transition={{ duration: 0.35 }}
                        className="w-full bg-sky-400"
                      />
                    )}
                    {custH > 0 && (
                      <motion.div
                        initial={{ height: 0 }}
                        animate={{ height: custH }}
                        transition={{ duration: 0.35 }}
                        className="w-full bg-teal-600"
                      />
                    )}
                  </div>
                  <span className="mt-1.5 text-[9px] font-medium text-slate-400">
                    {days <= 14 || b.key.endsWith("1") || b.key.endsWith("5") || b.key.endsWith("0")
                      ? b.label
                      : ""}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Conversion Funnel */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <TrendingUp className="h-4 w-4 text-teal-700" />
              Phễu hành vi mua hàng
            </h3>
            <span className="text-[11px] font-semibold text-slate-400">
              {days} ngày
            </span>
          </div>

          <div className="space-y-3">
            {(data?.funnel || []).map((step, idx) => {
              const barColors = [
                "bg-slate-800",
                "bg-sky-600",
                "bg-teal-600",
                "bg-amber-500",
                "bg-emerald-600",
              ];
              return (
                <div key={step.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">
                      {idx + 1}. {step.label}
                    </span>
                    <span className="font-bold tabular-nums text-slate-900">
                      {step.count.toLocaleString("vi-VN")}{" "}
                      <span className="text-[10px] font-semibold text-slate-400">
                        ({step.pct}%)
                      </span>
                    </span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.max(step.count > 0 ? 4 : 0, step.pct)}%` }}
                      transition={{ duration: 0.45, delay: idx * 0.05 }}
                      className={`h-full rounded-full ${barColors[idx] || "bg-teal-600"}`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Row: Device Split Donut + Loyalty Tier Breakdown + Top Viewed Products */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Device Donut */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-4">
          <h3 className="mb-3 text-sm font-bold text-slate-900">
            Thiết bị truy cập
          </h3>
          <div className="flex items-center gap-5">
            <div className="relative h-24 w-24 shrink-0">
              <svg viewBox="0 0 36 36" className="h-24 w-24 -rotate-90">
                <circle
                  cx="18"
                  cy="18"
                  r="15.9"
                  fill="none"
                  stroke="#e2e8f0"
                  strokeWidth="3.5"
                />
                <circle
                  cx="18"
                  cy="18"
                  r="15.9"
                  fill="none"
                  stroke="#0f766e"
                  strokeWidth="3.5"
                  strokeDasharray={`${mobilePct} ${100 - mobilePct}`}
                  strokeLinecap="round"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-sm font-extrabold text-teal-800">
                  {mobilePct}%
                </span>
                <span className="text-[9px] font-semibold text-slate-400">
                  Mobile
                </span>
              </div>
            </div>

            <div className="flex-1 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                  <Smartphone className="h-3.5 w-3.5 text-teal-700" />
                  Điện thoại
                </span>
                <strong className="tabular-nums text-slate-900">
                  {data?.devices.mobile || 0} ({mobilePct}%)
                </strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                  <Monitor className="h-3.5 w-3.5 text-slate-500" />
                  Máy tính
                </span>
                <strong className="tabular-nums text-slate-900">
                  {data?.devices.desktop || 0} ({desktopPct}%)
                </strong>
              </div>
            </div>
          </div>
        </div>

        {/* Loyalty Tier Distribution */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-4">
          <h3 className="mb-3 flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <Crown className="h-4 w-4 text-amber-500" />
            Phân bổ Hạng khách hàng ({data?.totalCustomers || 0})
          </h3>
          <div className="space-y-2">
            {(data?.loyaltyBreakdown || []).map((t) => {
              const pct =
                data && data.totalCustomers > 0
                  ? Math.round((t.count / data.totalCustomers) * 100)
                  : 0;
              return (
                <div key={t.key} className="flex items-center gap-2 text-xs">
                  <span className="w-24 shrink-0 truncate font-semibold text-slate-700">
                    {t.label}
                  </span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.max(t.count > 0 ? 6 : 0, pct)}%`,
                        backgroundColor: t.color,
                      }}
                    />
                  </div>
                  <span className="w-10 text-right font-bold tabular-nums text-slate-800">
                    {t.count}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Top Viewed Products */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-4">
          <h3 className="mb-3 text-sm font-bold text-slate-900">
            Top sản phẩm được xem nhiều
          </h3>
          {!data?.topViewedProducts?.length ? (
            <p className="py-6 text-center text-xs text-slate-400">
              Chưa có lượt xem sản phẩm trong {days} ngày qua.
            </p>
          ) : (
            <div className="space-y-2 text-xs">
              {data.topViewedProducts.map((p, idx) => (
                <div
                  key={p.code}
                  className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-1.5"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold text-slate-400">
                      #{idx + 1}
                    </span>
                    <span className="font-mono font-bold text-teal-800">
                      {p.code}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] tabular-nums">
                    <span className="font-semibold text-slate-700">
                      {p.views} xem
                    </span>
                    <span className="rounded bg-teal-100 px-1.5 py-0.5 font-bold text-teal-800">
                      +{p.addToCarts} giỏ
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
