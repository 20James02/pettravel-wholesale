import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { LOYALTY_TIERS, resolveCustomerTier } from "@/lib/loyalty";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const auth = await requireAdminPermission("orders:view");
    if (auth.response) return auth.response;

    const { searchParams } = new URL(request.url);
    const rawDays = parseInt(searchParams.get("days") || "14", 10);
    const days = [7, 14, 30].includes(rawDays) ? rawDays : 14;

    const now = new Date();
    const start = new Date(now.getTime() - (days - 1) * 24 * 60 * 60 * 1000);
    start.setHours(0, 0, 0, 0);

    const [events, customers, spendAgg] = await Promise.all([
      prisma.analyticsEvent.findMany({
        where: { createdAt: { gte: start } },
        select: {
          visitorId: true,
          visitorType: true,
          eventType: true,
          productCode: true,
          value: true,
          deviceType: true,
          createdAt: true,
        },
      }),
      prisma.user.findMany({
        where: { role: "CUSTOMER" },
        select: { id: true, loyaltyTier: true },
      }),
      prisma.order.groupBy({
        by: ["userId"],
        where: { status: { not: "CANCELLED" } },
        _sum: { totalAmount: true },
      }),
    ]);

    // Build daily buckets
    const buckets: Array<{
      key: string;
      label: string;
      guest: number;
      customer: number;
      total: number;
    }> = [];
    for (let i = 0; i < days; i++) {
      const d = new Date(start.getTime() + i * 24 * 60 * 60 * 1000);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
        2,
        "0"
      )}-${String(d.getDate()).padStart(2, "0")}`;
      buckets.push({
        key,
        label: `${d.getDate()}/${d.getMonth() + 1}`,
        guest: 0,
        customer: 0,
        total: 0,
      });
    }
    const bucketMap = new Map(buckets.map((b) => [b.key, b]));

    const allVisitors = new Set<string>();
    const guestVisitors = new Set<string>();
    const customerVisitors = new Set<string>();

    let totalPageViews = 0;
    let guestViews = 0;
    let customerViews = 0;
    let productViews = 0;
    let addToCarts = 0;
    let beginCheckouts = 0;
    let purchases = 0;
    let mobileCount = 0;
    let desktopCount = 0;

    const prodStats = new Map<
      string,
      { code: string; views: number; addToCarts: number }
    >();

    for (const ev of events) {
      allVisitors.add(ev.visitorId);
      if (ev.visitorType === "CUSTOMER") {
        customerVisitors.add(ev.visitorId);
      } else {
        guestVisitors.add(ev.visitorId);
      }

      if (ev.eventType === "PAGE_VIEW") {
        totalPageViews++;
        if (ev.visitorType === "CUSTOMER") customerViews++;
        else guestViews++;

        if (ev.deviceType === "MOBILE") mobileCount++;
        else desktopCount++;

        const d = ev.createdAt;
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
          2,
          "0"
        )}-${String(d.getDate()).padStart(2, "0")}`;
        const b = bucketMap.get(key);
        if (b) {
          if (ev.visitorType === "CUSTOMER") b.customer++;
          else b.guest++;
          b.total++;
        }
      } else if (ev.eventType === "VIEW_PRODUCT") {
        productViews++;
        if (ev.productCode) {
          const cur = prodStats.get(ev.productCode) || {
            code: ev.productCode,
            views: 0,
            addToCarts: 0,
          };
          cur.views++;
          prodStats.set(ev.productCode, cur);
        }
      } else if (ev.eventType === "ADD_TO_CART") {
        addToCarts++;
        if (ev.productCode) {
          const cur = prodStats.get(ev.productCode) || {
            code: ev.productCode,
            views: 0,
            addToCarts: 0,
          };
          cur.addToCarts++;
          prodStats.set(ev.productCode, cur);
        }
      } else if (ev.eventType === "BEGIN_CHECKOUT") {
        beginCheckouts++;
      } else if (ev.eventType === "PURCHASE") {
        purchases++;
      }
    }

    const baseFunnel = Math.max(1, totalPageViews);
    const funnel = [
      {
        key: "PAGE_VIEW",
        label: "Lượt truy cập & xem trang",
        count: totalPageViews,
        pct: totalPageViews > 0 ? 100 : 0,
      },
      {
        key: "VIEW_PRODUCT",
        label: "Mở xem chi tiết sản phẩm",
        count: productViews,
        pct: Math.min(100, Math.round((productViews / baseFunnel) * 100)),
      },
      {
        key: "ADD_TO_CART",
        label: "Thêm sản phẩm vào giỏ",
        count: addToCarts,
        pct: Math.min(100, Math.round((addToCarts / baseFunnel) * 100)),
      },
      {
        key: "BEGIN_CHECKOUT",
        label: "Vào trang đặt hàng",
        count: beginCheckouts,
        pct: Math.min(100, Math.round((beginCheckouts / baseFunnel) * 100)),
      },
      {
        key: "PURCHASE",
        label: "Gửi đơn hàng thành công",
        count: purchases,
        pct: Math.min(100, Math.round((purchases / baseFunnel) * 100)),
      },
    ];

    const conversionRate =
      allVisitors.size > 0
        ? Number(((purchases / allVisitors.size) * 100).toFixed(1))
        : 0;

    // Loyalty tier breakdown across all customers
    const spendMap = new Map(
      spendAgg.map((a) => [a.userId, a._sum.totalAmount || 0])
    );
    const tierCountMap: Record<string, number> = {};
    for (const c of customers) {
      const spent = spendMap.get(c.id) || 0;
      const { meta } = resolveCustomerTier(c.loyaltyTier, spent);
      tierCountMap[meta.key] = (tierCountMap[meta.key] || 0) + 1;
    }
    const loyaltyBreakdown = [...LOYALTY_TIERS].reverse().map((t) => ({
      key: t.key,
      label: t.label,
      color: t.barColor,
      count: tierCountMap[t.key] || 0,
    }));

    const topViewedProducts = Array.from(prodStats.values())
      .sort((a, b) => b.views - a.views || b.addToCarts - a.addToCarts)
      .slice(0, 6);

    return NextResponse.json({
      days,
      summary: {
        totalPageViews,
        uniqueVisitors: allVisitors.size,
        guestViews,
        customerViews,
        uniqueGuests: guestVisitors.size,
        uniqueCustomers: customerVisitors.size,
        productViews,
        addToCarts,
        beginCheckouts,
        purchases,
        conversionRate,
      },
      dailyTraffic: buckets,
      funnel,
      devices: { mobile: mobileCount, desktop: desktopCount },
      topViewedProducts,
      loyaltyBreakdown,
      totalCustomers: customers.length,
    });
  } catch (err) {
    console.error("GET /api/admin/analytics error:", err);
    return NextResponse.json(
      { error: "Không thể tải dữ liệu thống kê" },
      { status: 500 }
    );
  }
}
