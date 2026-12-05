import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { isAdminPortalRole } from "@/lib/rbac";
import { getClientMeta } from "@/lib/security";
import { checkRateLimit } from "@/lib/rate-limit";

// Note: PURCHASE events are recorded strictly server-side in POST /api/orders
const trackSchema = z.object({
  visitorId: z.string().trim().min(4).max(80),
  eventType: z.enum([
    "PAGE_VIEW",
    "VIEW_PRODUCT",
    "ADD_TO_CART",
    "BEGIN_CHECKOUT",
  ]),
  path: z.string().trim().max(240).optional().default("/"),
  productId: z.string().trim().max(80).optional(),
  productCode: z.string().trim().max(40).optional(),
  sku: z.string().trim().max(80).optional(),
  value: z.number().int().min(0).max(2_000_000_000).optional().default(0),
  deviceType: z.enum(["MOBILE", "DESKTOP"]).optional().default("DESKTOP"),
});

export async function POST(request: Request) {
  try {
    const { ipAddress } = getClientMeta(request);
    const rl = checkRateLimit(`analytics:${ipAddress}`, 120, 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json({ ok: false }, { status: 429 });
    }

    const raw = await request.text();
    if (!raw) return NextResponse.json({ ok: true });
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

    const user = await getSessionUser();
    if (user && isAdminPortalRole(user.role)) {
      return NextResponse.json({ ok: true, skipped: "admin_role" });
    }

    const visitorType = user ? "CUSTOMER" : "GUEST";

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
        value: d.value,
        deviceType: d.deviceType,
      },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("POST /api/analytics/track error:", err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
