import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { getWholesaleSettings, saveWholesaleSettings } from "@/lib/settings";

const settingsSchema = z.object({
  zaloPhone: z.string().trim().min(8).max(25),
  zaloName: z.string().trim().min(2).max(120),
  zaloSampleMessage: z.string().trim().min(5).max(800),
  bankName: z.string().trim().min(2).max(100),
  bankAccountNumber: z.string().trim().min(4).max(40),
  bankAccountName: z.string().trim().min(2).max(120),
  firstOrderDepositAmount: z.number().int().min(0),
  freeshipThreshold: z.number().int().min(0),
  supportHotline: z.string().trim().min(8).max(25),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user || !hasPermission(user.role, "settings:manage")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const settings = await getWholesaleSettings();
  return NextResponse.json({ settings });
}

export async function PUT(request: Request) {
  const user = await getSessionUser();
  if (!user || !hasPermission(user.role, "settings:manage")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const body = await request.json();
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dữ liệu cấu hình chưa hợp lệ" },
      { status: 400 }
    );
  }
  const saved = await saveWholesaleSettings(parsed.data);
  return NextResponse.json({ settings: saved, ok: true });
}
