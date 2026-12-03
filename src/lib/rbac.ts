export type UserRole =
  | "CUSTOMER"
  | "ADMIN"
  | "SALES_STAFF"
  | "ACCOUNTANT"
  | "WAREHOUSE_STAFF";

export type AdminPermission =
  | "dashboard:view"
  | "orders:view"
  | "orders:edit"
  | "orders:confirm_payment"
  | "invoices:manage"
  | "products:manage"
  | "customers:manage"
  | "marketing:manage"
  | "settings:manage"
  | "security:manage";

const ROLE_PERMISSIONS: Record<UserRole, AdminPermission[]> = {
  CUSTOMER: [],
  ADMIN: [
    "dashboard:view",
    "orders:view",
    "orders:edit",
    "orders:confirm_payment",
    "invoices:manage",
    "products:manage",
    "customers:manage",
    "marketing:manage",
    "settings:manage",
    "security:manage",
  ],
  SALES_STAFF: [
    "dashboard:view",
    "orders:view",
    "orders:edit",
    "customers:manage",
    "marketing:manage",
  ],
  ACCOUNTANT: [
    "dashboard:view",
    "orders:view",
    "orders:confirm_payment",
    "invoices:manage",
  ],
  WAREHOUSE_STAFF: [
    "dashboard:view",
    "orders:view",
    "orders:edit",
    "products:manage",
  ],
};

export const ROLE_LABELS: Record<UserRole, string> = {
  CUSTOMER: "Đại lý",
  ADMIN: "Quản trị viên (Chủ kho)",
  SALES_STAFF: "Nhân viên Sale / CSKH",
  ACCOUNTANT: "Kế toán",
  WAREHOUSE_STAFF: "Thủ kho",
};

export function normalizeRole(raw: string): UserRole {
  if (
    raw === "ADMIN" ||
    raw === "SALES_STAFF" ||
    raw === "ACCOUNTANT" ||
    raw === "WAREHOUSE_STAFF"
  ) {
    return raw;
  }
  return "CUSTOMER";
}

export function isAdminPortalRole(role: string | undefined | null): boolean {
  if (!role) return false;
  return (
    role === "ADMIN" ||
    role === "SALES_STAFF" ||
    role === "ACCOUNTANT" ||
    role === "WAREHOUSE_STAFF"
  );
}

export function hasPermission(
  role: string | undefined | null,
  permission: AdminPermission
): boolean {
  if (!role) return false;
  const norm = normalizeRole(role);
  return ROLE_PERMISSIONS[norm].includes(permission);
}
