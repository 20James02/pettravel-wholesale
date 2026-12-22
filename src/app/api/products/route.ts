import { NextRequest, NextResponse } from "next/server";
import { canAccessWholesale, getSessionUser } from "@/lib/auth";
import { queryCatalog } from "@/lib/catalog";
import { isValidLocale, type Locale } from "@/lib/i18n/config";
import { getServerLocale } from "@/lib/i18n/server-locale";

export async function GET(request: NextRequest) {
  try {
    const [user, cookieLocale] = await Promise.all([
      getSessionUser(),
      getServerLocale(),
    ]);
    const sp = request.nextUrl.searchParams;
    const rawParam = sp.get("raw") === "1";
    const explicitLocale = sp.get("locale");
    const effectiveLocale: Locale = rawParam
      ? "vi"
      : isValidLocale(explicitLocale)
        ? explicitLocale
        : cookieLocale;
    const limitParam = sp.get("limit");

    const parsedLimit = limitParam !== null ? Number(limitParam) : NaN;
    const safeLimit = Number.isFinite(parsedLimit)
      ? Math.min(1000, Math.max(1, Math.floor(parsedLimit)))
      : undefined;

    const data = await queryCatalog(
      {
        q: sp.get("q") || undefined,
        category: sp.get("category") || undefined,
        brand: sp.get("brand") || undefined,
        stock: sp.get("stock") || undefined,
        tag: sp.get("tag") || undefined,
        sort: sp.get("sort") || undefined,
        limit: safeLimit,
        compact: sp.get("compact") === "1",
      },
      canAccessWholesale(user),
      effectiveLocale
    );

    return NextResponse.json(data, {
      headers: {
        "Cache-Control": "private, no-store, max-age=0",
      },
    });
  } catch (err) {
    console.error("GET /api/products error:", err);
    return NextResponse.json({ error: "Không thể tải danh sách sản phẩm" }, { status: 500 });
  }
}
