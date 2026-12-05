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
  minOrderAmount: number;
  freeshipThreshold: number;
  supportHotline: string;
  ogTitle: string;
  ogDescription: string;
  ogImageUrl: string;
}

export const DEFAULT_WHOLESALE_SETTINGS: WholesaleSettings = {
  zaloPhone: ADMIN_ZALO_PHONE,
  zaloName: ADMIN_ZALO_NAME,
  zaloSampleMessage:
    "Chào Admin LyePet WholeSale, tôi muốn đăng ký tài khoản đại lý sỉ.\n- Tên cửa hàng / Hộ kinh doanh: \n- Số điện thoại đăng nhập: \n- Địa chỉ giao hàng: ",
  bankName: BANK_INFO.bankName,
  bankAccountNumber: BANK_INFO.accountNo,
  bankAccountName: BANK_INFO.accountName,
  firstOrderDepositAmount: 300000,
  minOrderAmount: 2000000,
  freeshipThreshold: 5000000,
  supportHotline: ADMIN_ZALO_PHONE,
  ogTitle: "LyePet WholeSale - Tổng kho Phụ Kiện Thú Cưng",
  ogDescription:
    "LyePet WholeSale - Tổng kho Phụ Kiện Thú Cưng. Bảng giá sỉ phụ kiện thú cưng cập nhật thời gian thực, tìm kiếm SKU tức thì và đặt hàng siêu tốc.",
  ogImageUrl: "/brand-logo.png",
};
