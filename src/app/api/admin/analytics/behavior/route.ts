import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { buildOwnedScopeWhere } from "@/lib/admin-scope";
import {
  classifyAccountIntent,
  describeEventVi,
  formatDeviceShortVi,
  getCountryMeta,
} from "@/lib/analytics-labels";
import { parseUserAgent } from "@/lib/security";

export const dynamic = "force-dynamic";

const RANGE_DAYS: Record<string, number> = {
  today: 1,
  "7d": 7,
  "30d": 30,
  "90d": 90,
};

interface CachedIpGeo {
  lat: number;
  lng: number;
  city: string;
  countryCode: string;
  expiresAt: number;
}
const ipGeoCache = new Map<string, CachedIpGeo>();

function isPublicIp(ip: string): boolean {
  if (!ip || ip === "—" || ip === "127.0.0.1" || ip === "::1") return false;
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|fe80:|fc00:|fd00:)/i.test(ip)) {
    return false;
  }
  return true;
}

async function resolveIpBatch(ips: string[]): Promise<void> {
  const nowMs = Date.now();
  const toLookup = ips
    .filter((ip) => {
      if (!isPublicIp(ip)) return false;
      const hit = ipGeoCache.get(ip);
      return !hit || hit.expiresAt < nowMs;
    })
    .slice(0, 60);

  if (toLookup.length === 0) return;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(
      "http://ip-api.com/batch?fields=status,query,countryCode,city,lat,lon",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(toLookup.map((query) => ({ query }))),
        signal: controller.signal,
      }
    );
    clearTimeout(timer);
    if (!res.ok) return;
    const rows = (await res.json()) as Array<{
      status?: string;
      query?: string;
      countryCode?: string;
      city?: string;
      lat?: number;
      lon?: number;
    }>;
    if (!Array.isArray(rows)) return;
    for (const r of rows) {
      if (
        r.status === "success" &&
        r.query &&
        typeof r.lat === "number" &&
        typeof r.lon === "number"
      ) {
        ipGeoCache.set(r.query, {
          lat: r.lat,
          lng: r.lon,
          city: r.city || "",
          countryCode: (r.countryCode || "VN").toUpperCase(),
          expiresAt: nowMs + 24 * 3600_000,
        });
      }
    }
  } catch {
    // non-fatal fallback to country centroid
  }
}

export async function GET(req: NextRequest) {
  const auth = await requireAdminPermission("orders:view");
  if (auth.response) return auth.response;

  const { searchParams } = new URL(req.url);
  const rangeKey = searchParams.get("range") || "7d";
  const days = RANGE_DAYS[rangeKey] ?? 7;

  const now = new Date();
  const since =
    rangeKey === "today"
      ? new Date(now.getFullYear(), now.getMonth(), now.getDate())
      : new Date(now.getTime() - days * 86400_000);
  const prevSince = new Date(since.getTime() - (now.getTime() - since.getTime()));
  const onlineCutoff = new Date(now.getTime() - 5 * 60_000);
  const recentCutoff = new Date(now.getTime() - 30 * 60_000);

  // Scope visible customer/dropship user IDs for multi-admin isolation
  const ownedScope = buildOwnedScopeWhere(auth.user);
  const scopedUsers = await prisma.user.findMany({
    where: {
      role: { in: ["CUSTOMER", "DROPSHIP"] },
      ...ownedScope,
    },
    select: {
      id: true,
      fullName: true,
      shopName: true,
      phone: true,
      role: true,
      lastLoginAt: true,
      ownerAdmin: { select: { fullName: true } },
    },
  });

  const userMap = new Map(scopedUsers.map((u) => [u.id, u]));
  const scopedUserIds = scopedUsers.map((u) => u.id);
  const isBranchScoped = Object.keys(ownedScope).length > 0;

  // Fetch behavioral events + previous period visit count + fallback LOGIN_SUCCESS audit logs
  const [events, prevVisitsCount, loginAudits] = await Promise.all([
    prisma.analyticsEvent.findMany({
      where: {
        createdAt: { gte: since },
        visitorType: { not: "STAFF" },
        ...(isBranchScoped
          ? {
              OR: [
                { userId: null },
                ...(scopedUserIds.length > 0
                  ? [{ userId: { in: scopedUserIds } }]
                  : []),
              ],
            }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 6000,
    }),
    prisma.analyticsEvent.count({
      where: {
        createdAt: { gte: prevSince, lt: since },
        eventType: "PAGE_VIEW",
        visitorType: { not: "STAFF" },
      },
    }),
    prisma.auditLog.findMany({
      where: {
        action: "LOGIN_SUCCESS",
        createdAt: { gte: since },
        ...(scopedUserIds.length > 0
          ? { actorUserId: { in: scopedUserIds } }
          : { actorUserId: "__none__" }),
      },
      orderBy: { createdAt: "desc" },
      take: 1000,
    }),
  ]);

  // Merge legacy AuditLog LOGIN_SUCCESS events that don't have a matching AnalyticsEvent LOGIN within 5s
  const existingLoginKeys = new Set(
    events
      .filter((e) => e.eventType === "LOGIN" && e.userId)
      .map((e) => `${e.userId}:${Math.floor(e.createdAt.getTime() / 5000)}`)
  );

  type UnifiedEvent = {
    id: string;
    visitorId: string;
    userId: string | null;
    visitorType: string;
    eventType: string;
    path: string;
    productCode: string | null;
    sku: string | null;
    searchQuery: string;
    value: number;
    deviceType: string;
    ipAddress: string;
    countryCode: string;
    city: string;
    lat: number | null;
    lng: number | null;
    browser: string;
    os: string;
    targetName: string;
    createdAt: Date;
  };

  const unified: UnifiedEvent[] = events.map((e) => ({
    id: e.id,
    visitorId: e.visitorId,
    userId: e.userId,
    visitorType: e.visitorType,
    eventType: e.eventType,
    path: e.path,
    productCode: e.productCode,
    sku: e.sku,
    searchQuery: e.searchQuery,
    value: e.value,
    deviceType: e.deviceType,
    ipAddress: e.ipAddress,
    countryCode: e.countryCode,
    city: e.city,
    lat: e.lat ?? null,
    lng: e.lng ?? null,
    browser: e.browser,
    os: e.os,
    targetName: e.targetName,
    createdAt: e.createdAt,
  }));

  for (const a of loginAudits) {
    if (!a.actorUserId) continue;
    const key = `${a.actorUserId}:${Math.floor(a.createdAt.getTime() / 5000)}`;
    if (existingLoginKeys.has(key)) continue;
    const ua = parseUserAgent(a.userAgent);
    const u = userMap.get(a.actorUserId);
    unified.push({
      id: `audit-${a.id}`,
      visitorId: `user:${a.actorUserId}`,
      userId: a.actorUserId,
      visitorType: u?.role === "DROPSHIP" ? "DROPSHIP" : "CUSTOMER",
      eventType: "LOGIN",
      path: "/login",
      productCode: null,
      sku: null,
      searchQuery: "",
      value: 0,
      deviceType: ua.deviceType,
      ipAddress: a.ipAddress || "",
      countryCode: "VN",
      city: "",
      lat: null,
      lng: null,
      browser: ua.browser,
      os: ua.os,
      targetName: u?.shopName || u?.fullName || "",
      createdAt: a.createdAt,
    });
  }

  unified.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  // 1. Live Radar (latest activity per unique user or visitor)
  const liveSeen = new Set<string>();
  const liveRadar: Array<{
    key: string;
    userId: string | null;
    shopName: string;
    fullName: string;
    phone: string;
    role: string;
    isOnline: boolean;
    isRecent: boolean;
    eventType: string;
    actionTextVi: string;
    path: string;
    ipAddress: string;
    countryCode: string;
    city: string;
    deviceLabel: string;
    createdAt: string;
  }> = [];

  const onlineUserSet = new Set<string>();
  const onlineGuestSet = new Set<string>();

  for (const ev of unified) {
    const entityKey = ev.userId ? `u:${ev.userId}` : `v:${ev.visitorId}`;
    const isOnline = ev.createdAt >= onlineCutoff;
    if (isOnline) {
      if (ev.userId) onlineUserSet.add(ev.userId);
      else onlineGuestSet.add(ev.visitorId);
    }

    if (!liveSeen.has(entityKey) && liveRadar.length < 40) {
      liveSeen.add(entityKey);
      const u = ev.userId ? userMap.get(ev.userId) : null;
      liveRadar.push({
        key: entityKey,
        userId: ev.userId,
        shopName: u?.shopName || (ev.userId ? "Tài khoản đại lý" : "Khách vãng lai"),
        fullName: u?.fullName || "",
        phone: u?.phone || "",
        role: u?.role || "GUEST",
        isOnline,
        isRecent: ev.createdAt >= recentCutoff,
        eventType: ev.eventType,
        actionTextVi: describeEventVi(ev),
        path: ev.path,
        ipAddress: ev.ipAddress || "—",
        countryCode: ev.countryCode || "VN",
        city: ev.city || "",
        deviceLabel: formatDeviceShortVi(ev.deviceType, ev.os, ev.browser),
        createdAt: ev.createdAt.toISOString(),
      });
    }
  }

  // 2. Country Traffic for 3D Globe
  const countryMap = new Map<
    string,
    { visits: number; visitors: Set<string>; orders: number }
  >();
  for (const ev of unified) {
    const cc = (ev.countryCode || "VN").toUpperCase();
    const cur = countryMap.get(cc) || {
      visits: 0,
      visitors: new Set<string>(),
      orders: 0,
    };
    if (ev.eventType === "PAGE_VIEW" || ev.eventType === "LOGIN") {
      cur.visits += 1;
    } else if (cur.visits === 0) {
      cur.visits += 1;
    }
    cur.visitors.add(ev.userId || ev.visitorId);
    if (ev.eventType === "PURCHASE" || ev.eventType === "DROPSHIP_ORDER") {
      cur.orders += 1;
    }
    countryMap.set(cc, cur);
  }
  const countries = Array.from(countryMap.entries())
    .map(([countryCode, v]) => {
      const meta = getCountryMeta(countryCode);
      return {
        countryCode: meta.code,
        flag: meta.flag,
        nameVi: meta.nameVi,
        lat: meta.lat,
        lng: meta.lng,
        visits: v.visits,
        uniqueUsers: v.visitors.size,
        orders: v.orders,
      };
    })
    .sort((a, b) => b.visits - a.visits);

  // 3. Funnel, Daily Trend & 7x24 Heatmap
  let totalVisits = 0;
  let totalLogins = 0;
  let productViews = 0;
  let addToCartCount = 0;
  let beginCheckoutCount = 0;
  let ordersCount = 0;

  const dailyMap = new Map<
    string,
    {
      date: string;
      visits: number;
      logins: number;
      addToCart: number;
      beginCheckout: number;
      orders: number;
    }
  >();

  // Pre-seed dates so chart has zero-filled continuous axis
  const numChartDays = Math.min(days, 30);
  for (let i = numChartDays - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400_000);
    const vnDate = new Date(d.getTime() + 7 * 3600_000);
    const isoDay = vnDate.toISOString().slice(0, 10);
    dailyMap.set(isoDay, {
      date: isoDay,
      visits: 0,
      logins: 0,
      addToCart: 0,
      beginCheckout: 0,
      orders: 0,
    });
  }

  // Heatmap [hour(0-23)][dayOfWeek(0=Mon..6=Sun)]
  const heatGrid: number[][] = Array.from({ length: 7 }, () =>
    Array.from({ length: 24 }, () => 0)
  );

  // Account Frequency & Intent Map
  const acctMap = new Map<
    string,
    {
      userId: string;
      visits: number;
      logins: number;
      daysSet: Set<string>;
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
    }
  >();

  for (const ev of unified) {
    const vnTime = new Date(ev.createdAt.getTime() + 7 * 3600_000);
    const isoDay = vnTime.toISOString().slice(0, 10);
    const hr = vnTime.getUTCHours();
    const jsDay = vnTime.getUTCDay(); // 0=Sun..6=Sat
    const monDay = jsDay === 0 ? 6 : jsDay - 1; // 0=Mon..6=Sun
    heatGrid[monDay][hr] += 1;

    const bucket = dailyMap.get(isoDay);

    if (ev.eventType === "PAGE_VIEW") {
      totalVisits += 1;
      if (bucket) bucket.visits += 1;
    } else if (ev.eventType === "LOGIN") {
      totalLogins += 1;
      if (bucket) bucket.logins += 1;
    } else if (ev.eventType === "VIEW_PRODUCT") {
      productViews += 1;
    } else if (ev.eventType === "ADD_TO_CART") {
      addToCartCount += 1;
      if (bucket) bucket.addToCart += 1;
    } else if (ev.eventType === "BEGIN_CHECKOUT") {
      beginCheckoutCount += 1;
      if (bucket) bucket.beginCheckout += 1;
    } else if (ev.eventType === "PURCHASE" || ev.eventType === "DROPSHIP_ORDER") {
      ordersCount += 1;
      if (bucket) bucket.orders += 1;
    }

    if (ev.userId && userMap.has(ev.userId)) {
      let row = acctMap.get(ev.userId);
      if (!row) {
        row = {
          userId: ev.userId,
          visits: 0,
          logins: 0,
          daysSet: new Set<string>(),
          productViews: 0,
          addToCart: 0,
          beginCheckout: 0,
          orders: 0,
          lastIp: ev.ipAddress || "",
          lastCountry: ev.countryCode || "VN",
          lastCity: ev.city || "",
          lastDevice: formatDeviceShortVi(ev.deviceType, ev.os, ev.browser),
          lastActionVi: describeEventVi(ev),
          lastSeenAt: ev.createdAt.toISOString(),
        };
        acctMap.set(ev.userId, row);
      }
      row.daysSet.add(isoDay);
      if (!row.lastIp && ev.ipAddress) row.lastIp = ev.ipAddress;
      if (!row.lastCity && ev.city) row.lastCity = ev.city;
      if (ev.eventType === "PAGE_VIEW") row.visits += 1;
      else if (ev.eventType === "LOGIN") row.logins += 1;
      else if (ev.eventType === "VIEW_PRODUCT") row.productViews += 1;
      else if (ev.eventType === "ADD_TO_CART") row.addToCart += 1;
      else if (ev.eventType === "BEGIN_CHECKOUT") row.beginCheckout += 1;
      else if (ev.eventType === "PURCHASE" || ev.eventType === "DROPSHIP_ORDER") {
        row.orders += 1;
      }
    }
  }

  // Find peak hour for insight badge
  const DAY_NAMES = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"];
  let peakVal = 0;
  let peakLabel = "Chưa đủ dữ liệu";
  const heatmapData: Array<[number, number, number]> = [];
  for (let d = 0; d < 7; d++) {
    for (let h = 0; h < 24; h++) {
      const val = heatGrid[d][h];
      heatmapData.push([h, d, val]);
      if (val > peakVal) {
        peakVal = val;
        peakLabel = `${DAY_NAMES[d]} · ${String(h).padStart(2, "0")}:00–${String(
          (h + 1) % 24
        ).padStart(2, "0")}:00 (${val} thao tác)`;
      }
    }
  }

  const accountLeaderboard = Array.from(acctMap.values())
    .map((r) => {
      const u = userMap.get(r.userId)!;
      const activeDays = r.daysSet.size;
      const intent = classifyAccountIntent({
        visits: r.visits + r.logins,
        activeDays,
        addToCart: r.addToCart,
        beginCheckout: r.beginCheckout,
        orders: r.orders,
      });
      return {
        userId: r.userId,
        shopName: u.shopName || u.fullName,
        fullName: u.fullName,
        phone: u.phone,
        role: u.role,
        ownerAdminTag: u.ownerAdmin?.fullName || "",
        visits: r.visits,
        logins: r.logins,
        activeDays,
        productViews: r.productViews,
        addToCart: r.addToCart,
        beginCheckout: r.beginCheckout,
        orders: r.orders,
        lastIp: r.lastIp || "—",
        lastCountry: r.lastCountry || "VN",
        lastCity: r.lastCity || "",
        lastDevice: r.lastDevice,
        lastActionVi: r.lastActionVi,
        lastSeenAt: r.lastSeenAt,
        intent,
      };
    })
    .sort(
      (a, b) =>
        b.beginCheckout * 5 +
        b.addToCart * 3 +
        b.visits +
        b.logins * 2 -
        (a.beginCheckout * 5 + a.addToCart * 3 + a.visits + a.logins * 2)
    );

  const funnel = [
    { key: "PAGE_VIEW", label: "Truy cập web", value: totalVisits },
    { key: "LOGIN", label: "Đăng nhập tài khoản", value: totalLogins },
    { key: "VIEW_PRODUCT", label: "Xem chi tiết SP", value: productViews },
    { key: "ADD_TO_CART", label: "Thêm vào giỏ hàng", value: addToCartCount },
    { key: "BEGIN_CHECKOUT", label: "Bấm thanh toán", value: beginCheckoutCount },
    { key: "PURCHASE", label: "Đặt đơn thành công", value: ordersCount },
  ];

  const visitsDeltaPct =
    prevVisitsCount > 0
      ? Math.round(((totalVisits - prevVisitsCount) / prevVisitsCount) * 1000) / 10
      : null;

  const conversionRate =
    beginCheckoutCount > 0
      ? Math.min(100, Math.round((ordersCount / beginCheckoutCount) * 1000) / 10)
      : addToCartCount > 0
        ? Math.min(100, Math.round((ordersCount / addToCartCount) * 1000) / 10)
        : 0;

  const recentEvents = unified.slice(0, 100).map((ev) => {
    const u = ev.userId ? userMap.get(ev.userId) : null;
    return {
      id: ev.id,
      userId: ev.userId,
      shopName: u?.shopName || (ev.userId ? "Đại lý" : "Khách vãng lai"),
      phone: u?.phone || "",
      role: u?.role || "GUEST",
      eventType: ev.eventType,
      actionTextVi: describeEventVi(ev),
      path: ev.path,
      ipAddress: ev.ipAddress || "—",
      countryCode: ev.countryCode || "VN",
      city: ev.city || "",
      deviceLabel: formatDeviceShortVi(ev.deviceType, ev.os, ev.browser),
      value: ev.value,
      createdAt: ev.createdAt.toISOString(),
    };
  });

  // 2B. Per-IP Exact Geolocation Pins (for individual IP markers on 3D Satellite Map)
  const ipAggMap = new Map<
    string,
    {
      ipAddress: string;
      countryCode: string;
      city: string;
      lat: number | null;
      lng: number | null;
      visits: number;
      orders: number;
      isOnline: boolean;
      userId: string | null;
      shopName: string;
      phone: string;
      role: string;
      lastActionVi: string;
      lastDevice: string;
      lastSeenAt: string;
    }
  >();

  for (const ev of unified) {
    const ip = (ev.ipAddress || "").trim();
    if (!isPublicIp(ip)) continue;
    let entry = ipAggMap.get(ip);
    const u = ev.userId ? userMap.get(ev.userId) : null;
    if (!entry) {
      entry = {
        ipAddress: ip,
        countryCode: (ev.countryCode || "VN").toUpperCase(),
        city: ev.city || "",
        lat: ev.lat,
        lng: ev.lng,
        visits: 0,
        orders: 0,
        isOnline: ev.createdAt >= onlineCutoff,
        userId: ev.userId,
        shopName: u?.shopName || (ev.userId ? "Đại lý" : "Khách vãng lai"),
        phone: u?.phone || "",
        role: u?.role || "GUEST",
        lastActionVi: describeEventVi(ev),
        lastDevice: formatDeviceShortVi(ev.deviceType, ev.os, ev.browser),
        lastSeenAt: ev.createdAt.toISOString(),
      };
      ipAggMap.set(ip, entry);
    }
    entry.visits += 1;
    if (ev.eventType === "PURCHASE" || ev.eventType === "DROPSHIP_ORDER") {
      entry.orders += 1;
    }
    if (entry.lat === null && ev.lat !== null) entry.lat = ev.lat;
    if (entry.lng === null && ev.lng !== null) entry.lng = ev.lng;
    if (!entry.city && ev.city) entry.city = ev.city;
    if (!entry.userId && ev.userId && u) {
      entry.userId = ev.userId;
      entry.shopName = u.shopName || u.fullName;
      entry.phone = u.phone;
      entry.role = u.role;
    }
  }

  const ipsMissingCoords = Array.from(ipAggMap.values())
    .filter((x) => x.lat === null || x.lng === null)
    .map((x) => x.ipAddress);
  await resolveIpBatch(ipsMissingCoords);

  const coordSeenCount = new Map<string, number>();
  const ipLocations = Array.from(ipAggMap.values())
    .slice(0, 80)
    .map((entry) => {
      const cached = ipGeoCache.get(entry.ipAddress);
      const cc = (cached?.countryCode || entry.countryCode || "VN").toUpperCase();
      const cMeta = getCountryMeta(cc);
      let lat = entry.lat ?? cached?.lat ?? cMeta.lat;
      let lng = entry.lng ?? cached?.lng ?? cMeta.lng;
      const city = entry.city || cached?.city || "";

      // Slight deterministic offset if multiple distinct IPs share identical city centroid
      const coordKey = `${lat.toFixed(3)},${lng.toFixed(3)}`;
      const dupIdx = coordSeenCount.get(coordKey) || 0;
      coordSeenCount.set(coordKey, dupIdx + 1);
      if (dupIdx > 0) {
        const angle = dupIdx * 2.39996; // golden angle spiral
        const radius = 0.012 * Math.sqrt(dupIdx);
        lat += Math.cos(angle) * radius;
        lng += Math.sin(angle) * radius;
      }

      return {
        ipAddress: entry.ipAddress,
        countryCode: cMeta.code,
        flag: cMeta.flag,
        countryNameVi: cMeta.nameVi,
        city,
        lat,
        lng,
        visits: entry.visits,
        orders: entry.orders,
        isOnline: entry.isOnline,
        shopName: entry.shopName,
        phone: entry.phone,
        role: entry.role,
        lastActionVi: entry.lastActionVi,
        lastDevice: entry.lastDevice,
        lastSeenAt: entry.lastSeenAt,
      };
    });

  return NextResponse.json({
    range: rangeKey,
    fetchedAt: now.toISOString(),
    kpis: {
      onlineNow: onlineUserSet.size + onlineGuestSet.size,
      onlineAccounts: onlineUserSet.size,
      onlineGuests: onlineGuestSet.size,
      totalVisits,
      visitsDeltaPct,
      activeAccounts: accountLeaderboard.length,
      totalLogins,
      addToCartCount,
      beginCheckoutCount,
      ordersCount,
      conversionRate,
      abandonedCarts: Math.max(0, addToCartCount - ordersCount),
    },
    liveRadar,
    countries,
    ipLocations,
    funnel,
    dailyTrend: Array.from(dailyMap.values()),
    heatmap: {
      data: heatmapData,
      peakLabel,
    },
    accountLeaderboard,
    recentEvents,
  });
}
