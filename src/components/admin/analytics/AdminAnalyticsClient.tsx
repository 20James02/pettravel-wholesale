"use client";

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { motion } from "framer-motion";
import {
  Activity,
  Eye,
  Loader2,
  RefreshCw,
  ShoppingCart,
  Users,
} from "lucide-react";
import type { CountryTrafficPoint, IpLocationPoint } from "./TrafficGlobe3D";
import { LiveActivityRadar, type LiveRadarItem } from "./LiveActivityRadar";
import { AnalyticsCharts } from "./AnalyticsCharts";
import {
  AccountLeaderboard,
  type AccountBehaviorRow,
  type RecentEventRow,
} from "./AccountLeaderboard";

const TrafficGlobe3D = dynamic(
  () => import("./TrafficGlobe3D").then((m) => m.TrafficGlobe3D),
  {
    ssr: false,
    loading: () => (
      <div className="flex min-h-[420px] items-center justify-center rounded-2xl border border-slate-800 bg-slate-950 text-xs text-slate-400 lg:min-h-[480px]">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-teal-400" />
        Đang khởi tạo bản đồ 3D WebGL...
      </div>
    ),
  }
);

interface BehaviorResponse {
  range: string;
  fetchedAt: string;
  kpis: {
    onlineNow: number;
    onlineAccounts: number;
    onlineGuests: number;
    totalVisits: number;
    visitsDeltaPct: number | null;
    activeAccounts: number;
    totalLogins: number;
    addToCartCount: number;
    beginCheckoutCount: number;
    ordersCount: number;
    conversionRate: number;
    abandonedCarts: number;
  };
  liveRadar: LiveRadarItem[];
  countries: CountryTrafficPoint[];
  ipLocations: IpLocationPoint[];
  funnel: Array<{ key: string; label: string; value: number }>;
  dailyTrend: Array<{
    date: string;
    visits: number;
    logins: number;
    addToCart: number;
    beginCheckout: number;
    orders: number;
  }>;
  heatmap: {
    data: Array<[number, number, number]>;
    peakLabel: string;
  };
  accountLeaderboard: AccountBehaviorRow[];
  recentEvents: RecentEventRow[];
}

const RANGES = [
  { id: "today", label: "Hôm nay" },
  { id: "7d", label: "7 ngày" },
  { id: "30d", label: "30 ngày" },
  { id: "90d", label: "90 ngày" },
] as const;

export function AdminAnalyticsClient() {
  const [range, setRange] = useState<(typeof RANGES)[number]["id"]>("7d");
  const [data, setData] = useState<BehaviorResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeCountry, setActiveCountry] = useState<string | null>(null);
  const [error, setError] = useState("");

  const loadData = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      setError("");
      try {
        const res = await fetch(
          `/api/admin/analytics/behavior?range=${encodeURIComponent(range)}`,
          { cache: "no-store" }
        );
        const json = await res.json();
        if (!res.ok) {
          setError(json.error || "Không thể tải dữ liệu đo lường hành vi");
          return;
        }
        setData(json);
      } catch {
        setError("Lỗi kết nối máy chủ khi tải dữ liệu đo lường");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [range]
  );

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  // Auto-refresh live telemetry every 30 seconds
  useEffect(() => {
    const timer = setInterval(() => {
      loadData(true);
    }, 30_000);
    return () => clearInterval(timer);
  }, [loadData]);

  return (
    <div className="space-y-5">
      {/* Top Control Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-extrabold text-slate-900">
              Đo lường Hành vi &amp; Trực tuyến
            </h1>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
              Tự cập nhật 30s
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Theo dõi trực tuyến tài khoản đang vào web, tần suất truy cập, IP, quốc gia, giỏ hàng &amp; phễu chuyển đổi
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-slate-200 bg-white p-1 text-xs shadow-2xs">
            {RANGES.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setRange(r.id)}
                className={`rounded-lg px-3 py-1.5 font-bold transition-colors ${
                  range === r.id
                    ? "bg-teal-700 text-white"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => loadData(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
            Làm mới
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="flex min-h-[420px] flex-col items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white text-xs text-slate-500">
          <Loader2 className="h-6 w-6 animate-spin text-teal-700" />
          Đang tổng hợp dữ liệu hành vi &amp; bản đồ 3D...
        </div>
      ) : (
        data && (
          <>
            {/* 4 Spring-Physics KPI Cards */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ type: "spring", stiffness: 380, damping: 28 }}
                className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-2xs"
              >
                <div className="flex items-center justify-between text-[11px] font-bold text-emerald-800">
                  <span>Đang trực tuyến (5 phút)</span>
                  <Activity className="h-4 w-4 text-emerald-600" />
                </div>
                <div className="mt-1.5 text-2xl font-extrabold tabular-nums text-emerald-900">
                  {data.kpis.onlineNow}
                </div>
                <div className="mt-1 text-[11px] text-emerald-800/80">
                  <strong>{data.kpis.onlineAccounts}</strong> tài khoản ·{" "}
                  <strong>{data.kpis.onlineGuests}</strong> khách lạ
                </div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  type: "spring",
                  stiffness: 380,
                  damping: 28,
                  delay: 0.05,
                }}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
              >
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                  <span>Lượt truy cập web</span>
                  <Eye className="h-4 w-4 text-teal-600" />
                </div>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="text-2xl font-extrabold tabular-nums text-slate-900">
                    {data.kpis.totalVisits.toLocaleString("vi-VN")}
                  </span>
                  {data.kpis.visitsDeltaPct !== null && (
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                        data.kpis.visitsDeltaPct >= 0
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-rose-50 text-rose-700"
                      }`}
                    >
                      {data.kpis.visitsDeltaPct >= 0 ? "+" : ""}
                      {data.kpis.visitsDeltaPct}%
                    </span>
                  )}
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  {data.countries.length} quốc gia truy cập
                </div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  type: "spring",
                  stiffness: 380,
                  damping: 28,
                  delay: 0.1,
                }}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
              >
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                  <span>Tài khoản hoạt động</span>
                  <Users className="h-4 w-4 text-sky-600" />
                </div>
                <div className="mt-1.5 text-2xl font-extrabold tabular-nums text-slate-900">
                  {data.kpis.activeAccounts}
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  Tổng lượt đăng nhập:{" "}
                  <strong className="text-sky-700">
                    {data.kpis.totalLogins.toLocaleString("vi-VN")}
                  </strong>
                </div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  type: "spring",
                  stiffness: 380,
                  damping: 28,
                  delay: 0.15,
                }}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
              >
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                  <span>Thêm giỏ &amp; Thanh toán</span>
                  <ShoppingCart className="h-4 w-4 text-amber-500" />
                </div>
                <div className="mt-1.5 text-2xl font-extrabold tabular-nums text-slate-900">
                  {data.kpis.addToCartCount}{" "}
                  <span className="text-xs font-semibold text-violet-700">
                    / {data.kpis.beginCheckoutCount} TT
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  Chốt đơn: <strong className="text-emerald-700">{data.kpis.ordersCount}</strong>{" "}
                  ({data.kpis.conversionRate}%)
                </div>
              </motion.div>
            </div>

            {/* Hero Split: 3D WebGL Globe + Spring-Physics Live Radar */}
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
              <div className="xl:col-span-7">
                <TrafficGlobe3D
                  data={data.countries}
                  ipLocations={data.ipLocations || []}
                  totalVisits={Math.max(
                    1,
                    data.countries.reduce((s, c) => s + c.visits, 0)
                  )}
                  activeCountry={activeCountry}
                  onSelectCountry={setActiveCountry}
                />
              </div>
              <div className="xl:col-span-5">
                <LiveActivityRadar items={data.liveRadar} />
              </div>
            </div>

            {/* ECharts Behavioral Suite: Funnel, Daily Trend & 24h x 7d Heatmap */}
            <AnalyticsCharts
              funnel={data.funnel}
              dailyTrend={data.dailyTrend}
              heatmap={data.heatmap}
            />

            {/* Account Frequency Leaderboard + Standardized Vietnamese Event Log */}
            <AccountLeaderboard
              accounts={data.accountLeaderboard}
              recentEvents={data.recentEvents}
              activeCountry={activeCountry}
              onClearCountry={() => setActiveCountry(null)}
            />
          </>
        )
      )}
    </div>
  );
}
