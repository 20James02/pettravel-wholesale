import { NextRequest, NextResponse } from "next/server";

const SESSION_COOKIE = "ptw_session";
const PROTECTED_PAGE_PREFIXES = ["/admin", "/account", "/orders", "/checkout"];
const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 1. Strict CSRF check on mutating API calls (Origin -> Referer fallback + Sec-Fetch-Site)
  // Allow Bearer-authenticated server-to-server cron calls to /api/cron/* (verified with CRON_SECRET inside route)
  const isBearerCron =
    pathname.startsWith("/api/cron/") &&
    (request.headers.get("authorization") || "").startsWith("Bearer ");
  if (pathname.startsWith("/api/") && MUTATING_METHODS.has(request.method) && !isBearerCron) {
    const secFetchSite = request.headers.get("sec-fetch-site");
    if (secFetchSite === "cross-site") {
      return NextResponse.json(
        { error: "Yêu cầu bị từ chối (Cross-site request không hợp lệ)" },
        { status: 403 }
      );
    }

    const expectedHost =
      request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
      request.headers.get("host");
    const origin = request.headers.get("origin");
    const referer = request.headers.get("referer");
    const sourceUrl = origin || referer;

    if (!sourceUrl || !expectedHost) {
      return NextResponse.json(
        { error: "Yêu cầu bị từ chối (Thiếu Origin/Referer hợp lệ)" },
        { status: 403 }
      );
    }

    try {
      const sourceHost = new URL(sourceUrl).host;
      if (sourceHost !== expectedHost) {
        return NextResponse.json(
          { error: "Yêu cầu bị từ chối (CSRF Origin không hợp lệ)" },
          { status: 403 }
        );
      }
    } catch {
      return NextResponse.json(
        { error: "Origin/Referer không hợp lệ" },
        { status: 403 }
      );
    }
  }

  // 2. Fast cookie-presence guard for authenticated pages
  const isProtectedPage = PROTECTED_PAGE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
  if (isProtectedPage) {
    const hasCookie = Boolean(request.cookies.get(SESSION_COOKIE)?.value);
    if (!hasCookie) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", `${pathname}${request.nextUrl.search}`);
      return NextResponse.redirect(loginUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/api/:path*",
    "/admin/:path*",
    "/account/:path*",
    "/orders/:path*",
    "/checkout/:path*",
  ],
};
