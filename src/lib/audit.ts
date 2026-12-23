import { prisma } from "@/lib/prisma";

export type AuditAction =
  | "LOGIN_SUCCESS"
  | "LOGIN_FAILED"
  | "LOGIN_LOCKED"
  | "LOGOUT"
  | "FIRST_PASSWORD_CHANGED"
  | "PASSWORD_CHANGED"
  | "SESSION_REVOKED"
  | "ADMIN_CREATED_ACCOUNT"
  | "ADMIN_UPDATED_ACCOUNT"
  | "ADMIN_SUSPENDED_ACCOUNT"
  | "ADMIN_ACTIVATED_ACCOUNT"
  | "ADMIN_RESET_PASSWORD"
  | "ORDER_ADMIN_CONFIRMED"
  | "INVOICE_REQUESTED"
  | "INVOICE_DRAFT_SENT"
  | "INVOICE_CUSTOMER_CONFIRMED"
  | "INVOICE_CUSTOMER_REJECTED"
  | "INVOICE_UPLOADED"
  | "ADMIN_UPDATED_SETTINGS"
  | "ADMIN_UPDATED_OWN_PROFILE"
  | "ADMIN_TESTED_TELEGRAM"
  | "ADMIN_BULK_INVENTORY_UPDATE"
  | "ADMIN_IMPORTED_INVENTORY"
  | "ADMIN_EXPORTED_INVENTORY"
  | "ADMIN_UPDATED_VARIANT"
  | "ADMIN_CREATED_ORDER"
  | "ADMIN_UPDATED_ORDER"
  | "ADMIN_CANCELLED_ORDER"
  | "ADMIN_DELETED_ORDER"
  | "ADMIN_BULK_ORDER_STATUS"
  | "ADMIN_CREATED_VOUCHER"
  | "ADMIN_DELETED_VOUCHER"
  | "ADMIN_UPDATED_CUSTOMER_CRM"
  | "ADMIN_CREATED_BLOG_POST"
  | "ADMIN_UPDATED_BLOG_POST"
  | "ADMIN_SCHEDULED_BLOG_POST"
  | "BLOG_POST_AUTO_PUBLISHED"
  | "ADMIN_DELETED_BLOG_POST"
  | "ADMIN_CREATED_DROPSHIP_PARTNER"
  | "ADMIN_UPDATED_DROPSHIP_PARTNER"
  | "ADMIN_CREATED_DROPSHIP_API_KEY"
  | "ADMIN_REVOKED_DROPSHIP_API_KEY"
  | "ADMIN_DROPSHIP_PAYMENT_RECEIVED"
  | "ADMIN_DROPSHIP_DEBT_ADJUSTED";

export async function recordAuditLog(params: {
  actorUserId?: string | null;
  targetUserId?: string | null;
  action: AuditAction;
  ipAddress?: string;
  userAgent?: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorUserId: params.actorUserId ?? null,
        targetUserId: params.targetUserId ?? null,
        action: params.action,
        ipAddress: params.ipAddress || "",
        userAgent: (params.userAgent || "").slice(0, 300),
        metadataJson: JSON.stringify(params.metadata || {}),
      },
    });
  } catch (err) {
    console.error("recordAuditLog error:", err);
  }
}
