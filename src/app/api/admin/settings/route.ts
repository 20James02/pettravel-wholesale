import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdminPermission } from "@/lib/auth";
import { getWholesaleSettings, saveWholesaleSettings } from "@/lib/settings";

const settingsSchema = z.object({
  zaloPhone: z.string().trim().min(8).max(25),
  zaloName: z.string().trim().min(2).max(120),
  zaloSampleMessage: z.string().trim().min(5).max(800),
  bankName: z.string().trim().min(2).max(100),
  bankAccountNumber: z.string().trim().min(4).max(40),
  bankAccountName: z.string().trim().min(2).max(120),
  firstOrderDepositAmount: z.number().int().min(0),
  minOrderAmount: z.number().int().min(0).optional(),
  freeshipThreshold: z.number().int().min(0),
  supportHotline: z.string().trim().min(8).max(25),
  ogTitle: z.string().trim().min(2).max(160).optional(),
  ogDescription: z.string().trim().min(2).max(360).optional(),
  ogImageUrl: z
    .string()
    .trim()
    .max(500)
    .refine(
      (val) =>
        val === "" ||
        val.startsWith("/") ||
        val.startsWith("https://") ||
        val.startsWith("http://"),
      "URL ảnh thumbnail không hợp lệ"
    )
    .optional(),
});

export async function GET() {
  const auth = await requireAdminPermission("settings:manage");
  if (auth.response) return auth.response;
  const settings = await getWholesaleSettings();
  return NextResponse.json({ settings });
}

export async function PUT(request: Request) {
  const auth = await requireAdminPermission("settings:manage");
  if (auth.response) return auth.response;
  const body = await request.json();
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dữ liệu cấu hình chưa hợp lệ" },
      { status: 400 }
    );
  }
  const saved = await saveWholesaleSettings(parsed.data);
  revalidatePath("/", "layout");
  return NextResponse.json({ settings: saved, ok: true });
}
