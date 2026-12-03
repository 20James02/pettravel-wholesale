import { NextRequest, NextResponse } from "next/server";

const SESSION_COOKIE = "ptw_session";
const PROTECTED_PAGE_PREFIXES = ["/admin", "/account", "/orders", "/checkout"];
const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 1. CSRF Origin check on mutating API calls
  if (pathname.startsWith("/api/") && MUTATING_METHODS.has(request.method)) {
    const origin = request.headers.get("origin");
    const host = request.headers.get("host");
    if (origin && host) {
      try {
        const originHost = new URL(origin).host;
        if (originHost !== host) {
          return NextResponse.json(
            { error: "Yêu cầu bị từ chối (CSRF Origin không hợp lệ)" },
            { status: 403 }
          );
        }
      } catch {
        return NextResponse.json(
          { error: "Origin không hợp lệ" },
          { status: 403 }
        );
      }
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
      loginUrl.searchParams.set("next", pathname);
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
