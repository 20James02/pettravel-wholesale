import { ADMIN_ZALO_NAME, ADMIN_ZALO_PHONE } from "@/lib/zalo-config";
import { BANK_INFO } from "@/lib/order-workflow";

export interface WholesaleSettings {
  zaloPhone: string;
  zaloName: string;
  zaloSampleMessage: string;
  zaloGroupUrl: string;
  whatsappPhone: string;
  whatsappName: string;
  whatsappSampleMessage: string;
  whatsappGroupUrl: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountName: string;
  firstOrderDepositAmount: number;
  minOrderAmount: number;
  freeshipThreshold: number;
  usdExchangeRate: number;
  supportHotline: string;
  ogTitle: string;
  ogDescription: string;
  ogImageUrl: string;
  // Admin-only Telegram alert settings (NEVER exposed to public /api/settings)
  telegramBotToken: string;
  telegramChatId: string;
  telegramAlertOnOrder: boolean;
  telegramAlertOnCancel: boolean;
  telegramAlertOnLowStock: boolean;
  lowStockThreshold: number;
  // Marketing & Retargeting Pixel IDs (strictly regex-validated)
  ga4MeasurementId: string;
  metaPixelId: string;
  tiktokPixelId: string;
}

export const DEFAULT_WHOLESALE_SETTINGS: WholesaleSettings = {
  zaloPhone: ADMIN_ZALO_PHONE,
  zaloName: ADMIN_ZALO_NAME,
  zaloSampleMessage:
    "Chào Admin LyePet WholeSale, tôi muốn đăng ký tài khoản đại lý sỉ.\n- Tên cửa hàng / Hộ kinh doanh: \n- Số điện thoại đăng nhập: \n- Địa chỉ giao hàng: ",
  zaloGroupUrl: "",
  whatsappPhone: "",
  whatsappName: "LyePet WholeSale Global",
  whatsappSampleMessage:
    "Hello LyePet WholeSale, I would like to register a wholesale buyer account.\n- Shop / Company Name: \n- WhatsApp Number: \n- Country & Shipping Address: ",
  whatsappGroupUrl: "",
  bankName: BANK_INFO.bankName,
  bankAccountNumber: BANK_INFO.accountNo,
  bankAccountName: BANK_INFO.accountName,
  firstOrderDepositAmount: 300000,
  minOrderAmount: 2000000,
  freeshipThreshold: 5000000,
  usdExchangeRate: 25500,
  supportHotline: ADMIN_ZALO_PHONE,
  ogTitle: "LyePet WholeSale - Tổng kho Phụ Kiện Thú Cưng",
  ogDescription:
    "LyePet WholeSale - Tổng kho Phụ Kiện Thú Cưng. Bảng giá sỉ phụ kiện thú cưng cập nhật thời gian thực, tìm kiếm SKU tức thì và đặt hàng siêu tốc.",
  ogImageUrl: "/brand-logo.png",
  telegramBotToken: "",
  telegramChatId: "",
  telegramAlertOnOrder: true,
  telegramAlertOnCancel: true,
  telegramAlertOnLowStock: true,
  lowStockThreshold: 10,
  ga4MeasurementId: "",
  metaPixelId: "",
  tiktokPixelId: "",
};

/**
 * Strips sensitive/internal settings before sending to unauthenticated or public contexts.
 */
export function sanitizePublicSettings(
  full: WholesaleSettings
): WholesaleSettings {
  return {
    ...full,
    bankName: "",
    bankAccountNumber: "",
    bankAccountName: "",
    firstOrderDepositAmount: 0,
    telegramBotToken: "",
    telegramChatId: "",
    telegramAlertOnOrder: false,
    telegramAlertOnCancel: false,
    telegramAlertOnLowStock: false,
  };
}

export function maskSecretToken(token: string): string {
  const t = token.trim();
  if (!t) return "";
  if (t.length <= 10) return "••••••••";
  return `${t.slice(0, 6)}••••••${t.slice(-4)}`;
}
