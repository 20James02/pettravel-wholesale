import crypto from "crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkRateLimitPersistent } from "@/lib/rate-limit";
import { getClientMeta } from "@/lib/security";
import type { SessionUser } from "@/lib/auth";

export type DropshipScope =
  | "inventory:read"
  | "catalog:read"
  | "orders:read"
  | "orders:write"
  | "webhooks:manage";

export const ALL_DROPSHIP_SCOPES: DropshipScope[] = [
  "inventory:read",
  "catalog:read",
  "orders:read",
  "orders:write",
  "webhooks:manage",
];

export const DROPSHIP_SCOPE_LABELS: Record<DropshipScope, string> = {
  "inventory:read": "Đọc tồn kho thời gian thực",
  "catalog:read": "Đồng bộ danh mục sản phẩm",
  "orders:read": "Tra cứu trạng thái đơn hàng",
  "orders:write": "Tạo / Hủy đơn & Gửi phiếu vận đơn",
  "webhooks:manage": "Cấu hình & kiểm tra Webhook",
};

export function hashDropshipApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey.trim()).digest("hex");
}

export function generateDropshipApiKey(): {
  rawKey: string;
  keyPrefix: string;
  keyHash: string;
} {
  const randomHex = crypto.randomBytes(28).toString("hex"); // 56 hex chars (224 bits entropy)
  const rawKey = `lp_live_${randomHex}`;
  const keyPrefix = rawKey.slice(0, 16); // e.g., lp_live_a1b2c3d4
  const keyHash = hashDropshipApiKey(rawKey);
  return { rawKey, keyPrefix, keyHash };
}

export function generateWebhookSecret(): string {
  return `whsec_${crypto.randomBytes(24).toString("hex")}`;
}

export function hashRequestPayload(payload: unknown): string {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(payload))
    .digest("hex");
}

/**
 * Strict SSRF protection for external webhook URLs and external shipping label URLs.
 * Only allows public HTTPS URLs (blocks localhost, RFC1918 private IPs, link-local metadata, credentials).
 */
export function isSafeExternalHttpsUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1000) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port && parsed.port !== "443") return false;

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "0.0.0.0" ||
    host === "[::1]" ||
    host === "::1"
  ) {
    return false;
  }

  // Block IPv4 private, loopback, link-local, metadata ranges
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 192 && b === 168) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      return false;
    }
  }
  // Block raw IPv6 literals
  if (host.startsWith("[") || host.includes(":")) return false;

  return true;
}

export function getEffectiveAdminOwnerId(user: SessionUser): string | null {
  if (user.isSuperAdmin) return null; // Super Admin sees all
  return user.role === "ADMIN" ? user.id : (user.ownerAdminId ?? user.id);
}

export function canAccessDropshipPartner(
  user: SessionUser,
  partner: { ownerAdminId: string | null }
): boolean {
  if (user.isSuperAdmin) return true;
  const effectiveOwner = getEffectiveAdminOwnerId(user);
  return Boolean(effectiveOwner && partner.ownerAdminId === effectiveOwner);
}

export function buildDropshipResponse<T>(
  data: T,
  status = 200,
  extraHeaders?: Record<string, string>
) {
  const requestId = `req_${crypto.randomBytes(6).toString("hex")}`;
  return NextResponse.json(
    {
      ok: true,
      data,
      meta: {
        serverTime: new Date().toISOString(),
        requestId,
      },
    },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
        "X-Request-Id": requestId,
        ...extraHeaders,
      },
    }
  );
}

export function buildDropshipError(
  code: string,
  message: string,
  status: number,
  details?: unknown,
  extraHeaders?: Record<string, string>
) {
  const requestId = `req_${crypto.randomBytes(6).toString("hex")}`;
  return NextResponse.json(
    {
      ok: false,
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
      meta: {
        serverTime: new Date().toISOString(),
        requestId,
      },
    },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
        "X-Request-Id": requestId,
        ...extraHeaders,
      },
    }
  );
}

export async function logDropshipApiCall(params: {
  partnerId?: string | null;
  apiKeyId?: string | null;
  method: string;
  endpoint: string;
  statusCode: number;
  errorCode?: string;
  durationMs: number;
  ipAddress?: string;
  meta?: Record<string, unknown>;
}) {
  try {
    await prisma.dropshipApiLog.create({
      data: {
        partnerId: params.partnerId ?? null,
        apiKeyId: params.apiKeyId ?? null,
        method: params.method.slice(0, 10),
        endpoint: params.endpoint.slice(0, 160),
        statusCode: params.statusCode,
        errorCode: (params.errorCode || "").slice(0, 60),
        durationMs: Math.max(0, Math.round(params.durationMs)),
        ipAddress: (params.ipAddress || "").slice(0, 64),
        metaJson: JSON.stringify(params.meta || {}).slice(0, 1500),
      },
    });
  } catch (err) {
    console.error("logDropshipApiCall error:", err);
  }
}

export interface AuthenticatedDropshipContext {
  partner: {
    id: string;
    code: string;
    name: string;
    contactName: string;
    zaloPhone: string;
    status: string;
    ownerAdminId: string | null;
    ownerAdminTag: string;
    ownerAdminColor: string;
    safetyStockBuffer: number;
    packingFeePerItem: number;
    creditLimit: number;
    debtBalance: number;
    rateLimitPerMin: number;
    webhookUrl: string;
    webhookSecret: string;
    webhookEnabled: boolean;
  };
  apiKey: {
    id: string;
    keyPrefix: string;
    scopes: string[];
  };
  ipAddress: string;
  startedAt: number;
  rateHeaders: Record<string, string>;
}

/**
 * Authenticates incoming /api/v1/dropship/* requests using SHA-256 hashed API keys,
 * enforces partner status, key expiry, IP whitelist, scope, and persistent rate limiting.
 */
export async function authenticateDropshipRequest(
  request: Request,
  requiredScope: DropshipScope,
  endpointPath: string,
  options?: { allowQueryApiKey?: boolean }
): Promise<
  | { ctx: AuthenticatedDropshipContext; response: null }
  | { ctx: null; response: NextResponse }
> {
  const startedAt = Date.now();
  const { ipAddress } = getClientMeta(request);

  const authHeader = request.headers.get("authorization") || "";
  const apiKeyHeader = request.headers.get("x-api-key") || "";
  let rawKey = "";
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    rawKey = authHeader.slice(7).trim();
  } else if (apiKeyHeader) {
    rawKey = apiKeyHeader.trim();
  } else if (options?.allowQueryApiKey) {
    try {
      const u = new URL(request.url);
      rawKey = (u.searchParams.get("api_key") || u.searchParams.get("key") || "").trim();
    } catch {
      rawKey = "";
    }
  }

  if (!rawKey || !rawKey.startsWith("lp_live_") || rawKey.length < 32) {
    await logDropshipApiCall({
      method: request.method,
      endpoint: endpointPath,
      statusCode: 401,
      errorCode: "INVALID_API_KEY",
      durationMs: Date.now() - startedAt,
      ipAddress,
    });
    return {
      ctx: null,
      response: buildDropshipError(
        "INVALID_API_KEY",
        "Thiếu hoặc sai API Key. Truyền qua header Authorization: Bearer lp_live_...",
        401
      ),
    };
  }

  const keyHash = hashDropshipApiKey(rawKey);
  const keyRecord = await prisma.dropshipApiKey.findUnique({
    where: { keyHash },
    include: {
      partner: true,
    },
  });

  if (!keyRecord || keyRecord.revokedAt) {
    await logDropshipApiCall({
      partnerId: keyRecord?.partnerId,
      apiKeyId: keyRecord?.id,
      method: request.method,
      endpoint: endpointPath,
      statusCode: 401,
      errorCode: "KEY_REVOKED_OR_UNKNOWN",
      durationMs: Date.now() - startedAt,
      ipAddress,
    });
    return {
      ctx: null,
      response: buildDropshipError(
        "INVALID_API_KEY",
        "API Key không hợp lệ hoặc đã bị thu hồi",
        401
      ),
    };
  }

  if (keyRecord.expiresAt && keyRecord.expiresAt.getTime() < Date.now()) {
    await logDropshipApiCall({
      partnerId: keyRecord.partnerId,
      apiKeyId: keyRecord.id,
      method: request.method,
      endpoint: endpointPath,
      statusCode: 401,
      errorCode: "KEY_EXPIRED",
      durationMs: Date.now() - startedAt,
      ipAddress,
    });
    return {
      ctx: null,
      response: buildDropshipError("KEY_EXPIRED", "API Key đã hết hạn", 401),
    };
  }

  if (keyRecord.partner.status !== "ACTIVE") {
    await logDropshipApiCall({
      partnerId: keyRecord.partnerId,
      apiKeyId: keyRecord.id,
      method: request.method,
      endpoint: endpointPath,
      statusCode: 403,
      errorCode: "PARTNER_SUSPENDED",
      durationMs: Date.now() - startedAt,
      ipAddress,
    });
    return {
      ctx: null,
      response: buildDropshipError(
        "PARTNER_SUSPENDED",
        "Tài khoản đối tác Dropship đang bị tạm khóa. Vui lòng liên hệ Admin qua Zalo.",
        403
      ),
    };
  }

  // Optional IP Whitelist enforcement
  if (keyRecord.ipWhitelist.trim()) {
    const allowedIps = keyRecord.ipWhitelist
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (allowedIps.length > 0 && !allowedIps.includes(ipAddress)) {
      await logDropshipApiCall({
        partnerId: keyRecord.partnerId,
        apiKeyId: keyRecord.id,
        method: request.method,
        endpoint: endpointPath,
        statusCode: 403,
        errorCode: "IP_NOT_ALLOWED",
        durationMs: Date.now() - startedAt,
        ipAddress,
      });
      return {
        ctx: null,
        response: buildDropshipError(
          "IP_NOT_ALLOWED",
          `Địa chỉ IP ${ipAddress} không nằm trong danh sách được phép của API Key này`,
          403
        ),
      };
    }
  }

  // Scope check
  const scopes = keyRecord.scopes
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!scopes.includes(requiredScope)) {
    await logDropshipApiCall({
      partnerId: keyRecord.partnerId,
      apiKeyId: keyRecord.id,
      method: request.method,
      endpoint: endpointPath,
      statusCode: 403,
      errorCode: "INSUFFICIENT_SCOPE",
      durationMs: Date.now() - startedAt,
      ipAddress,
    });
    return {
      ctx: null,
      response: buildDropshipError(
        "INSUFFICIENT_SCOPE",
        `API Key không có quyền '${requiredScope}'`,
        403
      ),
    };
  }

  // Per-partner persistent rate limiting
  const limitPerMin = Math.max(10, Math.min(2000, keyRecord.partner.rateLimitPerMin || 120));
  const rl = await checkRateLimitPersistent(
    `ds-api:${keyRecord.partnerId}`,
    limitPerMin,
    60_000
  );
  const rateHeaders: Record<string, string> = {
    "X-RateLimit-Limit": String(limitPerMin),
    "X-RateLimit-Remaining": String(rl.remaining),
    "X-RateLimit-Reset": String(
      Math.ceil(Date.now() / 1000) + (rl.retryAfterSeconds || 60)
    ),
  };

  if (!rl.allowed) {
    await logDropshipApiCall({
      partnerId: keyRecord.partnerId,
      apiKeyId: keyRecord.id,
      method: request.method,
      endpoint: endpointPath,
      statusCode: 429,
      errorCode: "RATE_LIMITED",
      durationMs: Date.now() - startedAt,
      ipAddress,
    });
    return {
      ctx: null,
      response: buildDropshipError(
        "RATE_LIMITED",
        `Vượt giới hạn ${limitPerMin} request/phút. Vui lòng thử lại sau.`,
        429,
        undefined,
        { ...rateHeaders, "Retry-After": "60" }
      ),
    };
  }

  // Update lastUsedAt (non-blocking if within 60s of previous update)
  const shouldTouch =
    !keyRecord.lastUsedAt ||
    Date.now() - keyRecord.lastUsedAt.getTime() > 60_000 ||
    keyRecord.lastUsedIp !== ipAddress;
  if (shouldTouch) {
    prisma.dropshipApiKey
      .update({
        where: { id: keyRecord.id },
        data: { lastUsedAt: new Date(), lastUsedIp: ipAddress.slice(0, 64) },
      })
      .catch(() => {});
  }

  return {
    ctx: {
      partner: {
        id: keyRecord.partner.id,
        code: keyRecord.partner.code,
        name: keyRecord.partner.name,
        contactName: keyRecord.partner.contactName,
        zaloPhone: keyRecord.partner.zaloPhone,
        status: keyRecord.partner.status,
        ownerAdminId: keyRecord.partner.ownerAdminId,
        ownerAdminTag: keyRecord.partner.ownerAdminTag,
        ownerAdminColor: keyRecord.partner.ownerAdminColor,
        safetyStockBuffer: keyRecord.partner.safetyStockBuffer,
        packingFeePerItem: keyRecord.partner.packingFeePerItem,
        creditLimit: keyRecord.partner.creditLimit,
        debtBalance: keyRecord.partner.debtBalance,
        rateLimitPerMin: limitPerMin,
        webhookUrl: keyRecord.partner.webhookUrl,
        webhookSecret: keyRecord.partner.webhookSecret,
        webhookEnabled: keyRecord.partner.webhookEnabled,
      },
      apiKey: {
        id: keyRecord.id,
        keyPrefix: keyRecord.keyPrefix,
        scopes,
      },
      ipAddress,
      startedAt,
      rateHeaders,
    },
    response: null,
  };
}

/**
 * Delivers a signed HMAC-SHA256 webhook event to a single Dropship partner and logs the attempt.
 */
export async function deliverWebhookToPartner(params: {
  partnerId: string;
  endpointUrl: string;
  webhookSecret: string;
  eventType:
    | "inventory.updated"
    | "inventory.out_of_stock"
    | "order.status_changed"
    | "webhook.test";
  data: Record<string, unknown>;
  existingDeliveryId?: string;
}): Promise<{ ok: boolean; deliveryId: string; httpStatus?: number; error?: string }> {
  if (!isSafeExternalHttpsUrl(params.endpointUrl)) {
    return {
      ok: false,
      deliveryId: params.existingDeliveryId || "",
      error: "Webhook URL phải là HTTPS công khai hợp lệ (không hỗ trợ IP nội bộ)",
    };
  }

  const timestamp = Math.floor(Date.now() / 1000).toString();
  const payload = {
    event: params.eventType,
    timestamp: new Date().toISOString(),
    data: params.data,
  };
  const payloadStr = JSON.stringify(payload);

  const delivery = params.existingDeliveryId
    ? await prisma.dropshipWebhookDelivery.update({
        where: { id: params.existingDeliveryId },
        data: { attempts: { increment: 1 }, status: "PENDING" },
      })
    : await prisma.dropshipWebhookDelivery.create({
        data: {
          partnerId: params.partnerId,
          eventType: params.eventType,
          endpointUrl: params.endpointUrl,
          payloadJson: payloadStr,
          status: "PENDING",
          attempts: 1,
        },
      });

  const sigBase = `${timestamp}.${payloadStr}`;
  const signature = crypto
    .createHmac("sha256", params.webhookSecret || "lyepet-webhook")
    .update(sigBase)
    .digest("hex");

  const start = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);

  try {
    const res = await fetch(params.endpointUrl, {
      method: "POST",
      redirect: "error",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "LyePet-Dropship-Webhook/1.0",
        "X-LyePet-Event": params.eventType,
        "X-LyePet-Timestamp": timestamp,
        "X-LyePet-Delivery-Id": delivery.id,
        "X-LyePet-Signature": `sha256=${signature}`,
      },
      body: payloadStr,
    });
    const durationMs = Date.now() - start;
    const ok = res.status >= 200 && res.status < 300;
    const errText = ok ? "" : `HTTP ${res.status} ${res.statusText}`.slice(0, 300);

    await prisma.dropshipWebhookDelivery.update({
      where: { id: delivery.id },
      data: {
        status: ok ? "SUCCESS" : "FAILED",
        httpStatus: res.status,
        durationMs,
        lastError: errText,
      },
    });
    return { ok, deliveryId: delivery.id, httpStatus: res.status, error: errText || undefined };
  } catch (err) {
    const durationMs = Date.now() - start;
    const msg =
      err instanceof Error ? err.message.slice(0, 300) : "Webhook request failed";
    await prisma.dropshipWebhookDelivery.update({
      where: { id: delivery.id },
      data: {
        status: "FAILED",
        durationMs,
        lastError: msg,
      },
    });
    return { ok: false, deliveryId: delivery.id, error: msg };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Broadcasts inventory change events to all active Dropship partners with webhooks enabled.
 */
export async function broadcastInventoryWebhook(
  variants: Array<{
    sku: string;
    productCode?: string;
    stockQty: number;
    stockStatus: string;
    wholesalePrice?: number;
  }>
) {
  if (variants.length === 0) return;
  try {
    const partners = await prisma.dropshipPartner.findMany({
      where: {
        status: "ACTIVE",
        webhookEnabled: true,
        webhookUrl: { not: "" },
      },
      select: {
        id: true,
        webhookUrl: true,
        webhookSecret: true,
        safetyStockBuffer: true,
      },
    });
    if (partners.length === 0) return;

    const hasOutOfStock = variants.some((v) => v.stockQty <= 0);
    const eventType = hasOutOfStock ? "inventory.out_of_stock" : "inventory.updated";

    await Promise.allSettled(
      partners.map((p) => {
        const items = variants.map((v) => {
          const avail = Math.max(0, v.stockQty - (p.safetyStockBuffer || 0));
          return {
            sku: v.sku,
            ...(v.productCode ? { productCode: v.productCode } : {}),
            availableQty: avail,
            stockStatus:
              avail <= 0 ? "OUT_OF_STOCK" : avail <= 10 ? "LOW_STOCK" : "IN_STOCK",
            ...(v.wholesalePrice !== undefined ? { unitPrice: v.wholesalePrice } : {}),
          };
        });
        return deliverWebhookToPartner({
          partnerId: p.id,
          endpointUrl: p.webhookUrl,
          webhookSecret: p.webhookSecret,
          eventType,
          data: { items },
        });
      })
    );
  } catch (err) {
    console.error("broadcastInventoryWebhook error:", err);
  }
}
