import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { LOYALTY_TIERS, resolveCustomerTier } from "@/lib/loyalty";

export const dynamic = "force-dynamic";

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function toVnDateKey(date: Date): string {
  const vn = new Date(date.getTime() + VN_OFFSET_MS);
  const y = vn.getUTCFullYear();
  const m = String(vn.getUTCMonth() + 1).padStart(2, "0");
  const d = String(vn.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function toVnLabel(key: string): string {
  const parts = key.split("-");
  return `${parseInt(parts[2], 10)}/${parseInt(parts[1], 10)}`;
}

function getVnDayAndHour(date: Date): { dayOfWeek: number; hour: number } {
  const vn = new Date(date.getTime() + VN_OFFSET_MS);
  return { dayOfWeek: vn.getUTCDay(), hour: vn.getUTCHours() };
}

function parseVnDayStart(isoDate: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return null;
  // 00:00:00 UTC+7 = previous day 17:00:00 UTC
  return new Date(Date.UTC(y, m - 1, d, 0, 0, 0) - VN_OFFSET_MS);
}

function calcDeltaPct(current: number, previous: number): number | null {
  if (previous === 0) {
    return current > 0 ? 100 : 0;
  }
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export async function GET(request: Request) {
  try {
    const auth = await requireAdminPermission("orders:view");
    if (auth.response) return auth.response;

    const isSuperAdmin = auth.user.role === "ADMIN";
    const { searchParams } = new URL(request.url);
    const fromParam = searchParams.get("from") || "";
    const toParam = searchParams.get("to") || "";

    const now = new Date();
    const todayKey = toVnDateKey(now);
    const todayStartUtc = parseVnDayStart(todayKey)!;

    let start: Date;
    let end: Date;
    let days: number;

    const parsedFrom = parseVnDayStart(fromParam);
    const parsedTo = parseVnDayStart(toParam);
    if (parsedFrom && parsedTo && parsedTo >= parsedFrom) {
      const spanDays = Math.min(
        180,
        Math.max(1, Math.round((parsedTo.getTime() - parsedFrom.getTime()) / DAY_MS) + 1)
      );
      days = spanDays;
      start = parsedFrom;
      end = new Date(parsedFrom.getTime() + spanDays * DAY_MS - 1);
    } else {
      const rawDays = parseInt(searchParams.get("days") || "14", 10);
      days = [7, 14, 30, 90].includes(rawDays) ? rawDays : 14;
      start = new Date(todayStartUtc.getTime() - (days - 1) * DAY_MS);
      end = new Date(todayStartUtc.getTime() + DAY_MS - 1);
    }

    const spanMs = days * DAY_MS;
    const prevStart = new Date(start.getTime() - spanMs);
    const prevEnd = new Date(start.getTime() - 1);
    const last72h = new Date(now.getTime() - 72 * 60 * 60 * 1000);
    const last30d = new Date(now.getTime() - 30 * DAY_MS);

    const [
      currentEvents,
      prevEvents,
      currentOrders,
      prevOrders,
      customers,
      completedOrdersAll,
      recent72hEvents,
      recent72hOrders,
      variants,
      sales30dItems,
      vouchers,
    ] = await Promise.all([
      prisma.analyticsEvent.findMany({
        where: { createdAt: { gte: start, lte: end } },
        select: {
          visitorId: true,
          userId: true,
          visitorType: true,
          eventType: true,
          productCode: true,
          searchQuery: true,
          resultCount: true,
          referrer: true,
          utmSource: true,
          utmCampaign: true,
          value: true,
          deviceType: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
        take: 25000,
      }),
      prisma.analyticsEvent.findMany({
        where: { createdAt: { gte: prevStart, lte: prevEnd } },
        select: {
          visitorId: true,
          userId: true,
          eventType: true,
        },
        orderBy: { createdAt: "desc" },
        take: 25000,
      }),
      prisma.order.findMany({
        where: { createdAt: { gte: start, lte: end } },
        select: {
          id: true,
          userId: true,
          status: true,
          subtotal: true,
          discountAmount: true,
          totalAmount: true,
          voucherCode: true,
          utmSource: true,
          utmCampaign: true,
          createdAt: true,
          items: {
            select: {
              variantId: true,
              sku: true,
              productName: true,
              quantity: true,
              unitPrice: true,
              unitCost: true,
              lineTotal: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 10000,
      }),
      prisma.order.findMany({
        where: { createdAt: { gte: prevStart, lte: prevEnd } },
        select: {
          status: true,
          totalAmount: true,
        },
        take: 10000,
      }),
      prisma.user.findMany({
        where: { role: "CUSTOMER" },
        select: {
          id: true,
          fullName: true,
          shopName: true,
          phone: true,
          zaloPhone: true,
          loyaltyTier: true,
          assignedStaffId: true,
          createdAt: true,
        },
        take: 5000,
      }),
      // Strictly COMPLETED orders aggregated in DB for loyalty & RFM
      prisma.order.groupBy({
        by: ["userId"],
        where: { status: "COMPLETED" },
        _sum: { totalAmount: true },
        _count: { _all: true },
        _min: { createdAt: true },
        _max: { createdAt: true },
      }),
      // Abandoned intent: logged-in customer high-intent events in last 72h
      prisma.analyticsEvent.findMany({
        where: {
          createdAt: { gte: last72h },
          userId: { not: null },
          eventType: { in: ["VIEW_PRODUCT", "ADD_TO_CART", "BEGIN_CHECKOUT"] },
        },
        select: {
          userId: true,
          eventType: true,
          productCode: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
        take: 3000,
      }),
      prisma.order.findMany({
        where: {
          createdAt: { gte: last72h },
          status: { not: "CANCELLED" },
        },
        select: { userId: true, createdAt: true },
      }),
      // Active variants for inventory velocity & dead stock
      prisma.productVariant.findMany({
        where: { isActive: true, product: { isActive: true } },
        select: {
          id: true,
          sku: true,
          variantName: true,
          stockQty: true,
          wholesalePrice: true,
          product: {
            select: { code: true, name: true, createdAt: true },
          },
        },
      }),
      // 30-day non-cancelled order items aggregated in DB for velocity & dead stock
      prisma.orderItem.groupBy({
        by: ["variantId"],
        where: {
          variantId: { not: null },
          order: {
            createdAt: { gte: last30d },
            status: { not: "CANCELLED" },
          },
        },
        _sum: { quantity: true },
      }),
      prisma.voucher.findMany({
        select: {
          code: true,
          title: true,
          discountType: true,
          usedCount: true,
          usageLimit: true,
          isActive: true,
        },
      }),
    ]);

    // 1. Daily traffic & revenue buckets (UTC+7)
    const buckets: Array<{
      key: string;
      label: string;
      guest: number;
      customer: number;
      total: number;
      orders: number;
      revenue: number;
    }> = [];
    for (let i = 0; i < days; i++) {
      const d = new Date(start.getTime() + i * DAY_MS);
      const key = toVnDateKey(d);
      buckets.push({
        key,
        label: toVnLabel(key),
        guest: 0,
        customer: 0,
        total: 0,
        orders: 0,
        revenue: 0,
      });
    }
    const bucketMap = new Map(buckets.map((b) => [b.key, b]));

    // 2. Process current analytics events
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
    let totalSearches = 0;

    const prodStats = new Map<
      string,
      {
        code: string;
        views: number;
        addToCarts: number;
        unitsSold: number;
        revenue: number;
      }
    >();

    const searchMap = new Map<
      string,
      { query: string; count: number; totalResults: number; zeroCount: number }
    >();

    const channelMap = new Map<
      string,
      { source: string; visits: number; orders: number; revenue: number }
    >();

    // 7 days (0=CN..6=T7) x 24 hours
    const heatmapMatrix: number[][] = Array.from({ length: 7 }, () =>
      Array(24).fill(0)
    );

    for (const ev of currentEvents) {
      // Unify visitor identity across client UUID & server-side user:<id> events
      const unifiedVisitor = ev.userId ? `user:${ev.userId}` : ev.visitorId;
      allVisitors.add(unifiedVisitor);
      if (ev.visitorType === "CUSTOMER") {
        customerVisitors.add(unifiedVisitor);
      } else {
        guestVisitors.add(unifiedVisitor);
      }

      if (ev.eventType === "PAGE_VIEW") {
        totalPageViews++;
        if (ev.visitorType === "CUSTOMER") customerViews++;
        else guestViews++;

        if (ev.deviceType === "MOBILE") mobileCount++;
        else desktopCount++;

        const key = toVnDateKey(ev.createdAt);
        const b = bucketMap.get(key);
        if (b) {
          if (ev.visitorType === "CUSTOMER") b.customer++;
          else b.guest++;
          b.total++;
        }

        const { dayOfWeek, hour } = getVnDayAndHour(ev.createdAt);
        heatmapMatrix[dayOfWeek][hour]++;

        const sourceKey =
          ev.utmSource || ev.referrer || "truc-tiep";
        const ch = channelMap.get(sourceKey) || {
          source: sourceKey,
          visits: 0,
          orders: 0,
          revenue: 0,
        };
        ch.visits++;
        channelMap.set(sourceKey, ch);
      } else if (ev.eventType === "VIEW_PRODUCT") {
        productViews++;
        if (ev.productCode) {
          const cur = prodStats.get(ev.productCode) || {
            code: ev.productCode,
            views: 0,
            addToCarts: 0,
            unitsSold: 0,
            revenue: 0,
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
            unitsSold: 0,
            revenue: 0,
          };
          cur.addToCarts++;
          prodStats.set(ev.productCode, cur);
        }
      } else if (ev.eventType === "BEGIN_CHECKOUT") {
        beginCheckouts++;
      } else if (ev.eventType === "PURCHASE") {
        purchases++;
      } else if (ev.eventType === "SEARCH" && ev.searchQuery) {
        totalSearches++;
        const q = ev.searchQuery.trim().toLowerCase();
        const cur = searchMap.get(q) || {
          query: q,
          count: 0,
          totalResults: 0,
          zeroCount: 0,
        };
        cur.count++;
        if (typeof ev.resultCount === "number") {
          cur.totalResults += ev.resultCount;
          if (ev.resultCount === 0) cur.zeroCount++;
        }
        searchMap.set(q, cur);
      }
    }

    // 3. Process current & previous orders (Revenue, AOV, Channels, Voucher ROI, Gross Margin)
    let activeOrderCount = 0;
    let activeRevenue = 0;
    let completedRevenue = 0;
    let ordersWithVoucher = 0;
    let revenueWithVoucher = 0;
    let ordersWithoutVoucher = 0;
    let revenueWithoutVoucher = 0;

    // Gross margin (ADMIN only)
    let marginRevenue = 0;
    let marginCogs = 0;
    let totalLineItems = 0;
    let costedLineItems = 0;

    const voucherStatsMap = new Map<
      string,
      { code: string; uses: number; totalDiscount: number; revenue: number }
    >();

    // Map variantId -> productCode for joining sales into prodStats
    const variantToProductCode = new Map<string, string>();
    const productStockMap = new Map<string, { name: string; stockQty: number }>();
    for (const v of variants) {
      const code = v.product.code || v.sku.split("-")[0];
      variantToProductCode.set(v.id, code);
      const cur = productStockMap.get(code) || {
        name: v.product.name,
        stockQty: 0,
      };
      cur.stockQty += v.stockQty;
      productStockMap.set(code, cur);
    }

    for (const ord of currentOrders) {
      if (ord.status === "CANCELLED") continue;
      activeOrderCount++;
      activeRevenue += ord.totalAmount;
      if (ord.status === "COMPLETED") {
        completedRevenue += ord.totalAmount;
      }

      const key = toVnDateKey(ord.createdAt);
      const b = bucketMap.get(key);
      if (b) {
        b.orders++;
        b.revenue += ord.totalAmount;
      }

      const chKey = ord.utmSource || "truc-tiep";
      const ch = channelMap.get(chKey) || {
        source: chKey,
        visits: 0,
        orders: 0,
        revenue: 0,
      };
      ch.orders++;
      ch.revenue += ord.totalAmount;
      channelMap.set(chKey, ch);

      if (ord.voucherCode) {
        ordersWithVoucher++;
        revenueWithVoucher += ord.totalAmount;
        const vs = voucherStatsMap.get(ord.voucherCode) || {
          code: ord.voucherCode,
          uses: 0,
          totalDiscount: 0,
          revenue: 0,
        };
        vs.uses++;
        vs.totalDiscount += ord.discountAmount;
        vs.revenue += ord.totalAmount;
        voucherStatsMap.set(ord.voucherCode, vs);
      } else {
        ordersWithoutVoucher++;
        revenueWithoutVoucher += ord.totalAmount;
      }

      const orderDiscountRatio =
        ord.subtotal > 0 && ord.discountAmount > 0
          ? Math.min(1, ord.discountAmount / ord.subtotal)
          : 0;

      for (const item of ord.items) {
        const pCode =
          (item.variantId && variantToProductCode.get(item.variantId)) ||
          item.sku.split("-")[0];
        if (pCode) {
          const ps = prodStats.get(pCode) || {
            code: pCode,
            views: 0,
            addToCarts: 0,
            unitsSold: 0,
            revenue: 0,
          };
          ps.unitsSold += item.quantity;
          ps.revenue += item.lineTotal;
          prodStats.set(pCode, ps);
        }

        if (isSuperAdmin) {
          totalLineItems++;
          if (item.unitCost > 0) {
            costedLineItems++;
            // Count only costed items' net revenue (after prorated voucher discount) to avoid 100% margin distortion
            marginRevenue += Math.round(item.lineTotal * (1 - orderDiscountRatio));
            marginCogs += item.unitCost * item.quantity;
          }
        }
      }
    }

    // Previous period comparison
    const prevVisitors = new Set<string>();
    let prevPageViews = 0;
    let prevPurchases = 0;
    for (const ev of prevEvents) {
      prevVisitors.add(ev.userId ? `user:${ev.userId}` : ev.visitorId);
      if (ev.eventType === "PAGE_VIEW") prevPageViews++;
      else if (ev.eventType === "PURCHASE") prevPurchases++;
    }
    let prevActiveOrders = 0;
    let prevActiveRevenue = 0;
    for (const ord of prevOrders) {
      if (ord.status === "CANCELLED") continue;
      prevActiveOrders++;
      prevActiveRevenue += ord.totalAmount;
    }

    const newCustomersCurrent = customers.filter(
      (c) => c.createdAt >= start && c.createdAt <= end
    ).length;
    const newCustomersPrev = customers.filter(
      (c) => c.createdAt >= prevStart && c.createdAt <= prevEnd
    ).length;

    const currentAov =
      activeOrderCount > 0 ? Math.round(activeRevenue / activeOrderCount) : 0;
    const prevAov =
      prevActiveOrders > 0 ? Math.round(prevActiveRevenue / prevActiveOrders) : 0;

    const effectivePurchases = Math.max(purchases, activeOrderCount);
    const prevEffectivePurchases = Math.max(prevPurchases, prevActiveOrders);
    const conversionRate =
      allVisitors.size > 0
        ? Math.round((effectivePurchases / allVisitors.size) * 1000) / 10
        : 0;
    const prevConversionRate =
      prevVisitors.size > 0
        ? Math.round((prevEffectivePurchases / prevVisitors.size) * 1000) / 10
        : 0;

    // 4. Peak hour finder
    let peakDay = 1;
    let peakHour = 10;
    let peakCount = 0;
    for (let d = 0; d < 7; d++) {
      for (let h = 0; h < 24; h++) {
        if (heatmapMatrix[d][h] > peakCount) {
          peakCount = heatmapMatrix[d][h];
          peakDay = d;
          peakHour = h;
        }
      }
    }

    // 5. 3-Action SKU Conversion Matrix
    const enrichedProducts = Array.from(prodStats.values()).map((p) => {
      const info = productStockMap.get(p.code);
      const convPct =
        p.views > 0
          ? Math.round(((p.unitsSold > 0 ? Math.min(p.views, p.unitsSold) : 0) / p.views) * 1000) / 10
          : 0;
      return {
        ...p,
        name: info?.name || p.code,
        stockQty: info?.stockQty ?? 0,
        conversionPct: convPct,
      };
    });

    const topViewedProducts = [...enrichedProducts]
      .sort((a, b) => b.views + b.addToCarts * 2 - (a.views + a.addToCarts * 2))
      .slice(0, 8);

    const highViewLowConvert = enrichedProducts
      .filter((p) => p.views >= 3 && p.unitsSold === 0)
      .sort((a, b) => b.views - a.views)
      .slice(0, 8);

    const highDemandLowStock = enrichedProducts
      .filter((p) => (p.views >= 2 || p.addToCarts >= 1) && p.stockQty <= 10)
      .sort((a, b) => b.addToCarts * 3 + b.views - (a.addToCarts * 3 + a.views))
      .slice(0, 8);

    const topConverters = enrichedProducts
      .filter((p) => p.unitsSold > 0)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 8);

    // 6. Search Intelligence
    const searchList = Array.from(searchMap.values()).map((s) => ({
      query: s.query,
      count: s.count,
      avgResults: s.count > 0 ? Math.round(s.totalResults / s.count) : 0,
      zeroCount: s.zeroCount,
    }));
    const topSearches = [...searchList]
      .sort((a, b) => b.count - a.count)
      .slice(0, 12);
    const zeroResultSearches = searchList
      .filter((s) => s.zeroCount > 0)
      .sort((a, b) => b.zeroCount - a.zeroCount)
      .slice(0, 12);

    // 7. Abandoned Intent Radar (72h) — only exclude if user placed an order AFTER their latest intent event
    const lastOrder72hByUser = new Map<string, Date>();
    for (const o of recent72hOrders) {
      if (!o.userId) continue;
      const prev = lastOrder72hByUser.get(o.userId);
      if (!prev || o.createdAt > prev) {
        lastOrder72hByUser.set(o.userId, o.createdAt);
      }
    }
    const customerById = new Map(customers.map((c) => [c.id, c]));
    const intentMap = new Map<
      string,
      {
        userId: string;
        fullName: string;
        shopName: string;
        phone: string;
        zaloPhone: string;
        views: number;
        carts: number;
        checkouts: number;
        productCodes: Set<string>;
        lastActiveAt: Date;
      }
    >();
    for (const ev of recent72hEvents) {
      if (!ev.userId) continue;
      const lastOrdAt = lastOrder72hByUser.get(ev.userId);
      if (lastOrdAt && lastOrdAt >= ev.createdAt) continue;
      const cust = customerById.get(ev.userId);
      if (!cust) continue;
      const entry = intentMap.get(ev.userId) || {
        userId: cust.id,
        fullName: cust.fullName,
        shopName: cust.shopName,
        phone: cust.phone,
        zaloPhone: cust.zaloPhone || cust.phone,
        views: 0,
        carts: 0,
        checkouts: 0,
        productCodes: new Set<string>(),
        lastActiveAt: ev.createdAt,
      };
      if (ev.eventType === "VIEW_PRODUCT") entry.views++;
      else if (ev.eventType === "ADD_TO_CART") entry.carts++;
      else if (ev.eventType === "BEGIN_CHECKOUT") entry.checkouts++;
      if (ev.productCode) entry.productCodes.add(ev.productCode);
      if (ev.createdAt > entry.lastActiveAt) entry.lastActiveAt = ev.createdAt;
      intentMap.set(ev.userId, entry);
    }
    const abandonedIntent = Array.from(intentMap.values())
      .map((e) => ({
        userId: e.userId,
        fullName: e.fullName,
        shopName: e.shopName,
        phone: e.phone,
        zaloPhone: e.zaloPhone,
        views: e.views,
        carts: e.carts,
        checkouts: e.checkouts,
        productCodes: Array.from(e.productCodes).slice(0, 5),
        lastActiveAt: e.lastActiveAt.toISOString(),
        intentScore: e.checkouts * 10 + e.carts * 4 + e.views,
      }))
      .sort((a, b) => b.intentScore - a.intentScore)
      .slice(0, 15);

    // 8. Loyalty & RFM + Churn Radar (COMPLETED orders only, pre-aggregated by DB)
    const userCompletedMap = new Map<
      string,
      { spend: number; count: number; lastOrderAt: Date; firstOrderAt: Date }
    >();
    for (const row of completedOrdersAll) {
      if (!row.userId || !row._max.createdAt || !row._min.createdAt) continue;
      userCompletedMap.set(row.userId, {
        spend: row._sum.totalAmount || 0,
        count: row._count._all,
        lastOrderAt: row._max.createdAt,
        firstOrderAt: row._min.createdAt,
      });
    }

    const tierCounts: Record<string, number> = {};
    for (const t of LOYALTY_TIERS) tierCounts[t.key] = 0;

    const rfmCounts = {
      VIP: 0,
      LOYAL: 0,
      POTENTIAL: 0,
      AT_RISK: 0,
      NEW: 0,
    };
    const churnRiskCustomers: Array<{
      id: string;
      fullName: string;
      shopName: string;
      phone: string;
      zaloPhone: string;
      completedOrders: number;
      totalSpend: number;
      daysSinceLastOrder: number;
    }> = [];

    let repeatBuyers = 0;
    let totalBuyers = 0;

    for (const c of customers) {
      const stat = userCompletedMap.get(c.id);
      const spend = stat?.spend || 0;
      const { meta: tier } = resolveCustomerTier(c.loyaltyTier, spend);
      tierCounts[tier.key] = (tierCounts[tier.key] || 0) + 1;

      if (!stat || stat.count === 0) {
        rfmCounts.NEW++;
        continue;
      }
      totalBuyers++;
      if (stat.count >= 2) repeatBuyers++;

      const daysSince = Math.floor(
        (now.getTime() - stat.lastOrderAt.getTime()) / DAY_MS
      );
      if (daysSince > 21) {
        rfmCounts.AT_RISK++;
        churnRiskCustomers.push({
          id: c.id,
          fullName: c.fullName,
          shopName: c.shopName,
          phone: c.phone,
          zaloPhone: c.zaloPhone || c.phone,
          completedOrders: stat.count,
          totalSpend: stat.spend,
          daysSinceLastOrder: daysSince,
        });
      } else if (stat.spend >= 30_000_000 || stat.count >= 5) {
        rfmCounts.VIP++;
      } else if (stat.count >= 2) {
        rfmCounts.LOYAL++;
      } else {
        rfmCounts.POTENTIAL++;
      }
    }

    churnRiskCustomers.sort((a, b) => b.totalSpend - a.totalSpend);

    // Returning vs New revenue in current window
    let returningRevenue = 0;
    let newCustomerRevenue = 0;
    for (const ord of currentOrders) {
      if (ord.status === "CANCELLED") continue;
      const stat = ord.userId ? userCompletedMap.get(ord.userId) : undefined;
      if (stat && stat.firstOrderAt < start) {
        returningRevenue += ord.totalAmount;
      } else {
        newCustomerRevenue += ord.totalAmount;
      }
    }

    const retentionRate =
      totalBuyers > 0 ? Math.round((repeatBuyers / totalBuyers) * 1000) / 10 : 0;

    // 9. Inventory Velocity & Dead Stock (30d window, pre-aggregated by DB)
    const sold30dByVariant = new Map<string, number>();
    for (const item of sales30dItems) {
      if (!item.variantId) continue;
      sold30dByVariant.set(item.variantId, item._sum.quantity || 0);
    }

    const lowCoverSkus: Array<{
      variantId: string;
      sku: string;
      productCode: string;
      productName: string;
      variantName: string;
      stockQty: number;
      sold30d: number;
      dailyVelocity: number;
      daysOfCover: number;
    }> = [];

    const deadStockList: Array<{
      variantId: string;
      sku: string;
      productCode: string;
      productName: string;
      variantName: string;
      stockQty: number;
      wholesalePrice: number;
      stockValue: number;
    }> = [];

    let deadStockValue = 0;
    let deadStockCount = 0;

    for (const v of variants) {
      const sold30 = sold30dByVariant.get(v.id) || 0;
      if (sold30 > 0) {
        const velocity = sold30 / 30;
        const daysOfCover =
          velocity > 0 ? Math.round((v.stockQty / velocity) * 10) / 10 : 999;
        if (daysOfCover <= 14) {
          lowCoverSkus.push({
            variantId: v.id,
            sku: v.sku,
            productCode: v.product.code,
            productName: v.product.name,
            variantName: v.variantName,
            stockQty: v.stockQty,
            sold30d: sold30,
            dailyVelocity: Math.round(velocity * 100) / 100,
            daysOfCover,
          });
        }
      } else if (v.stockQty > 0 && v.product.createdAt <= last30d) {
        const val = v.stockQty * v.wholesalePrice;
        deadStockCount++;
        deadStockValue += val;
        deadStockList.push({
          variantId: v.id,
          sku: v.sku,
          productCode: v.product.code,
          productName: v.product.name,
          variantName: v.variantName,
          stockQty: v.stockQty,
          wholesalePrice: v.wholesalePrice,
          stockValue: val,
        });
      }
    }

    lowCoverSkus.sort((a, b) => a.daysOfCover - b.daysOfCover);
    deadStockList.sort((a, b) => b.stockValue - a.stockValue);

    // 10. Voucher ROI
    const voucherRoiList = vouchers.map((v) => {
      const st = voucherStatsMap.get(v.code);
      return {
        code: v.code,
        title: v.title,
        discountType: v.discountType,
        isActive: v.isActive,
        totalUsedAllTime: v.usedCount,
        usageLimit: v.usageLimit,
        periodUses: st?.uses || 0,
        periodDiscount: st?.totalDiscount || 0,
        periodRevenue: st?.revenue || 0,
      };
    });
    voucherRoiList.sort((a, b) => b.periodRevenue - a.periodRevenue || b.totalUsedAllTime - a.totalUsedAllTime);

    const aovWithVoucher =
      ordersWithVoucher > 0
        ? Math.round(revenueWithVoucher / ordersWithVoucher)
        : 0;
    const aovWithoutVoucher =
      ordersWithoutVoucher > 0
        ? Math.round(revenueWithoutVoucher / ordersWithoutVoucher)
        : 0;

    // 11. Funnel
    const funnelBase = Math.max(1, totalPageViews);
    const funnel = [
      {
        key: "PAGE_VIEW",
        label: "Truy cập trang",
        count: totalPageViews,
        pct: 100,
      },
      {
        key: "VIEW_PRODUCT",
        label: "Xem chi tiết SP",
        count: productViews,
        pct: Math.min(100, Math.round((productViews / funnelBase) * 1000) / 10),
      },
      {
        key: "ADD_TO_CART",
        label: "Thêm vào giỏ sỉ",
        count: addToCarts,
        pct: Math.min(100, Math.round((addToCarts / funnelBase) * 1000) / 10),
      },
      {
        key: "BEGIN_CHECKOUT",
        label: "Mở trang chốt đơn",
        count: beginCheckouts,
        pct: Math.min(100, Math.round((beginCheckouts / funnelBase) * 1000) / 10),
      },
      {
        key: "PURCHASE",
        label: "Đặt hàng thành công",
        count: effectivePurchases,
        pct: Math.min(
          100,
          Math.round((effectivePurchases / funnelBase) * 1000) / 10
        ),
      },
    ];

    const loyaltyBreakdown = LOYALTY_TIERS.map((t) => ({
      key: t.key,
      label: t.label,
      color: t.badgeClass,
      count: tierCounts[t.key] || 0,
    }));

    const channels = Array.from(channelMap.values())
      .sort((a, b) => b.revenue - a.revenue || b.visits - a.visits)
      .slice(0, 10);

    const margin = isSuperAdmin
      ? {
          totalRevenue: marginRevenue,
          totalCogs: marginCogs,
          grossProfit: marginRevenue - marginCogs,
          marginPct:
            marginRevenue > 0
              ? Math.round(((marginRevenue - marginCogs) / marginRevenue) * 1000) / 10
              : 0,
          costCoveragePct:
            totalLineItems > 0
              ? Math.round((costedLineItems / totalLineItems) * 1000) / 10
              : 0,
        }
      : null;

    return NextResponse.json(
      {
        days,
        range: {
          from: toVnDateKey(start),
          to: toVnDateKey(end),
          prevFrom: toVnDateKey(prevStart),
          prevTo: toVnDateKey(prevEnd),
        },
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
          purchases: effectivePurchases,
          conversionRate,
          activeRevenue,
          completedRevenue,
          activeOrderCount,
          aov: currentAov,
          newCustomers: newCustomersCurrent,
        },
        deltas: {
          pageViewsPct: calcDeltaPct(totalPageViews, prevPageViews),
          uniqueVisitorsPct: calcDeltaPct(allVisitors.size, prevVisitors.size),
          revenuePct: calcDeltaPct(activeRevenue, prevActiveRevenue),
          ordersPct: calcDeltaPct(activeOrderCount, prevActiveOrders),
          aovPct: calcDeltaPct(currentAov, prevAov),
          conversionDelta:
            Math.round((conversionRate - prevConversionRate) * 10) / 10,
          newCustomersPct: calcDeltaPct(newCustomersCurrent, newCustomersPrev),
        },
        dailyTraffic: buckets,
        funnel,
        devices: {
          mobile: mobileCount,
          desktop: desktopCount,
        },
        topViewedProducts,
        skuActions: {
          highViewLowConvert,
          highDemandLowStock,
          topConverters,
        },
        searchIntelligence: {
          totalSearches,
          topSearches,
          zeroResultSearches,
        },
        channels,
        heatmap: {
          days: ["CN", "T2", "T3", "T4", "T5", "T6", "T7"],
          matrix: heatmapMatrix,
          peakDay,
          peakHour,
          peakCount,
        },
        abandonedIntent,
        rfm: {
          segments: [
            { key: "VIP", label: "VIP / Chủ lực", count: rfmCounts.VIP },
            { key: "LOYAL", label: "Mua đều", count: rfmCounts.LOYAL },
            { key: "POTENTIAL", label: "Tiềm năng", count: rfmCounts.POTENTIAL },
            { key: "AT_RISK", label: "Nguy cơ rời bỏ (>21 ngày)", count: rfmCounts.AT_RISK },
            { key: "NEW", label: "Chưa phát sinh đơn", count: rfmCounts.NEW },
          ],
          churnRiskCustomers: churnRiskCustomers.slice(0, 15),
          retentionRate,
          returningRevenue,
          newCustomerRevenue,
        },
        inventoryBi: {
          totalActiveSkus: variants.length,
          lowCoverSkus: lowCoverSkus.slice(0, 15),
          deadStockCount,
          deadStockValue,
          deadStockSkus: deadStockList.slice(0, 15),
        },
        voucherRoi: {
          vouchers: voucherRoiList.slice(0, 15),
          aovWithVoucher,
          aovWithoutVoucher,
          ordersWithVoucher,
          ordersWithoutVoucher,
        },
        margin,
        loyaltyBreakdown,
        totalCustomers: customers.length,
      },
      {
        headers: { "Cache-Control": "private, no-store" },
      }
    );
  } catch (err) {
    console.error("GET /api/admin/analytics error:", err);
    return NextResponse.json(
      { error: "Không tải được dữ liệu thống kê" },
      { status: 500 }
    );
  }
}
