"use client";

import { useEffect, useRef } from "react";
import * as echarts from "echarts";
import { Flame, TrendingUp, Filter } from "lucide-react";

interface FunnelStep {
  key: string;
  label: string;
  value: number;
}

interface DailyPoint {
  date: string;
  visits: number;
  logins: number;
  addToCart: number;
  beginCheckout: number;
  orders: number;
}

interface AnalyticsChartsProps {
  funnel: FunnelStep[];
  dailyTrend: DailyPoint[];
  heatmap: {
    data: Array<[number, number, number]>;
    peakLabel: string;
  };
}

function EChartCanvas({
  option,
  heightClass = "h-[300px]",
}: {
  option: echarts.EChartsOption;
  heightClass?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const instRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const chart = echarts.init(el, undefined, { renderer: "canvas" });
    instRef.current = chart;
    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(el);
    return () => {
      ro.disconnect();
      chart.dispose();
      instRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (instRef.current) {
      instRef.current.setOption(option, true);
    }
  }, [option]);

  return <div ref={ref} className={`w-full ${heightClass}`} />;
}

export function AnalyticsCharts({
  funnel,
  dailyTrend,
  heatmap,
}: AnalyticsChartsProps) {
  // 1. Daily Multi-Series Area & Bar Option
  const dates = dailyTrend.map((d) => {
    const [, m, day] = d.date.split("-");
    return `${day}/${m}`;
  });

  const dailyOption: echarts.EChartsOption = {
    tooltip: {
      trigger: "axis",
      backgroundColor: "#0f172a",
      borderColor: "#1e293b",
      textStyle: { color: "#f8fafc", fontSize: 12 },
    },
    legend: {
      top: 0,
      left: 0,
      textStyle: { fontSize: 11, color: "#475569" },
      itemWidth: 12,
      itemHeight: 8,
    },
    grid: { left: 40, right: 36, top: 38, bottom: 26 },
    xAxis: {
      type: "category",
      data: dates,
      axisLine: { lineStyle: { color: "#e2e8f0" } },
      axisLabel: { color: "#64748b", fontSize: 11 },
    },
    yAxis: [
      {
        type: "value",
        name: "Lượt",
        nameTextStyle: { color: "#94a3b8", fontSize: 10 },
        splitLine: { lineStyle: { color: "#f1f5f9" } },
        axisLabel: { color: "#64748b", fontSize: 11 },
      },
      {
        type: "value",
        name: "Đơn",
        nameTextStyle: { color: "#10b981", fontSize: 10 },
        splitLine: { show: false },
        axisLabel: { color: "#10b981", fontSize: 11 },
        minInterval: 1,
      },
    ],
    series: [
      {
        name: "Truy cập web",
        type: "line",
        smooth: 0.35,
        showSymbol: false,
        itemStyle: { color: "#0f766e" },
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: "rgba(15, 118, 110, 0.28)" },
            { offset: 1, color: "rgba(15, 118, 110, 0.02)" },
          ]),
        },
        data: dailyTrend.map((d) => d.visits),
      },
      {
        name: "Đăng nhập",
        type: "line",
        smooth: 0.35,
        showSymbol: false,
        itemStyle: { color: "#0284c7" },
        data: dailyTrend.map((d) => d.logins),
      },
      {
        name: "Thêm giỏ hàng",
        type: "line",
        smooth: 0.35,
        showSymbol: false,
        itemStyle: { color: "#f59e0b" },
        data: dailyTrend.map((d) => d.addToCart),
      },
      {
        name: "Bấm thanh toán",
        type: "line",
        smooth: 0.35,
        showSymbol: false,
        itemStyle: { color: "#8b5cf6" },
        data: dailyTrend.map((d) => d.beginCheckout),
      },
      {
        name: "Đặt đơn thành công",
        type: "bar",
        yAxisIndex: 1,
        barMaxWidth: 18,
        itemStyle: { color: "#10b981", borderRadius: [4, 4, 0, 0] },
        data: dailyTrend.map((d) => d.orders),
      },
    ],
  };

  // 2. 24h x 7d Activity Heatmap Option
  const hours = Array.from({ length: 24 }, (_, i) => `${String(i).padStart(2, "0")}h`);
  const daysVi = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
  const maxHeat = Math.max(1, ...heatmap.data.map((x) => x[2]));

  const heatOption: echarts.EChartsOption = {
    tooltip: {
      position: "top",
      backgroundColor: "#0f172a",
      borderColor: "#1e293b",
      textStyle: { color: "#f8fafc", fontSize: 12 },
      formatter: (params: unknown) => {
        const p = params as { value: [number, number, number] };
        const [hr, dIdx, val] = p.value;
        return `<strong>${daysVi[dIdx]} · ${String(hr).padStart(2, "0")}:00–${String(
          (hr + 1) % 24
        ).padStart(2, "0")}:00</strong><br/>Tổng thao tác: <strong>${val}</strong>`;
      },
    },
    grid: { left: 34, right: 16, top: 10, bottom: 28 },
    xAxis: {
      type: "category",
      data: hours,
      splitArea: { show: false },
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: "#64748b", fontSize: 10 },
    },
    yAxis: {
      type: "category",
      data: daysVi,
      inverse: true,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: "#475569", fontSize: 11, fontWeight: "bold" },
    },
    visualMap: {
      min: 0,
      max: maxHeat,
      show: false,
      inRange: {
        color: ["#f1f5f9", "#ccfbf1", "#5eead4", "#14b8a6", "#0f766e", "#134e4a"],
      },
    },
    series: [
      {
        name: "Hoạt động",
        type: "heatmap",
        data: heatmap.data,
        itemStyle: {
          borderRadius: 4,
          borderColor: "#ffffff",
          borderWidth: 2,
        },
        emphasis: {
          itemStyle: { shadowBlur: 6, shadowColor: "rgba(15, 118, 110, 0.4)" },
        },
      },
    ],
  };

  const maxFunnel = Math.max(1, ...funnel.map((f) => f.value));
  const funnelColors = [
    "from-teal-700 to-teal-600",
    "from-sky-600 to-sky-500",
    "from-cyan-600 to-teal-500",
    "from-amber-500 to-orange-500",
    "from-violet-600 to-purple-500",
    "from-emerald-600 to-emerald-500",
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Conversion Funnel */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
                <Filter className="h-4 w-4 text-teal-700" />
                Phễu chuyển đổi hành vi
              </h3>
              <p className="text-[11px] text-slate-500">
                Đo lường tỷ lệ chuyển tiếp từ lúc vào web đến khi đặt đơn
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {funnel.map((step, idx) => {
              const widthPct = Math.max(
                8,
                Math.round((step.value / maxFunnel) * 100)
              );
              const prevVal = idx > 0 ? funnel[idx - 1].value : null;
              const convPct =
                prevVal && prevVal > 0
                  ? Math.min(100, Math.round((step.value / prevVal) * 1000) / 10)
                  : null;
              return (
                <div key={step.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800">
                      {idx + 1}. {step.label}
                    </span>
                    <div className="flex items-center gap-1.5 tabular-nums">
                      <strong className="text-slate-900">
                        {step.value.toLocaleString("vi-VN")}
                      </strong>
                      {convPct !== null && (
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                            convPct >= 40
                              ? "bg-emerald-50 text-emerald-700"
                              : convPct >= 15
                                ? "bg-amber-50 text-amber-800"
                                : "bg-rose-50 text-rose-700"
                          }`}
                        >
                          {convPct}%
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r transition-all duration-500 ${
                        funnelColors[idx % funnelColors.length]
                      }`}
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Daily Multi-Metric Trend */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:col-span-7">
          <div className="mb-2 flex items-center justify-between">
            <div>
              <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
                <TrendingUp className="h-4 w-4 text-teal-700" />
                Xu hướng hành vi theo ngày
              </h3>
              <p className="text-[11px] text-slate-500">
                Bấm vào chú thích bên dưới để bật/tắt từng chỉ số
              </p>
            </div>
          </div>
          <EChartCanvas option={dailyOption} heightClass="h-[285px]" />
        </div>
      </div>

      {/* 24h x 7d Activity Heatmap */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
              <Flame className="h-4 w-4 text-amber-500" />
              Bản đồ nhiệt khung giờ hoạt động (24 giờ × 7 ngày)
            </h3>
            <p className="text-[11px] text-slate-500">
              Xác định giờ vàng đại lý truy cập và đặt đơn nhiều nhất (giờ Việt Nam)
            </p>
          </div>
          <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-800">
            Giờ vàng: {heatmap.peakLabel}
          </span>
        </div>
        <EChartCanvas option={heatOption} heightClass="h-[215px]" />
      </div>
    </div>
  );
}
