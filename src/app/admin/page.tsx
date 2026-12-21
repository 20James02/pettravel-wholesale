import Link from "next/link";
import {
  TrendingUp,
  ClipboardList,
  FileText,
  AlertTriangle,
  CreditCard,
  Users,
  Download,
  ArrowRight,
  Package,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { formatDateTimeVN, formatVnd } from "@/lib/text";
import { AdminAnalyticsDashboard } from "@/components/admin/AdminAnalyticsDashboard";

export const dynamic = "force-dynamic";

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
function toVnDayKey(d: Date): { key: string; label: string } {
  const vn = new Date(d.getTime() + VN_OFFSET_MS);
  const y = vn.getUTCFullYear();
  const m = vn.getUTCMonth() + 1;
  const day = vn.getUTCDate();
  return {
    key: `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    label: `${day}/${m}`,
  };
}

export default async function AdminDashboardPage() {
  const now = new Date();
  const vnNow = new Date(now.getTime() + VN_OFFSET_MS);
  const startOfToday = new Date(
    Date.UTC(vnNow.getUTCFullYear(), vnNow.getUTCMonth(), vnNow.getUTCDate()) -
      VN_OFFSET_MS
  );
  const startOf30d = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const startOf14d = new Date(startOfToday.getTime() - 13 * 24 * 60 * 60 * 1000);

  const [
    orders30d,
    pendingOrders,
    awaitingPayOrders,
    pendingInvoices,
    lowStockCount,
    outOfStockCount,
    totalDealers,
    topItemsRaw,
    recentOrders,
  ] = await Promise.all([
    prisma.order.findMany({
      where: { createdAt: { gte: startOf30d }, status: { not: "CANCELLED" } },
      select: {
        id: true,
        totalAmount: true,
        depositAmount: true,
        codAmount: true,
        paymentStatus: true,
        createdAt: true,
        userId: true,
        assignedPhone: true,
        shippingPhone: true,
        shippingName: true,
        user: { select: { shopName: true, phone: true } },
      },
    }),
    prisma.order.count({ where: { status: "PENDING" } }),
    prisma.order.count({ where: { paymentStatus: "AWAITING_CONFIRMATION" } }),
    prisma.order.count({ where: { invoiceStatus: "REQUESTED" } }),
    prisma.productVariant.count({
      where: { isActive: true, stockStatus: "LOW_STOCK" },
    }),
    prisma.productVariant.count({
      where: { isActive: true, stockStatus: "OUT_OF_STOCK" },
    }),
    prisma.user.count({ where: { role: "CUSTOMER" } }),
    prisma.orderItem.groupBy({
      by: ["sku", "productName"],
      where: { order: { status: { not: "CANCELLED" } } },
      _sum: { quantity: true, lineTotal: true },
      orderBy: { _sum: { lineTotal: "desc" } },
      take: 6,
    }),
    prisma.order.findMany({
      include: { user: { select: { shopName: true } } },
      orderBy: { createdAt: "desc" },
      take: 6,
    }),
  ]);

  const revenue30d = orders30d.reduce((s, o) => s + o.totalAmount, 0);
  const revenueToday = orders30d
    .filter((o) => o.createdAt >= startOfToday)
    .reduce((s, o) => s + o.totalAmount, 0);
  const ordersToday = orders30d.filter((o) => o.createdAt >= startOfToday).length;

  const confirmedDepositTotal = orders30d
    .filter((o) => o.paymentStatus === "DEPOSIT_PAID" || o.paymentStatus === "PAID")
    .reduce(
      (s, o) => s + (o.paymentStatus === "PAID" ? o.totalAmount : o.depositAmount),
      0
    );
  const codReceivableTotal = orders30d
    .filter((o) => o.paymentStatus !== "PAID")
    .reduce((s, o) => s + o.codAmount, 0);

  // 14-day revenue buckets (locked to Vietnam UTC+7 timezone)
  const dayBuckets: Array<{ label: string; key: string; revenue: number; count: number }> = [];
  for (let i = 0; i < 14; i++) {
    const d = new Date(startOf14d.getTime() + i * 24 * 60 * 60 * 1000);
    const { key, label } = toVnDayKey(d);
    dayBuckets.push({
      key,
      label,
      revenue: 0,
      count: 0,
    });
  }
  const bucketMap = new Map(dayBuckets.map((b) => [b.key, b]));
  for (const o of orders30d) {
    const { key } = toVnDayKey(o.createdAt);
    const b = bucketMap.get(key);
    if (b) {
      b.revenue += o.totalAmount;
      b.count += 1;
    }
  }
  const maxDayRev = Math.max(1, ...dayBuckets.map((b) => b.revenue));

  // Top dealers 30d
  const dealerMap = new Map<
    string,
    { shopName: string; phone: string; spent: number; orders: number }
  >();
  for (const o of orders30d) {
    const key = o.userId || `phone:${o.assignedPhone || o.shippingPhone}`;
    const existing = dealerMap.get(key) || {
      shopName: o.user?.shopName || `${o.shippingName} (Chưa có TK)`,
      phone: o.user?.phone || o.assignedPhone || o.shippingPhone,
      spent: 0,
      orders: 0,
    };
    existing.spent += o.totalAmount;
    existing.orders += 1;
    dealerMap.set(key, existing);
  }
  const topDealers = [...dealerMap.values()]
    .sort((a, b) => b.spent - a.spent)
    .slice(0, 6);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Tổng quan Điều hành Kho Sỉ
          </h1>
          <p className="text-xs text-slate-500">
            Theo dõi doanh thu, tiền cọc, công nợ COD, yêu cầu hóa đơn và tồn kho theo thời gian thực
          </p>
        </div>

        <a
          href="/api/admin/reports/export?days=30"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 shadow-2xs hover:border-teal-600 hover:text-teal-700"
        >
          <Download className="h-3.5 w-3.5 text-teal-700" />
          Xuất báo cáo 30 ngày (CSV)
        </a>
      </div>

      {/* Analytics: Traffic (Guest vs Customer), Conversion Funnel, Devices & Loyalty Tiers */}
      <AdminAnalyticsDashboard />

      {/* KPI Row — compact 2x2 grid on mobile, 4 cols on desktop */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 xl:grid-cols-4">
        <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs sm:p-4">
          <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-500 sm:text-xs">
            <span className="truncate">Doanh thu 30 ngày</span>
            <TrendingUp className="h-3.5 w-3.5 shrink-0 text-teal-600 sm:h-4 sm:w-4" />
          </div>
          <div className="mt-1.5 truncate text-base font-extrabold tabular-nums text-slate-900 sm:mt-2 sm:text-xl">
            {formatVnd(revenue30d)}
          </div>
          <div className="mt-1 truncate text-[10px] text-slate-500 sm:text-[11px]">
            Hôm nay: <strong className="text-teal-700">{formatVnd(revenueToday)}</strong> ({ordersToday})
          </div>
        </div>

        <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs sm:p-4">
          <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-500 sm:text-xs">
            <span className="truncate">Đã thu cọc / CK</span>
            <CreditCard className="h-3.5 w-3.5 shrink-0 text-emerald-600 sm:h-4 sm:w-4" />
          </div>
          <div className="mt-1.5 truncate text-base font-extrabold tabular-nums text-emerald-700 sm:mt-2 sm:text-xl">
            {formatVnd(confirmedDepositTotal)}
          </div>
          <div className="mt-1 truncate text-[10px] text-slate-500 sm:text-[11px]">
            COD: <strong className="text-slate-800">{formatVnd(codReceivableTotal)}</strong>
          </div>
        </div>

        <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs sm:p-4">
          <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-500 sm:text-xs">
            <span className="truncate">Tổng đại lý sỉ</span>
            <Users className="h-3.5 w-3.5 shrink-0 text-indigo-600 sm:h-4 sm:w-4" />
          </div>
          <div className="mt-1.5 text-base font-extrabold tabular-nums text-slate-900 sm:mt-2 sm:text-xl">
            {totalDealers}
          </div>
          <div className="mt-1 truncate text-[10px] text-slate-500 sm:text-[11px]">
            {orders30d.length} đơn hợp lệ (30 ngày)
          </div>
        </div>

        <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs sm:p-4">
          <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-500 sm:text-xs">
            <span className="truncate">Cảnh báo tồn kho</span>
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 sm:h-4 sm:w-4" />
          </div>
          <div className="mt-1.5 text-base font-extrabold tabular-nums text-amber-700 sm:mt-2 sm:text-xl">
            {lowStockCount + outOfStockCount} SKU
          </div>
          <div className="mt-1 truncate text-[10px] text-slate-500 sm:text-[11px]">
            {lowStockCount} sắp hết · {outOfStockCount} hết
          </div>
        </div>
      </div>

      {/* Action Center — compact 2x2 grid on mobile */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <Link
          href="/admin/orders?status=PENDING"
          className="flex min-w-0 items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50/70 p-3 hover:bg-amber-100/70 sm:p-4"
        >
          <div className="min-w-0">
            <div className="truncate text-[11px] font-bold text-amber-900 sm:text-xs">Đơn chờ Zalo</div>
            <div className="mt-1 text-xl font-extrabold tabular-nums text-amber-700 sm:text-2xl">{pendingOrders}</div>
          </div>
          <ClipboardList className="h-5 w-5 shrink-0 text-amber-600/70 sm:h-7 sm:w-7" />
        </Link>

        <Link
          href="/admin/orders?payment=AWAITING_CONFIRMATION"
          className="flex min-w-0 items-center justify-between gap-2 rounded-2xl border border-sky-200 bg-sky-50/70 p-3 hover:bg-sky-100/70 sm:p-4"
        >
          <div className="min-w-0">
            <div className="truncate text-[11px] font-bold text-sky-900 sm:text-xs">Chờ duyệt CK</div>
            <div className="mt-1 text-xl font-extrabold tabular-nums text-sky-700 sm:text-2xl">{awaitingPayOrders}</div>
          </div>
          <CreditCard className="h-5 w-5 shrink-0 text-sky-600/70 sm:h-7 sm:w-7" />
        </Link>

        <Link
          href="/admin/invoices"
          className="flex min-w-0 items-center justify-between gap-2 rounded-2xl border border-rose-200 bg-rose-50/70 p-3 hover:bg-rose-100/70 sm:p-4"
        >
          <div className="min-w-0">
            <div className="truncate text-[11px] font-bold text-rose-900 sm:text-xs">Chờ Hóa đơn PDF</div>
            <div className="mt-1 text-xl font-extrabold tabular-nums text-rose-700 sm:text-2xl">{pendingInvoices}</div>
          </div>
          <FileText className="h-5 w-5 shrink-0 text-rose-600/70 sm:h-7 sm:w-7" />
        </Link>

        <Link
          href="/admin/products?stock=LOW_STOCK"
          className="flex min-w-0 items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3 hover:border-teal-500 sm:p-4"
        >
          <div className="min-w-0">
            <div className="truncate text-[11px] font-bold text-slate-800 sm:text-xs">SKU cần nhập</div>
            <div className="mt-1 text-xl font-extrabold tabular-nums text-slate-900 sm:text-2xl">
              {lowStockCount + outOfStockCount}
            </div>
          </div>
          <Package className="h-5 w-5 shrink-0 text-slate-400 sm:h-7 sm:w-7" />
        </Link>
      </div>

      {/* 14-day Revenue Chart — contained horizontal scroll on small screens */}
      <div className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-2 sm:mb-4">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900">
              Biểu đồ doanh thu 14 ngày gần nhất
            </h2>
            <p className="text-[11px] text-slate-500">
              Tính theo các đơn hàng không bị hủy
            </p>
          </div>
        </div>
        <div className="overflow-x-auto pb-1">
          <div className="flex h-40 min-w-[420px] items-end gap-1.5 sm:min-w-0 sm:gap-2.5">
            {dayBuckets.map((b) => {
              const pct = b.revenue > 0 ? Math.max(8, Math.round((b.revenue / maxDayRev) * 100)) : 3;
              return (
                <div
                  key={b.key}
                  className="group flex min-w-0 flex-1 flex-col items-center gap-1.5"
                  title={`${b.label}: ${formatVnd(b.revenue)} (${b.count} đơn)`}
                >
                  <div className="relative flex h-32 w-full items-end justify-center">
                    <div
                      style={{ height: `${pct}%` }}
                      className={`w-full max-w-[32px] rounded-t-lg transition-all ${
                        b.revenue > 0
                          ? "bg-teal-600 group-hover:bg-teal-700"
                          : "bg-slate-100"
                      }`}
                    />
                  </div>
                  <span className="whitespace-nowrap text-[10px] font-medium text-slate-500">
                    {b.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Grid: Top SKUs, Top Dealers, Recent Orders */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Top SKU bán chạy</h2>
            <Link
              href="/admin/products"
              className="inline-flex items-center gap-1 text-xs font-bold text-teal-700 hover:underline"
            >
              Xem kho <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          {topItemsRaw.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">Chưa có dữ liệu đơn hàng.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {topItemsRaw.map((it) => (
                <div key={it.sku} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <span className="mr-1.5 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                      {it.sku}
                    </span>
                    <span className="font-semibold text-slate-800">{it.productName}</span>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <div className="font-bold text-teal-700">
                      {formatVnd(it._sum.lineTotal || 0)}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      SL: {it._sum.quantity || 0}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Top Đại lý (30 ngày)</h2>
            <Link
              href="/admin/customers"
              className="inline-flex items-center gap-1 text-xs font-bold text-teal-700 hover:underline"
            >
              Xem tất cả <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          {topDealers.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">Chưa có đơn hàng trong 30 ngày.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {topDealers.map((d) => (
                <div key={d.phone} className="flex items-center justify-between gap-3 py-2.5">
                  <div>
                    <div className="font-bold text-slate-900">{d.shopName}</div>
                    <div className="font-mono text-[11px] text-slate-500">{d.phone}</div>
                  </div>
                  <div className="text-right tabular-nums">
                    <div className="font-bold text-teal-700">{formatVnd(d.spent)}</div>
                    <div className="text-[10px] text-slate-500">{d.orders} đơn</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Orders */}
      <div className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">Đơn hàng gần nhất</h2>
          <Link
            href="/admin/orders"
            className="inline-flex items-center gap-1 text-xs font-bold text-teal-700 hover:underline"
          >
            Quản lý tất cả đơn <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
        {recentOrders.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-400">
            Chưa có đơn hàng nào.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {recentOrders.map((o) => (
              <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <Link
                    href={`/admin/orders/${o.id}`}
                    className="font-mono font-bold text-teal-800 hover:underline"
                  >
                    {o.orderCode}
                  </Link>
                  <span className="mx-1.5 text-slate-300">·</span>
                  <span className="font-semibold text-slate-800">
                    {o.user?.shopName || `${o.shippingName} (Chưa có TK)`}
                  </span>
                  <span className="ml-2 text-[11px] text-slate-400">
                    {formatDateTimeVN(o.createdAt)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-bold tabular-nums text-slate-900">
                    {formatVnd(o.totalAmount)}
                  </span>
                  <Link
                    href={`/admin/orders/${o.id}`}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-teal-600 hover:text-teal-700"
                  >
                    Xử lý
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
