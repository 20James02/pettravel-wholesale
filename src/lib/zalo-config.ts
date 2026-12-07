export const ADMIN_ZALO_PHONE =
  process.env.NEXT_PUBLIC_ADMIN_ZALO_PHONE || "0868247625";

export const ADMIN_ZALO_NAME =
  process.env.NEXT_PUBLIC_ADMIN_ZALO_NAME || "LyePet WholeSale Kho Sỉ Tổng";

export function getAdminZaloUrl(): string {
  const digits = ADMIN_ZALO_PHONE.replace(/\D/g, "");
  return `https://zalo.me/${digits}`;
}

export function formatPhoneDisplay(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) {
    return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  }
  return phone;
}
