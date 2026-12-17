import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdminPermission } from "@/lib/auth";
import {
  getFreshWholesaleSettings,
  saveWholesaleSettings,
} from "@/lib/settings";
import { maskSecretToken } from "@/lib/settings-types";
import { recordAuditLog } from "@/lib/audit";
import { getClientMeta, isSafeMediaUrl } from "@/lib/security";

const optionalHttpsUrl = z
  .string()
  .trim()
  .max(400)
  .refine(
    (v) => v === "" || /^https:\/\/[^\s]+$/i.test(v),
    "Liên kết nhóm phải bắt đầu bằng https://"
  )
  .optional();

const settingsSchema = z.object({
  zaloPhone: z.string().trim().min(8).max(25),
  zaloName: z.string().trim().min(2).max(120),
  zaloSampleMessage: z.string().trim().min(5).max(800),
  zaloGroupUrl: optionalHttpsUrl,
  whatsappPhone: z.string().trim().max(25).optional(),
  whatsappName: z.string().trim().max(120).optional(),
  whatsappSampleMessage: z.string().trim().max(800).optional(),
  whatsappGroupUrl: optionalHttpsUrl,
  bankName: z.string().trim().min(2).max(100),
  bankAccountNumber: z.string().trim().min(4).max(40),
  bankAccountName: z.string().trim().min(2).max(120),
  firstOrderDepositAmount: z.number().int().min(0),
  minOrderAmount: z.number().int().min(0).optional(),
  freeshipThreshold: z.number().int().min(0),
  usdExchangeRate: z.number().int().min(10000).max(100000).optional(),
  supportHotline: z.string().trim().min(8).max(25),
  ogTitle: z.string().trim().min(2).max(160).optional(),
  ogDescription: z.string().trim().min(2).max(360).optional(),
  ogImageUrl: z
    .string()
    .trim()
    .max(500)
    .refine(
      (val) => isSafeMediaUrl(val),
      "URL ảnh thumbnail không hợp lệ"
    )
    .optional(),
  // Telegram alert settings (optional on PUT; empty telegramBotToken keeps existing secret)
  telegramBotToken: z.string().trim().max(160).optional(),
  clearTelegramToken: z.boolean().optional(),
  telegramChatId: z
    .string()
    .trim()
    .max(40)
    .refine((v) => v === "" || /^-?\d+$/.test(v), "Chat ID Telegram phải là số nguyên")
    .optional(),
  telegramAlertOnOrder: z.boolean().optional(),
  telegramAlertOnCancel: z.boolean().optional(),
  telegramAlertOnLowStock: z.boolean().optional(),
  lowStockThreshold: z.number().int().min(1).max(500).optional(),
  ga4MeasurementId: z
    .string()
    .trim()
    .toUpperCase()
    .max(24)
    .refine(
      (v) => v === "" || /^G-[A-Z0-9]{6,16}$/.test(v),
      "GA4 Measurement ID phải có dạng G-XXXXXXXXXX"
    )
    .optional(),
  metaPixelId: z
    .string()
    .trim()
    .max(24)
    .refine(
      (v) => v === "" || /^\d{10,20}$/.test(v),
      "Meta Pixel ID phải gồm 10–20 chữ số"
    )
    .optional(),
  tiktokPixelId: z
    .string()
    .trim()
    .toUpperCase()
    .max(32)
    .refine(
      (v) => v === "" || /^[A-Z0-9]{10,30}$/.test(v),
      "TikTok Pixel ID không hợp lệ"
    )
    .optional(),
});

function formatAdminSettingsResponse(
  full: Awaited<ReturnType<typeof getFreshWholesaleSettings>>
) {
  return {
    ...full,
    telegramBotToken: "", // Never echo raw secret token back to browser
    telegramBotTokenMasked: maskSecretToken(full.telegramBotToken),
    hasTelegramBotToken: Boolean(full.telegramBotToken.trim()),
    telegramBotId: full.telegramBotToken.includes(":")
      ? full.telegramBotToken.split(":")[0]
      : "",
  };
}

export async function GET() {
  const auth = await requireAdminPermission("settings:manage");
  if (auth.response) return auth.response;
  const settings = await getFreshWholesaleSettings();
  return NextResponse.json(
    { settings: formatAdminSettingsResponse(settings) },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}

export async function PUT(request: Request) {
  try {
    const auth = await requireAdminPermission("settings:manage");
    if (auth.response) return auth.response;
    if (!auth.user.isSuperAdmin) {
      return NextResponse.json(
        {
          error:
            "Chỉ Super Admin mới có quyền chỉnh sửa cấu hình mặc định Kho Tổng. Vui lòng tùy chỉnh thông tin liên hệ & Telegram riêng ở mục Hồ sơ nhánh của bạn.",
        },
        { status: 403 }
      );
    }
    const body = await request.json().catch(() => null);
    const parsed = settingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || "Dữ liệu cấu hình chưa hợp lệ",
        },
        { status: 400 }
      );
    }

    const current = await getFreshWholesaleSettings();
    const { clearTelegramToken, telegramBotToken, ...rest } = parsed.data;

    let nextToken = current.telegramBotToken;
    if (clearTelegramToken) {
      nextToken = "";
    } else if (telegramBotToken && telegramBotToken.trim().length > 0) {
      if (!/^\d+:[A-Za-z0-9_-]{20,}$/.test(telegramBotToken.trim())) {
        return NextResponse.json(
          { error: "Định dạng Telegram Bot Token không hợp lệ" },
          { status: 400 }
        );
      }
      nextToken = telegramBotToken.trim();
    }

    const nextChatId = (rest.telegramChatId || "").trim();
    if (nextToken && nextChatId && nextChatId === nextToken.split(":")[0]) {
      return NextResponse.json(
        {
          error: `Chat ID (${nextChatId}) đang trùng với ID của chính con Bot Telegram. Vui lòng mở Bot trên Telegram bấm Start (/start), sau đó bấm "Tự lấy Chat ID" để lấy đúng ID người nhận hoặc nhóm nhận tin.`,
        },
        { status: 400 }
      );
    }

    const saved = await saveWholesaleSettings({
      ...rest,
      telegramBotToken: nextToken,
    });

    const { ipAddress, userAgent } = getClientMeta(request);
    await recordAuditLog({
      actorUserId: auth.user.id,
      action: "ADMIN_UPDATED_SETTINGS",
      ipAddress,
      userAgent,
      metadata: {
        minOrderAmount: saved.minOrderAmount,
        freeshipThreshold: saved.freeshipThreshold,
        lowStockThreshold: saved.lowStockThreshold,
        telegramConfigured: Boolean(saved.telegramBotToken && saved.telegramChatId),
      },
    });

    revalidatePath("/", "layout");
    return NextResponse.json({
      settings: formatAdminSettingsResponse(saved),
      ok: true,
    });
  } catch (err) {
    console.error("PUT /api/admin/settings error:", err);
    return NextResponse.json(
      { error: "Không thể lưu cấu hình hệ thống" },
      { status: 500 }
    );
  }
}
