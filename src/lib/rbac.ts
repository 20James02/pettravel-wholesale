export type UserRole =
  | "CUSTOMER"
  | "DROPSHIP"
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

export const ASSIGNABLE_STAFF_PERMISSIONS: AdminPermission[] = [
  "dashboard:view",
  "orders:view",
  "orders:edit",
  "orders:confirm_payment",
  "invoices:manage",
  "products:manage",
  "customers:manage",
  "marketing:manage",
];

export const PERMISSION_LABELS: Record<AdminPermission, string> = {
  "dashboard:view": "Xem tổng quan",
  "orders:view": "Xem danh sách đơn hàng",
  "orders:edit": "Sửa & xử lý đơn của nhánh",
  "orders:confirm_payment": "Xác nhận cọc & thanh toán",
  "invoices:manage": "Quản lý hóa đơn VAT",
  "products:manage": "Quản lý sản phẩm & tồn kho",
  "customers:manage": "Quản lý đại lý & khách đăng ký",
  "marketing:manage": "Quản lý voucher & bài viết",
  "settings:manage": "Cấu hình hệ thống",
  "security:manage": "Quản lý nhân sự & bảo mật",
};

export const ROLE_PERMISSIONS: Record<UserRole, AdminPermission[]> = {
  CUSTOMER: [],
  DROPSHIP: [],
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
  DROPSHIP: "Đối tác Dropship",
  ADMIN: "Quản trị viên (Admin nhánh)",
  SALES_STAFF: "Nhân viên Sale / CSKH",
  ACCOUNTANT: "Kế toán",
  WAREHOUSE_STAFF: "Thủ kho",
};

export function normalizeRole(raw: string): UserRole {
  if (
    raw === "DROPSHIP" ||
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

/**
 * Parses customPermissionsJson for staff accounts.
 * Never allows privilege escalation to settings:manage or security:manage.
 */
export function parseCustomPermissions(
  raw: string | null | undefined
): AdminPermission[] | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const allowed = new Set<string>(ASSIGNABLE_STAFF_PERMISSIONS);
    const cleaned = parsed.filter(
      (p): p is AdminPermission => typeof p === "string" && allowed.has(p)
    );
    return Array.from(new Set(cleaned));
  } catch {
    return null;
  }
}

export function hasPermission(
  role: string | undefined | null,
  permission: AdminPermission
): boolean {
  if (!role) return false;
  const norm = normalizeRole(role);
  return ROLE_PERMISSIONS[norm].includes(permission);
}

/**
 * Evaluates permission for a concrete user, honoring per-staff customPermissions
 * set by their owning Admin while strictly forbidding privilege escalation.
 */
export function hasUserPermission(
  user:
    | {
        role: string | undefined | null;
        customPermissions?: AdminPermission[] | null;
      }
    | null
    | undefined,
  permission: AdminPermission
): boolean {
  if (!user?.role) return false;
  const norm = normalizeRole(user.role);
  if (norm === "ADMIN") {
    return ROLE_PERMISSIONS.ADMIN.includes(permission);
  }
  if (norm === "CUSTOMER") return false;
  if (user.customPermissions && user.customPermissions.length > 0) {
    // Staff can never hold settings:manage or security:manage
    if (permission === "settings:manage" || permission === "security:manage") {
      return false;
    }
    return user.customPermissions.includes(permission);
  }
  return ROLE_PERMISSIONS[norm].includes(permission);
}
