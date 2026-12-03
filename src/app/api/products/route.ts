import { NextRequest, NextResponse } from "next/server";
import { canAccessWholesale, getSessionUser } from "@/lib/auth";
import { queryCatalog } from "@/lib/catalog";
import { getServerLocale } from "@/lib/i18n/server-locale";

export async function GET(request: NextRequest) {
  try {
    const [user, locale] = await Promise.all([
      getSessionUser(),
      getServerLocale(),
    ]);
    const sp = request.nextUrl.searchParams;
    const limitParam = sp.get("limit");

    const data = await queryCatalog(
      {
        q: sp.get("q") || undefined,
        category: sp.get("category") || undefined,
        brand: sp.get("brand") || undefined,
        stock: sp.get("stock") || undefined,
        tag: sp.get("tag") || undefined,
        sort: sp.get("sort") || undefined,
        limit: limitParam ? Math.min(100, Math.max(1, Number(limitParam))) : undefined,
      },
      canAccessWholesale(user),
      locale
    );

    return NextResponse.json(data);
  } catch (err) {
    console.error("GET /api/products error:", err);
    return NextResponse.json({ error: "Không thể tải danh sách sản phẩm" }, { status: 500 });
  }
}
