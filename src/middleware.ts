import { NextRequest, NextResponse } from "next/server";

const SESSION_COOKIE = "ptw_session";
const ADMIN_REF_COOKIE = "ptw_ref";
const ADMIN_REF_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days
const ADMIN_REF_SLUG_REGEX = /^[a-z0-9][a-z0-9_-]{1,39}$/;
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

  // 3. Capture ?ref=<adminSlug> on any storefront GET navigation (Last-Click, 30 days)
  const response = NextResponse.next();
  if (request.method === "GET" && !pathname.startsWith("/api/")) {
    const rawRef = request.nextUrl.searchParams.get("ref")?.trim().toLowerCase() || "";
    if (rawRef && ADMIN_REF_SLUG_REGEX.test(rawRef)) {
      response.cookies.set(ADMIN_REF_COOKIE, rawRef, {
        httpOnly: false,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: ADMIN_REF_MAX_AGE_SECONDS,
      });
    }
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|brand-logo.png|robots.txt|sitemap.xml|uploads/|images/).*)",
  ],
};
