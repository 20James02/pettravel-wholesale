import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  ADMIN_REF_COOKIE,
  ADMIN_REF_MAX_AGE_SECONDS,
  ADMIN_REF_SLUG_REGEX,
} from "@/lib/admin-scope";

export const dynamic = "force-dynamic";

/**
 * Clean referral redirect link for each Admin:
 *   GET /r/<refSlug>
 *   GET /r/<refSlug>?to=/san-pham/abc
 * Validates that the AdminProfile exists and is active, sets the 30-day Last-Click cookie `ptw_ref`,
 * and redirects to the storefront.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const cleanSlug = (slug || "").trim().toLowerCase();

  // Safe relative redirect target (prevents open redirect)
  const rawTo = request.nextUrl.searchParams.get("to") || "/";
  const safeTo =
    rawTo.startsWith("/") && !rawTo.startsWith("//") && !rawTo.includes("\\")
      ? rawTo
      : "/";

  const redirectUrl = new URL(safeTo, request.url);
  const response = NextResponse.redirect(redirectUrl, { status: 302 });

  if (ADMIN_REF_SLUG_REGEX.test(cleanSlug)) {
    const activeProfile = await prisma.adminProfile.findFirst({
      where: {
        refSlug: cleanSlug,
        isLinkActive: true,
        user: { role: "ADMIN", isSuperAdmin: false, isActive: true, status: "ACTIVE" },
      },
      select: { refSlug: true },
    });

    if (activeProfile) {
      response.cookies.set(ADMIN_REF_COOKIE, activeProfile.refSlug, {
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
