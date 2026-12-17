import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  ADMIN_REF_COOKIE,
  resolveEffectiveSettingsForVisitor,
} from "@/lib/admin-scope";
import { sanitizePublicSettings } from "@/lib/settings-types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [sessionUser, cookieStore] = await Promise.all([
      getSessionUser().catch(() => null),
      cookies(),
    ]);
    const refSlugCookie = cookieStore.get(ADMIN_REF_COOKIE)?.value || null;
    const resolved = await resolveEffectiveSettingsForVisitor({
      sessionUser,
      refSlugCookie,
    });
    const publicSettings = sanitizePublicSettings(resolved.settings);
    return NextResponse.json(
      {
        settings: publicSettings,
        refTagName: resolved.resolvedTagName,
        updatedAt: Date.now(),
      },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  } catch (err) {
    console.error("GET /api/settings error:", err);
    return NextResponse.json(
      { error: "Không thể tải cấu hình hệ thống" },
      { status: 500 }
    );
  }
}
