import { NextResponse } from "next/server";
import { getWholesaleSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const full = await getWholesaleSettings();
    // Strip internal payment/bank details from the public settings endpoint
    const publicSettings = {
      ...full,
      bankName: "",
      bankAccountNumber: "",
      bankAccountName: "",
      firstOrderDepositAmount: 0,
    };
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
