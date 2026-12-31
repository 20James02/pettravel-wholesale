import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { isAdminPortalRole } from "@/lib/rbac";
import { getClientMeta } from "@/lib/security";
import { checkRateLimit, checkRateLimitPersistent } from "@/lib/rate-limit";

let lastAnalyticsCleanupAt = 0;
const ANALYTICS_RETENTION_DAYS = 180;

// Note: PURCHASE events are recorded strictly server-side in POST /api/orders
const trackSchema = z.object({
  visitorId: z.string().trim().min(4).max(80),
  eventType: z.enum([
    "PAGE_VIEW",
    "VIEW_PRODUCT",
    "ADD_TO_CART",
    "BEGIN_CHECKOUT",
    "SEARCH",
  ]),
  path: z.string().trim().max(240).optional().default("/"),
  productId: z.string().trim().max(80).optional(),
  productCode: z.string().trim().max(40).optional(),
  sku: z.string().trim().max(80).optional(),
  searchQuery: z.string().trim().max(120).optional().default(""),
  resultCount: z.number().int().min(0).max(100_000).optional(),
  referrer: z.string().trim().max(120).optional().default(""),
  utmSource: z.string().trim().max(60).optional().default(""),
  utmCampaign: z.string().trim().max(80).optional().default(""),
  value: z.number().int().min(0).max(2_000_000_000).optional().default(0),
  deviceType: z.enum(["MOBILE", "DESKTOP"]).optional().default("DESKTOP"),
  targetName: z.string().trim().max(160).optional().default(""),
});

export async function POST(request: Request) {
  try {
    const meta = getClientMeta(request);
    const { ipAddress } = meta;
    // Fast local pre-filter + serverless persistent rate limiter across Lambda instances
    const fastRl = checkRateLimit(`analytics:${ipAddress}`, 120, 60 * 1000);
    if (!fastRl.allowed) {
      return NextResponse.json({ ok: false }, { status: 429 });
    }
    const rl = await checkRateLimitPersistent(`analytics:${ipAddress}`, 180, 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json({ ok: false }, { status: 429 });
    }

    const raw = await request.text();
    if (!raw) return NextResponse.json({ ok: true });
    if (raw.length > 4096) {
      return NextResponse.json({ ok: false }, { status: 413 });
    }

    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      return NextResponse.json({ ok: false }, { status: 400 });
    }

    const parsed = trackSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }

    const d = parsed.data;
    if (d.path.startsWith("/admin")) {
      return NextResponse.json({ ok: true, skipped: "admin_path" });
    }

    // Ignore empty search events
    const normalizedSearch = d.searchQuery.trim().toLowerCase().slice(0, 120);
    if (d.eventType === "SEARCH" && normalizedSearch.length < 2) {
      return NextResponse.json({ ok: true, skipped: "short_search" });
    }

    const user = await getSessionUser();
    if (user && isAdminPortalRole(user.role)) {
      return NextResponse.json({ ok: true, skipped: "admin_role" });
    }

    const visitorType = !user
      ? "GUEST"
      : user.role === "DROPSHIP"
        ? "DROPSHIP"
        : "CUSTOMER";

    await prisma.analyticsEvent.create({
      data: {
        visitorId: d.visitorId,
        userId: user?.id || null,
        visitorType,
        eventType: d.eventType,
        path: d.path,
        productId: d.productId || null,
        productCode: d.productCode || null,
        sku: d.sku || null,
        searchQuery: d.eventType === "SEARCH" ? normalizedSearch : "",
        resultCount:
          d.eventType === "SEARCH" && typeof d.resultCount === "number"
            ? d.resultCount
            : null,
        referrer: d.referrer.toLowerCase().slice(0, 120),
        utmSource: d.utmSource.toLowerCase().slice(0, 60),
        utmCampaign: d.utmCampaign.slice(0, 80),
        value: d.value,
        deviceType: d.deviceType || meta.deviceType,
        ipAddress: meta.ipAddress,
        countryCode: meta.countryCode,
        city: meta.city,
        lat: meta.lat,
        lng: meta.lng,
        browser: meta.browser,
        os: meta.os,
        targetName: d.targetName || "",
      },
    });

    // Periodic non-blocking DB hygiene (at most once every 30 min per instance):
    // prune expired UserSessions and AnalyticsEvents older than 180 days
    const nowMs = Date.now();
    if (nowMs - lastAnalyticsCleanupAt > 30 * 60_000) {
      lastAnalyticsCleanupAt = nowMs;
      const nowDate = new Date(nowMs);
      const staleRevokedCutoff = new Date(nowMs - 7 * 24 * 60 * 60 * 1000);
      const analyticsCutoff = new Date(
        nowMs - ANALYTICS_RETENTION_DAYS * 24 * 60 * 60 * 1000
      );
      prisma.userSession
        .deleteMany({
          where: {
            OR: [
              { expiresAt: { lt: nowDate } },
              { revokedAt: { lt: staleRevokedCutoff } },
            ],
          },
        })
        .catch(() => {});
      prisma.analyticsEvent
        .deleteMany({
          where: { createdAt: { lt: analyticsCutoff } },
        })
        .catch(() => {});
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("POST /api/analytics/track error:", err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
