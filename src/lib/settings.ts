import { prisma } from "@/lib/prisma";
import { ADMIN_ZALO_NAME, ADMIN_ZALO_PHONE } from "@/lib/zalo-config";
import { BANK_INFO } from "@/lib/order-workflow";

export interface WholesaleSettings {
  zaloPhone: string;
  zaloName: string;
  zaloSampleMessage: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountName: string;
  firstOrderDepositAmount: number;
  freeshipThreshold: number;
  supportHotline: string;
}

export const DEFAULT_WHOLESALE_SETTINGS: WholesaleSettings = {
  zaloPhone: ADMIN_ZALO_PHONE,
  zaloName: ADMIN_ZALO_NAME,
  zaloSampleMessage:
    "Chào Admin PT.PET, tôi muốn đăng ký tài khoản đại lý sỉ.\n- Tên cửa hàng / Hộ kinh doanh: \n- Số điện thoại đăng nhập: \n- Địa chỉ giao hàng: ",
  bankName: BANK_INFO.bankName,
  bankAccountNumber: BANK_INFO.accountNo,
  bankAccountName: BANK_INFO.accountName,
  firstOrderDepositAmount: 300000,
  freeshipThreshold: 5000000,
  supportHotline: ADMIN_ZALO_PHONE,
};

const SETTINGS_KEY = "wholesale_config";

export async function getWholesaleSettings(): Promise<WholesaleSettings> {
  try {
    const row = await prisma.systemSetting.findUnique({
      where: { key: SETTINGS_KEY },
    });
    if (!row) return DEFAULT_WHOLESALE_SETTINGS;
    const parsed = JSON.parse(row.valueJson) as Partial<WholesaleSettings>;
    return {
      ...DEFAULT_WHOLESALE_SETTINGS,
      ...parsed,
    };
  } catch {
    return DEFAULT_WHOLESALE_SETTINGS;
  }
}

export async function saveWholesaleSettings(
  partial: Partial<WholesaleSettings>
): Promise<WholesaleSettings> {
  const current = await getWholesaleSettings();
  const next: WholesaleSettings = {
    ...current,
    ...partial,
  };
  await prisma.systemSetting.upsert({
    where: { key: SETTINGS_KEY },
    update: { valueJson: JSON.stringify(next) },
    create: { key: SETTINGS_KEY, valueJson: JSON.stringify(next) },
  });
  return next;
}
