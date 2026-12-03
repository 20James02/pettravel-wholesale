export type OrderStatus =
  | "PENDING"
  | "CONFIRMED"
  | "PACKING"
  | "SHIPPED"
  | "COMPLETED"
  | "CANCELLED";

export type PaymentStatus =
  | "UNPAID"
  | "AWAITING_CONFIRMATION"
  | "DEPOSIT_PAID"
  | "PAID";

export type PaymentMethod = "DEPOSIT_300K" | "BANK_TRANSFER" | "COD";
export type ShippingMethod = "DELIVERY" | "BUS_CARGO";

export const FIRST_ORDER_DEPOSIT_VND = 300_000;

export interface TimelineEvent {
  status: string;
  label: string;
  at: string;
  actor: string;
  note?: string;
}

export const ORDER_STEPS: Array<{
  key: Exclude<OrderStatus, "CANCELLED">;
  label: string;
  shortDesc: string;
}> = [
  {
    key: "PENDING",
    label: "1. Đã gửi đơn",
    shortDesc: "Admin sẽ liên hệ Zalo chốt đơn",
  },
  {
    key: "CONFIRMED",
    label: "2. Đã chốt & Cọc",
    shortDesc: "Đã xác nhận Zalo & nhận cọc",
  },
  {
    key: "PACKING",
    label: "3. Đang đóng gói",
    shortDesc: "Kho đang soạn đủ mẫu & màu",
  },
  {
    key: "SHIPPED",
    label: "4. Đang giao hàng",
    shortDesc: "Đã bàn giao vận chuyển / chành xe",
  },
  {
    key: "COMPLETED",
    label: "5. Hoàn thành",
    shortDesc: "Đại lý đã nhận đủ hàng",
  },
];

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; badgeClass: string }
> = {
  PENDING: {
    label: "Chờ Zalo chốt đơn",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  CONFIRMED: {
    label: "Đã chốt đơn",
    badgeClass: "bg-blue-50 text-blue-800 border-blue-200",
  },
  PACKING: {
    label: "Đang đóng gói",
    badgeClass: "bg-indigo-50 text-indigo-800 border-indigo-200",
  },
  SHIPPED: {
    label: "Đang giao hàng",
    badgeClass: "bg-teal-50 text-teal-800 border-teal-200",
  },
  COMPLETED: {
    label: "Hoàn thành",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  CANCELLED: {
    label: "Đã hủy",
    badgeClass: "bg-slate-100 text-slate-500 border-slate-200",
  },
};

export const PAYMENT_STATUS_META: Record<
  PaymentStatus,
  { label: string; badgeClass: string }
> = {
  UNPAID: {
    label: "Chưa thanh toán",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
  },
  AWAITING_CONFIRMATION: {
    label: "Chờ duyệt chuyển khoản",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  DEPOSIT_PAID: {
    label: "Đã nhận cọc 300k",
    badgeClass: "bg-blue-50 text-blue-800 border-blue-200",
  },
  PAID: {
    label: "Đã thanh toán 100%",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
};

export const NEXT_ORDER_ACTION: Partial<
  Record<OrderStatus, { nextStatus: OrderStatus; buttonLabel: string }>
> = {
  PENDING: { nextStatus: "CONFIRMED", buttonLabel: "Chốt đơn (đã LH Zalo)" },
  CONFIRMED: { nextStatus: "PACKING", buttonLabel: "Bắt đầu đóng gói" },
  PACKING: { nextStatus: "SHIPPED", buttonLabel: "Bàn giao vận chuyển" },
  SHIPPED: { nextStatus: "COMPLETED", buttonLabel: "Hoàn thành đơn" },
};

export const BANK_INFO = {
  bankCode: "MB",
  bankName: "MB Bank (Ngân hàng Quân Đội)",
  accountNo: "0901888999",
  accountName: "CONG TY PT PET WHOLESALE",
  zaloSupport: "0901.888.999",
};

export function computeDepositAndCod(
  totalAmount: number,
  paymentMethod: PaymentMethod,
  isFirstOrder: boolean
): { depositAmount: number; codAmount: number } {
  if (paymentMethod === "BANK_TRANSFER") {
    return { depositAmount: totalAmount, codAmount: 0 };
  }
  if (paymentMethod === "DEPOSIT_300K" || isFirstOrder) {
    const depositAmount = Math.min(totalAmount, FIRST_ORDER_DEPOSIT_VND);
    return {
      depositAmount,
      codAmount: Math.max(0, totalAmount - depositAmount),
    };
  }
  // Returning customer choosing COD
  return { depositAmount: 0, codAmount: totalAmount };
}

export function buildVietQrUrl(amount: number, orderCode: string): string {
  const info = encodeURIComponent(`PTPET ${orderCode}`);
  const accName = encodeURIComponent(BANK_INFO.accountName);
  return `https://img.vietqr.io/image/${BANK_INFO.bankCode}-${BANK_INFO.accountNo}-compact2.png?amount=${amount}&addInfo=${info}&accountName=${accName}`;
}

export function parseTimeline(raw: string | null | undefined): TimelineEvent[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function getStepIndex(status: string): number {
  return ORDER_STEPS.findIndex((s) => s.key === status);
}
