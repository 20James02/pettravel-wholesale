"use client";

import { useCallback, useEffect, useState } from "react";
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
  TrendingDown,
  Search,
  AlertTriangle,
  Flame,
  PackageX,
  Clock,
  Tag,
  DollarSign,
  Globe,
  MessageCircle,
  Calendar,
} from "lucide-react";

interface AnalyticsPayload {
  days: number;
  range: {
    from: string;
    to: string;
    prevFrom: string;
    prevTo: string;
  };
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
    activeRevenue: number;
    completedRevenue: number;
    activeOrderCount: number;
    aov: number;
    newCustomers: number;
  };
  deltas: {
    pageViewsPct: number | null;
    uniqueVisitorsPct: number | null;
    revenuePct: number | null;
    ordersPct: number | null;
    aovPct: number | null;
    conversionDelta: number;
    newCustomersPct: number | null;
  };
  dailyTraffic: Array<{
    key: string;
    label: string;
    guest: number;
    customer: number;
    total: number;
    orders: number;
    revenue: number;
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
    name: string;
    views: number;
    addToCarts: number;
    unitsSold: number;
    revenue: number;
    stockQty: number;
    conversionPct: number;
  }>;
  skuActions: {
    highViewLowConvert: Array<{
      code: string;
      name: string;
      views: number;
      addToCarts: number;
      stockQty: number;
    }>;
    highDemandLowStock: Array<{
      code: string;
      name: string;
      views: number;
      addToCarts: number;
      stockQty: number;
    }>;
    topConverters: Array<{
      code: string;
      name: string;
      unitsSold: number;
      revenue: number;
      stockQty: number;
    }>;
  };
  searchIntelligence: {
    totalSearches: number;
    topSearches: Array<{
      query: string;
      count: number;
      avgResults: number;
      zeroCount: number;
    }>;
    zeroResultSearches: Array<{
      query: string;
      count: number;
      zeroCount: number;
    }>;
  };
  channels: Array<{
    source: string;
    visits: number;
    orders: number;
    revenue: number;
  }>;
  heatmap: {
    days: string[];
    matrix: number[][];
    peakDay: number;
    peakHour: number;
    peakCount: number;
  };
  abandonedIntent: Array<{
    userId: string;
    fullName: string;
    shopName: string;
    phone: string;
    zaloPhone: string;
    views: number;
    carts: number;
    checkouts: number;
    productCodes: string[];
    lastActiveAt: string;
    intentScore: number;
  }>;
  rfm: {
    segments: Array<{ key: string; label: string; count: number }>;
    churnRiskCustomers: Array<{
      id: string;
      fullName: string;
      shopName: string;
      phone: string;
      zaloPhone: string;
      completedOrders: number;
      totalSpend: number;
      daysSinceLastOrder: number;
    }>;
    retentionRate: number;
    returningRevenue: number;
    newCustomerRevenue: number;
  };
  inventoryBi: {
    totalActiveSkus: number;
    lowCoverSkus: Array<{
      variantId: string;
      sku: string;
      productCode: string;
      productName: string;
      variantName: string;
      stockQty: number;
      sold30d: number;
      dailyVelocity: number;
      daysOfCover: number;
    }>;
    deadStockCount: number;
    deadStockValue: number;
    deadStockSkus: Array<{
      variantId: string;
      sku: string;
      productCode: string;
      productName: string;
      variantName: string;
      stockQty: number;
      wholesalePrice: number;
      stockValue: number;
    }>;
  };
  voucherRoi: {
    vouchers: Array<{
      code: string;
      title: string;
      discountType: string;
      isActive: boolean;
      totalUsedAllTime: number;
      usageLimit: number | null;
      periodUses: number;
      periodDiscount: number;
      periodRevenue: number;
    }>;
    aovWithVoucher: number;
    aovWithoutVoucher: number;
    ordersWithVoucher: number;
    ordersWithoutVoucher: number;
  };
  margin: {
    totalRevenue: number;
    totalCogs: number;
    grossProfit: number;
    marginPct: number;
    costCoveragePct: number;
  } | null;
  loyaltyBreakdown: Array<{
    key: string;
    label: string;
    color: string;
    count: number;
  }>;
  totalCustomers: number;
}

type AnalyticsTab = "traffic" | "behavior" | "bi" | "rfm";

function formatVnd(n: number): string {
  return `${Math.round(n || 0).toLocaleString("vi-VN")} ₫`;
}

function DeltaBadge({
  pct,
  suffix = "%",
}: {
  pct: number | null | undefined;
  suffix?: string;
}) {
  if (pct === null || pct === undefined) return null;
  const positive = pct >= 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
        positive
          ? "bg-emerald-50 text-emerald-700"
          : "bg-rose-50 text-rose-700"
      }`}
    >
      {positive ? (
        <TrendingUp className="h-2.5 w-2.5" />
      ) : (
        <TrendingDown className="h-2.5 w-2.5" />
      )}
      {positive ? "+" : ""}
      {pct}
      {suffix}
    </span>
  );
}

function zaloLink(phone: string): string {
  const digits = (phone || "").replace(/\D/g, "");
  return digits ? `https://zalo.me/${digits}` : "#";
}

export function AdminAnalyticsDashboard() {
  const [tab, setTab] = useState<AnalyticsTab>("traffic");
  const [days, setDays] = useState<7 | 14 | 30 | 90>(14);
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [useCustomRange, setUseCustomRange] = useState(false);
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  const loadAnalytics = useCallback(
    async (
      targetDays: number,
      fromDate?: string,
      toDate?: string,
      signal?: AbortSignal
    ) => {
      setLoading(true);
      setErrorMsg("");
      try {
        const qs =
          fromDate && toDate
            ? `from=${encodeURIComponent(fromDate)}&to=${encodeURIComponent(toDate)}`
            : `days=${targetDays}`;
        const res = await fetch(`/api/admin/analytics?${qs}`, {
          cache: "no-store",
          signal,
        });
        if (!res.ok) {
          setErrorMsg("Không tải được dữ liệu phân tích. Vui lòng thử lại.");
          return;
        }
        const json = await res.json();
        setData(json);
      } catch (err) {
        if ((err as Error)?.name !== "AbortError") {
          setErrorMsg("Lỗi kết nối khi tải dữ liệu phân tích.");
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    const controller = new AbortController();
    if (useCustomRange && customFrom && customTo && customTo >= customFrom) {
      loadAnalytics(days, customFrom, customTo, controller.signal);
    } else {
      loadAnalytics(days, undefined, undefined, controller.signal);
    }
    return () => controller.abort();
  }, [days, useCustomRange, customFrom, customTo, loadAnalytics]);

  const maxDaily = Math.max(
    1,
    ...(data?.dailyTraffic.map((b) => b.total) || [1])
  );
  const rawDevicesTotal =
    (data?.devices.mobile || 0) + (data?.devices.desktop || 0);
  const mobilePct =
    rawDevicesTotal > 0
      ? Math.round(((data?.devices.mobile || 0) / rawDevicesTotal) * 100)
      : 0;
  const desktopPct = rawDevicesTotal > 0 ? 100 - mobilePct : 0;

  const rawTrafficSplit =
    (data?.summary.guestViews || 0) + (data?.summary.customerViews || 0);
  const customerSharePct =
    rawTrafficSplit > 0
      ? Math.round(((data?.summary.customerViews || 0) / rawTrafficSplit) * 100)
      : 0;
  const guestSharePct = rawTrafficSplit > 0 ? 100 - customerSharePct : 0;

  const tabs: Array<{ id: AnalyticsTab; label: string; badge?: number }> = [
    { id: "traffic", label: "Truy cập & Phễu" },
    {
      id: "behavior",
      label: "Hành vi & Tìm kiếm",
      badge: data?.abandonedIntent.length || undefined,
    },
    {
      id: "bi",
      label: "Kho, Voucher & Lợi nhuận",
      badge: data?.inventoryBi.lowCoverSkus.length || undefined,
    },
    {
      id: "rfm",
      label: "Đại lý & RFM",
      badge: data?.rfm.churnRiskCustomers.length || undefined,
    },
  ];

  return (
    <section className="space-y-4">
      {/* Header + Date Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Activity className="h-4.5 w-4.5 text-teal-700" />
            Trung tâm Phân tích Dữ liệu &amp; Kinh doanh (Analytics Pro)
          </h2>
          <p className="text-xs text-slate-500">
            {data
              ? `Kỳ hiện tại: ${data.range.from} → ${data.range.to} (so sánh với ${data.range.prevFrom} → ${data.range.prevTo})`
              : "Đang tải dữ liệu phân tích đa chiều..."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {([7, 14, 30, 90] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => {
                setUseCustomRange(false);
                setDays(d);
              }}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
                !useCustomRange && days === d
                  ? "bg-teal-700 text-white"
                  : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {d} ngày
            </button>
          ))}

          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs">
            <Calendar className="h-3.5 w-3.5 text-slate-400" />
            <input
              type="date"
              aria-label="Từ ngày"
              value={customFrom}
              onChange={(e) => {
                setCustomFrom(e.target.value);
                if (e.target.value && customTo) setUseCustomRange(true);
              }}
              className="w-[112px] bg-transparent text-[11px] font-semibold text-slate-700 focus:outline-none"
            />
            <span className="text-slate-400">→</span>
            <input
              type="date"
              aria-label="Đến ngày"
              min={customFrom || undefined}
              value={customTo}
              onChange={(e) => {
                setCustomTo(e.target.value);
                if (customFrom && e.target.value) setUseCustomRange(true);
              }}
              className="w-[112px] bg-transparent text-[11px] font-semibold text-slate-700 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() =>
              loadAnalytics(
                days,
                useCustomRange ? customFrom : undefined,
                useCustomRange ? customTo : undefined
              )
            }
            disabled={loading}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            title="Làm mới số liệu"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Error Banner */}
      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-700">
          {errorMsg}
        </div>
      )}

      {/* Period-over-Period Executive KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span>Doanh thu kỳ</span>
            <DeltaBadge pct={data?.deltas.revenuePct} />
          </div>
          <div className="mt-1 text-base font-bold tabular-nums text-teal-700">
            {formatVnd(data?.summary.activeRevenue || 0)}
          </div>
          <div className="mt-0.5 text-[10px] text-slate-400">
            {data?.summary.activeOrderCount || 0} đơn · AOV {formatVnd(data?.summary.aov || 0)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span>Lượt truy cập</span>
            <DeltaBadge pct={data?.deltas.pageViewsPct} />
          </div>
          <div className="mt-1 text-base font-bold tabular-nums text-slate-900">
            {(data?.summary.totalPageViews || 0).toLocaleString("vi-VN")}
          </div>
          <div className="mt-0.5 text-[10px] text-slate-400">
            {data?.summary.uniqueVisitors || 0} khách duy nhất
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span>Tỷ lệ chuyển đổi</span>
            <DeltaBadge pct={data?.deltas.conversionDelta} suffix="đ" />
          </div>
          <div className="mt-1 text-base font-bold tabular-nums text-emerald-700">
            {data?.summary.conversionRate || 0}%
          </div>
          <div className="mt-0.5 text-[10px] text-slate-400">
            {data?.summary.purchases || 0} đơn / {data?.summary.uniqueVisitors || 0} khách
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span>Đại lý mới</span>
            <DeltaBadge pct={data?.deltas.newCustomersPct} />
          </div>
          <div className="mt-1 text-base font-bold tabular-nums text-slate-900">
            {data?.summary.newCustomers || 0}
          </div>
          <div className="mt-0.5 text-[10px] text-slate-400">
            Giữ chân: {data?.rfm.retentionRate || 0}%
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span>Chưa chốt (72h)</span>
            <Flame className="h-3.5 w-3.5 text-amber-500" />
          </div>
          <div className="mt-1 text-base font-bold tabular-nums text-amber-700">
            {data?.abandonedIntent.length || 0} đại lý
          </div>
          <div className="mt-0.5 text-[10px] text-slate-400">
            Đã xem/thêm giỏ chưa đặt
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span>{data?.margin ? "Biên lợi nhuận" : "Tìm kiếm 0 KQ"}</span>
            {data?.margin ? (
              <DollarSign className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Search className="h-3.5 w-3.5 text-rose-500" />
            )}
          </div>
          {data?.margin ? (
            <>
              <div className="mt-1 text-base font-bold tabular-nums text-emerald-700">
                {data.margin.marginPct}%
              </div>
              <div className="mt-0.5 text-[10px] text-slate-400">
                Lãi gộp {formatVnd(data.margin.grossProfit)}
              </div>
            </>
          ) : (
            <>
              <div className="mt-1 text-base font-bold tabular-nums text-rose-700">
                {data?.searchIntelligence.zeroResultSearches.length || 0} từ khóa
              </div>
              <div className="mt-0.5 text-[10px] text-slate-400">
                Tổng {data?.searchIntelligence.totalSearches || 0} lượt tìm
              </div>
            </>
          )}
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
              tab === t.id
                ? "bg-white text-teal-800 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <span>{t.label}</span>
            {t.badge !== undefined && t.badge > 0 && (
              <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                {t.badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ==================== TAB 1: TRAFFIC, FUNNEL, HEATMAP & CHANNELS ==================== */}
      {tab === "traffic" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* Daily Traffic Bar Chart */}
            <div className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Lưu lượng truy cập theo ngày (Giờ VN)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Khách vãng lai ({guestSharePct}%) vs Đại lý đăng nhập ({customerSharePct}%)
                  </p>
                </div>
                <div className="flex items-center gap-3 text-[11px] font-semibold">
                  <span className="flex items-center gap-1 text-teal-700">
                    <span className="h-2.5 w-2.5 rounded-xs bg-teal-600" />
                    Đại lý
                  </span>
                  <span className="flex items-center gap-1 text-slate-500">
                    <span className="h-2.5 w-2.5 rounded-xs bg-slate-300" />
                    Khách lẻ
                  </span>
                </div>
              </div>

              <div className="mt-4 flex h-44 items-end gap-1 overflow-x-auto pb-1">
                {(data?.dailyTraffic || []).map((b) => {
                  const totalH = Math.max(4, Math.round((b.total / maxDaily) * 100));
                  const custH =
                    b.total > 0 ? Math.round((b.customer / b.total) * 100) : 0;
                  return (
                    <div
                      key={b.key}
                      className="group relative flex min-w-[14px] flex-1 flex-col items-center justify-end h-full"
                    >
                      <div className="pointer-events-none absolute -top-14 z-10 hidden whitespace-nowrap rounded-lg bg-slate-900 px-2 py-1 text-[10px] font-semibold text-white shadow-md group-hover:block">
                        <div>{b.key}</div>
                        <div>
                          {b.total} xem ({b.customer} ĐL · {b.guest} lẻ)
                        </div>
                        {b.orders > 0 && (
                          <div className="text-emerald-300">
                            {b.orders} đơn · {formatVnd(b.revenue)}
                          </div>
                        )}
                      </div>
                      <div
                        className="flex w-full max-w-[26px] flex-col justify-end overflow-hidden rounded-t-md bg-slate-200 transition-all"
                        style={{ height: `${totalH}%` }}
                      >
                        <div
                          className="w-full bg-teal-600"
                          style={{ height: `${custH}%` }}
                        />
                      </div>
                      <span className="mt-1 text-[9px] text-slate-400">
                        {(data?.dailyTraffic.length || 0) <= 15 || b.label.startsWith("1/") || b.label.startsWith("15/")
                          ? b.label
                          : ""}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Conversion Funnel + Device Split */}
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <ShoppingCart className="h-4 w-4 text-teal-700" />
                  Phễu chuyển đổi B2B
                </h3>
                <div className="mt-3 space-y-2.5">
                  {(data?.funnel || []).map((step) => (
                    <div key={step.key}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700">
                          {step.label}
                        </span>
                        <span className="font-bold tabular-nums text-slate-900">
                          {step.count.toLocaleString("vi-VN")}{" "}
                          <span className="text-[10px] font-normal text-slate-400">
                            ({step.pct}%)
                          </span>
                        </span>
                      </div>
                      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-teal-600 transition-all"
                          style={{ width: `${step.pct > 0 ? Math.max(2, step.pct) : 0}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  Thiết bị truy cập
                </h3>
                <div className="mt-2.5 flex items-center gap-3 text-xs font-bold">
                  <span className="flex items-center gap-1 text-teal-700">
                    <Smartphone className="h-4 w-4" /> Mobile {mobilePct}%
                  </span>
                  <span className="flex items-center gap-1 text-slate-600">
                    <Monitor className="h-4 w-4" /> Desktop {desktopPct}%
                  </span>
                </div>
                <div className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="bg-teal-600"
                    style={{ width: `${mobilePct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Peak Hour Heatmap + UTM Channels */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <Clock className="h-4 w-4 text-teal-700" />
                  Bản đồ Nhiệt Giờ Vàng (7 ngày × 24 giờ VN)
                </h3>
                {data && data.heatmap.peakCount > 0 && (
                  <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold text-teal-800">
                    Cao điểm: {data.heatmap.days[data.heatmap.peakDay]} lúc{" "}
                    {data.heatmap.peakHour}h ({data.heatmap.peakCount} lượt)
                  </span>
                )}
              </div>
              <div className="mt-3 overflow-x-auto">
                <div className="min-w-[520px] space-y-1">
                  <div className="grid grid-cols-[32px_repeat(24,1fr)] gap-0.5 text-center text-[9px] text-slate-400">
                    <span />
                    {Array.from({ length: 24 }, (_, h) => (
                      <span key={h}>{h % 3 === 0 ? `${h}h` : ""}</span>
                    ))}
                  </div>
                  {(data?.heatmap.matrix || []).map((row, dayIdx) => {
                    const maxCell = Math.max(1, data?.heatmap.peakCount || 1);
                    return (
                      <div
                        key={dayIdx}
                        className="grid grid-cols-[32px_repeat(24,1fr)] items-center gap-0.5"
                      >
                        <span className="text-[10px] font-bold text-slate-500">
                          {data?.heatmap.days[dayIdx]}
                        </span>
                        {row.map((val, hIdx) => {
                          const ratio = val / maxCell;
                          const bg =
                            val === 0
                              ? "bg-slate-100"
                              : ratio < 0.25
                                ? "bg-teal-100"
                                : ratio < 0.55
                                  ? "bg-teal-300"
                                  : ratio < 0.8
                                    ? "bg-teal-500"
                                    : "bg-teal-700";
                          return (
                            <div
                              key={hIdx}
                              title={`${data?.heatmap.days[dayIdx]} ${hIdx}:00 — ${val} lượt`}
                              className={`h-4 rounded-[3px] ${bg}`}
                            />
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <Globe className="h-4 w-4 text-teal-700" />
                Nguồn truy cập &amp; Doanh thu (UTM)
              </h3>
              <div className="mt-3 space-y-2">
                {(data?.channels || []).length === 0 ? (
                  <p className="text-xs text-slate-400">Chưa có dữ liệu nguồn.</p>
                ) : (
                  (data?.channels || []).map((ch) => (
                    <div
                      key={ch.source}
                      className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-bold text-slate-800">
                          {ch.source === "truc-tiep" ? "Truy cập trực tiếp" : ch.source}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {ch.visits} lượt xem · {ch.orders} đơn
                        </div>
                      </div>
                      <div className="font-bold tabular-nums text-teal-700">
                        {formatVnd(ch.revenue)}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: ABANDONED INTENT, SEARCH & SKU MATRIX ==================== */}
      {tab === "behavior" && (
        <div className="space-y-4">
          {/* Abandoned Intent Radar */}
          <div className="rounded-2xl border border-amber-200 bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <Flame className="h-4 w-4 text-amber-500" />
                  Đại lý đang quan tâm chưa chốt đơn (72h gần nhất)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Các đại lý đã đăng nhập xem sản phẩm / thêm giỏ nhưng chưa gửi đơn — nhắn Zalo chăm sóc ngay!
                </p>
              </div>
            </div>

            {(data?.abandonedIntent || []).length === 0 ? (
              <p className="mt-3 text-xs text-slate-400">
                Hiện không có đại lý nào bỏ dở giỏ hàng trong 72h qua.
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Đại lý</th>
                      <th className="px-3 py-2">Hành vi 72h</th>
                      <th className="px-3 py-2">Mã SP vừa xem</th>
                      <th className="px-3 py-2 text-right">Hành động</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data?.abandonedIntent || []).map((item) => (
                      <tr key={item.userId}>
                        <td className="px-3 py-2">
                          <div className="font-bold text-slate-900">
                            {item.shopName || item.fullName}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {item.phone}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-[11px]">
                          <span className="font-semibold text-slate-700">
                            {item.views} xem
                          </span>
                          {item.carts > 0 && (
                            <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 font-bold text-amber-800">
                              {item.carts} thêm giỏ
                            </span>
                          )}
                          {item.checkouts > 0 && (
                            <span className="ml-1.5 rounded bg-rose-100 px-1.5 py-0.5 font-bold text-rose-800">
                              {item.checkouts} mở chốt đơn
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-teal-700">
                          {item.productCodes.join(", ") || "—"}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <a
                            href={zaloLink(item.zaloPhone)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-blue-700"
                          >
                            <MessageCircle className="h-3 w-3" /> Zalo
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Search Intelligence */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <Search className="h-4 w-4 text-teal-700" />
                Top từ khóa tìm kiếm nhiều nhất
              </h3>
              <div className="mt-3 space-y-1.5">
                {(data?.searchIntelligence.topSearches || []).length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Chưa có lượt tìm kiếm nào trong kỳ này.
                  </p>
                ) : (
                  (data?.searchIntelligence.topSearches || []).map((s) => (
                    <div
                      key={s.query}
                      className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-1.5 text-xs"
                    >
                      <span className="font-semibold text-slate-800">
                        &ldquo;{s.query}&rdquo;
                      </span>
                      <span className="text-[11px] text-slate-500">
                        <b>{s.count}</b> lượt · TB {s.avgResults} SP
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-rose-200 bg-white p-4 shadow-xs">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-rose-800">
                <AlertTriangle className="h-4 w-4 text-rose-600" />
                Từ khóa tìm KHÔNG RA HÀNG (Nhu cầu mới!)
              </h3>
              <div className="mt-3 space-y-1.5">
                {(data?.searchIntelligence.zeroResultSearches || []).length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Chưa có từ khóa nào trả về 0 kết quả.
                  </p>
                ) : (
                  (data?.searchIntelligence.zeroResultSearches || []).map((s) => (
                    <div
                      key={s.query}
                      className="flex items-center justify-between rounded-lg bg-rose-50/70 px-3 py-1.5 text-xs"
                    >
                      <span className="font-bold text-rose-900">
                        &ldquo;{s.query}&rdquo;
                      </span>
                      <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                        {s.zeroCount} lần 0 KQ
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* 3-Action SKU Matrix */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase text-amber-700">
                <Eye className="h-3.5 w-3.5" /> Xem nhiều – Chưa chốt
              </h3>
              <div className="mt-2.5 space-y-1.5">
                {(data?.skuActions.highViewLowConvert || []).length === 0 ? (
                  <p className="text-xs text-slate-400">Chưa có mẫu nổi bật.</p>
                ) : (
                  (data?.skuActions.highViewLowConvert || []).map((p) => (
                    <div
                      key={p.code}
                      className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs"
                    >
                      <span className="truncate font-bold text-slate-800">
                        {p.code} · {p.name}
                      </span>
                      <span className="shrink-0 text-[11px] font-bold text-amber-700">
                        {p.views} xem
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase text-rose-700">
                <PackageX className="h-3.5 w-3.5" /> Nhu cầu cao – Sắp/Hết kho
              </h3>
              <div className="mt-2.5 space-y-1.5">
                {(data?.skuActions.highDemandLowStock || []).length === 0 ? (
                  <p className="text-xs text-slate-400">Kho đang đáp ứng tốt.</p>
                ) : (
                  (data?.skuActions.highDemandLowStock || []).map((p) => (
                    <div
                      key={p.code}
                      className="flex items-center justify-between rounded-lg bg-rose-50/60 px-2.5 py-1.5 text-xs"
                    >
                      <span className="truncate font-bold text-slate-800">
                        {p.code} · {p.name}
                      </span>
                      <span className="shrink-0 text-[11px] font-bold text-rose-700">
                        Còn {p.stockQty}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" /> Chốt doanh thu cao nhất
              </h3>
              <div className="mt-2.5 space-y-1.5">
                {(data?.skuActions.topConverters || []).length === 0 ? (
                  <p className="text-xs text-slate-400">Chưa có đơn trong kỳ.</p>
                ) : (
                  (data?.skuActions.topConverters || []).map((p) => (
                    <div
                      key={p.code}
                      className="flex items-center justify-between rounded-lg bg-emerald-50/60 px-2.5 py-1.5 text-xs"
                    >
                      <span className="truncate font-bold text-slate-800">
                        {p.code} ({p.unitsSold} SP)
                      </span>
                      <span className="shrink-0 font-bold tabular-nums text-emerald-700">
                        {formatVnd(p.revenue)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: INVENTORY VELOCITY, DEAD STOCK, VOUCHER ROI & COGS ==================== */}
      {tab === "bi" && (
        <div className="space-y-4">
          {/* Gross Margin Banner (SUPER ADMIN ONLY) */}
          {data?.margin && (
            <div className="grid grid-cols-2 gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 sm:grid-cols-4">
              <div>
                <div className="text-[11px] font-semibold text-emerald-800">
                  Doanh thu hàng bán
                </div>
                <div className="mt-0.5 text-base font-bold tabular-nums text-slate-900">
                  {formatVnd(data.margin.totalRevenue)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-emerald-800">
                  Tổng giá vốn (COGS)
                </div>
                <div className="mt-0.5 text-base font-bold tabular-nums text-slate-900">
                  {formatVnd(data.margin.totalCogs)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-emerald-800">
                  Lợi nhuận gộp
                </div>
                <div className="mt-0.5 text-base font-bold tabular-nums text-emerald-700">
                  {formatVnd(data.margin.grossProfit)} ({data.margin.marginPct}%)
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-emerald-800">
                  Độ phủ giá vốn
                </div>
                <div className="mt-0.5 text-base font-bold tabular-nums text-slate-900">
                  {data.margin.costCoveragePct}% dòng đơn
                </div>
                <div className="text-[10px] text-slate-500">
                  Cập nhật Giá vốn tại Kho hàng
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Low Days of Cover */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                Dự báo Sắp hết hàng (Days of Cover ≤ 14 ngày)
              </h3>
              <p className="text-[11px] text-slate-500">
                Tính theo tốc độ xuất kho trung bình 30 ngày gần nhất.
              </p>
              <div className="mt-3 max-h-72 overflow-y-auto space-y-1.5">
                {(data?.inventoryBi.lowCoverSkus || []).length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Chưa có SKU nào có nguy cơ hết hàng trong 14 ngày tới.
                  </p>
                ) : (
                  (data?.inventoryBi.lowCoverSkus || []).map((s) => (
                    <div
                      key={s.variantId}
                      className="flex items-center justify-between rounded-lg bg-amber-50/70 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-bold text-slate-900">
                          {s.sku} · {s.productName}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          Bán 30 ngày: {s.sold30d} ({s.dailyVelocity}/ngày) · Tồn: {s.stockQty}
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700">
                        ~{s.daysOfCover} ngày
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Dead Stock */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <PackageX className="h-4 w-4 text-slate-600" />
                  Hàng tồn chậm (&gt;30 ngày không bán)
                </h3>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                  {data?.inventoryBi.deadStockCount || 0} SKU ·{" "}
                  {formatVnd(data?.inventoryBi.deadStockValue || 0)}
                </span>
              </div>
              <div className="mt-3 max-h-72 overflow-y-auto space-y-1.5">
                {(data?.inventoryBi.deadStockSkus || []).length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Không có SKU nào tồn đọng quá 30 ngày.
                  </p>
                ) : (
                  (data?.inventoryBi.deadStockSkus || []).map((s) => (
                    <div
                      key={s.variantId}
                      className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-bold text-slate-800">
                          {s.sku} · {s.productName}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          Tồn: {s.stockQty} × {formatVnd(s.wholesalePrice)}
                        </div>
                      </div>
                      <span className="shrink-0 font-bold tabular-nums text-slate-700">
                        {formatVnd(s.stockValue)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Voucher ROI */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <Tag className="h-4 w-4 text-teal-700" />
                Hiệu quả Voucher &amp; Tác động giá trị đơn (AOV)
              </h3>
              <div className="flex items-center gap-3 text-xs">
                <span className="rounded-lg bg-teal-50 px-2.5 py-1 font-bold text-teal-800">
                  AOV có Voucher: {formatVnd(data?.voucherRoi.aovWithVoucher || 0)} (
                  {data?.voucherRoi.ordersWithVoucher || 0} đơn)
                </span>
                <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-semibold text-slate-700">
                  AOV không Voucher: {formatVnd(data?.voucherRoi.aovWithoutVoucher || 0)} (
                  {data?.voucherRoi.ordersWithoutVoucher || 0} đơn)
                </span>
              </div>
            </div>
            {(data?.voucherRoi.vouchers || []).length === 0 ? (
              <p className="mt-3 text-xs text-slate-400">Chưa có mã voucher nào.</p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Mã Voucher</th>
                      <th className="px-3 py-2">Loại</th>
                      <th className="px-3 py-2 text-right">Lượt dùng (kỳ / tổng)</th>
                      <th className="px-3 py-2 text-right">Chiết khấu kỳ</th>
                      <th className="px-3 py-2 text-right">Doanh thu mang về</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data?.voucherRoi.vouchers || []).map((v) => (
                      <tr key={v.code}>
                        <td className="px-3 py-2 font-mono font-bold text-teal-700">
                          {v.code}
                        </td>
                        <td className="px-3 py-2 text-slate-600">{v.discountType}</td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {v.periodUses} / {v.totalUsedAllTime}
                          {v.usageLimit ? ` (max ${v.usageLimit})` : ""}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-rose-700">
                          {formatVnd(v.periodDiscount)}
                        </td>
                        <td className="px-3 py-2 text-right font-bold tabular-nums text-emerald-700">
                          {formatVnd(v.periodRevenue)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 4: RFM, CHURN RADAR & LOYALTY ==================== */}
      {tab === "rfm" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* RFM Segments */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <Users className="h-4 w-4 text-teal-700" />
                Phân khúc Đại lý (RFM — đơn Hoàn thành)
              </h3>
              <div className="mt-3 space-y-2">
                {(data?.rfm.segments || []).map((seg) => (
                  <div
                    key={seg.key}
                    className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs"
                  >
                    <span className="font-semibold text-slate-700">
                      {seg.label}
                    </span>
                    <span className="font-bold tabular-nums text-slate-900">
                      {seg.count}
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-3 rounded-xl bg-teal-50/70 p-3 text-xs">
                <div className="flex justify-between font-semibold text-teal-900">
                  <span>Doanh thu khách quay lại:</span>
                  <span className="tabular-nums">
                    {formatVnd(data?.rfm.returningRevenue || 0)}
                  </span>
                </div>
                <div className="mt-1 flex justify-between text-teal-800">
                  <span>Doanh thu khách mới:</span>
                  <span className="tabular-nums">
                    {formatVnd(data?.rfm.newCustomerRevenue || 0)}
                  </span>
                </div>
              </div>
            </div>

            {/* Loyalty Tiers */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <Crown className="h-4 w-4 text-amber-500" />
                Phân bổ Hạng thân thiết ({data?.totalCustomers || 0} đại lý)
              </h3>
              <div className="mt-3 space-y-2">
                {(data?.loyaltyBreakdown || []).map((t) => {
                  const pct =
                    (data?.totalCustomers || 0) > 0
                      ? Math.round((t.count / (data?.totalCustomers || 1)) * 100)
                      : 0;
                  return (
                    <div key={t.key} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-700">{t.label}</span>
                        <span className="tabular-nums text-slate-600">
                          {t.count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-amber-500"
                          style={{ width: `${pct > 0 ? Math.max(2, pct) : 0}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Churn Risk Radar */}
            <div className="rounded-2xl border border-rose-200 bg-white p-4 shadow-xs">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-rose-800">
                <AlertTriangle className="h-4 w-4 text-rose-600" />
                Cần chăm sóc lại (&gt;21 ngày chưa đặt)
              </h3>
              <div className="mt-3 max-h-72 overflow-y-auto space-y-2">
                {(data?.rfm.churnRiskCustomers || []).length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Tất cả đại lý đã từng mua đều còn hoạt động gần đây!
                  </p>
                ) : (
                  (data?.rfm.churnRiskCustomers || []).map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between rounded-lg bg-rose-50/60 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-bold text-slate-900">
                          {c.shopName || c.fullName}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {c.daysSinceLastOrder} ngày trước · {c.completedOrders} đơn ·{" "}
                          {formatVnd(c.totalSpend)}
                        </div>
                      </div>
                      <a
                        href={zaloLink(c.zaloPhone)}
                        target="_blank"
                        rel="noreferrer"
                        className="shrink-0 rounded-lg bg-blue-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-blue-700"
                      >
                        Zalo
                      </a>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
