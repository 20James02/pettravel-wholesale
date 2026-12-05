import { NextResponse } from "next/server";
import { getWholesaleSettings } from "@/lib/settings";
import { sanitizePublicSettings } from "@/lib/settings-types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const full = await getWholesaleSettings();
    const publicSettings = sanitizePublicSettings(full);
    return NextResponse.json(
      { settings: publicSettings, updatedAt: Date.now() },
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
