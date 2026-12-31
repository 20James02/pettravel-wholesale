import crypto from "crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";

export const BCRYPT_ROUNDS = 12;
export const MAX_FAILED_LOGIN_ATTEMPTS = 5;
export const ACCOUNT_LOCK_MINUTES = 15;
export const MAX_INVOICE_PDF_BYTES = 10 * 1024 * 1024; // 10 MB

// Pre-computed dummy hash for constant-time login response when user is not found
export const DUMMY_PASSWORD_HASH =
  "$2b$12$C6UzMDM.H6dfI/f/IKcEeO5P9T9K5k8Q6Q0Q0Q0Q0Q0Q0Q0Q0Q0Q0";

/**
 * Normalize Vietnamese phone numbers to standard 0xxxxxxxxx format.
 * E.g. "+84 909-123-456" -> "0909123456"
 */
export function normalizePhone(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, "").trim();
  if (digits.startsWith("+84")) {
    const rest = digits.slice(3).replace(/\D/g, "").replace(/^0+/, "");
    return "0" + rest;
  }
  if (digits.startsWith("84") && digits.length >= 10 && digits.length <= 13) {
    const rest = digits.slice(2).replace(/\D/g, "").replace(/^0+/, "");
    return "0" + rest;
  }
  return digits.replace(/\D/g, "");
}

export function isValidVnPhone(phone: string): boolean {
  const norm = normalizePhone(phone);
  return /^0\d{8,10}$/.test(norm);
}

/**
 * Validates either a VN phone (for Zalo) or an international E.164 phone (for WhatsApp).
 */
export function isValidContactPhone(
  phone: string,
  channel: "ZALO" | "WHATSAPP" = "ZALO"
): boolean {
  if (isValidVnPhone(phone)) return true;
  if (channel === "WHATSAPP") {
    const digits = phone.replace(/\D/g, "");
    return digits.length >= 8 && digits.length <= 15;
  }
  return false;
}

export function normalizeContactPhone(
  raw: string,
  channel: "ZALO" | "WHATSAPP" = "ZALO"
): string {
  const trimmed = raw.trim();
  if (channel === "WHATSAPP" && trimmed.startsWith("+") && !trimmed.startsWith("+84")) {
    return "+" + trimmed.replace(/\D/g, "");
  }
  const vnNorm = normalizePhone(trimmed);
  if (/^0\d{8,10}$/.test(vnNorm)) return vnNorm;
  const digits = trimmed.replace(/\D/g, "");
  return trimmed.startsWith("+") ? `+${digits}` : digits;
}

/**
 * Strong password schema for user-chosen passwords (first-login change & profile change).
 */
export const strongPasswordSchema = z
  .string()
  .min(8, "Mật khẩu phải có ít nhất 8 ký tự")
  .max(128, "Mật khẩu quá dài")
  .regex(/[A-Z]/, "Mật khẩu phải có ít nhất 1 chữ in hoa")
  .regex(/[a-z]/, "Mật khẩu phải có ít nhất 1 chữ thường")
  .regex(/\d/, "Mật khẩu phải có ít nhất 1 chữ số");

export function evaluatePasswordStrength(password: string): {
  score: number; // 0..4
  checks: {
    minLength: boolean;
    hasUpper: boolean;
    hasLower: boolean;
    hasNumber: boolean;
  };
  isValid: boolean;
} {
  const checks = {
    minLength: password.length >= 8,
    hasUpper: /[A-Z]/.test(password),
    hasLower: /[a-z]/.test(password),
    hasNumber: /\d/.test(password),
  };
  const score = Object.values(checks).filter(Boolean).length;
  return {
    score,
    checks,
    isValid: score === 4,
  };
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(
  password: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function generateSessionToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashToken(rawToken);
  return { rawToken, tokenHash };
}

export function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

/**
 * Generate a readable temporary password for Admin to send to dealers via Zalo.
 */
export function generateTempPassword(): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghjkmnpqrstuvwxyz";
  const digits = "23456789";
  const all = upper + lower + digits;
  const pick = (chars: string) =>
    chars[crypto.randomInt(0, chars.length)];
  const parts = [
    pick(upper),
    pick(lower),
    pick(digits),
    pick(upper),
    pick(lower),
    pick(digits),
    pick(all),
    pick(all),
  ];
  // Shuffle deterministically with crypto.randomInt
  for (let i = parts.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [parts[i], parts[j]] = [parts[j], parts[i]];
  }
  return parts.join("");
}

export function parseUserAgent(ua: string): {
  browser: string;
  os: string;
  deviceType: "MOBILE" | "DESKTOP";
  deviceLabel: string;
} {
  if (!ua) {
    return {
      browser: "Trình duyệt",
      os: "Thiết bị khác",
      deviceType: "DESKTOP",
      deviceLabel: "Trình duyệt không xác định",
    };
  }
  const os = /Windows/i.test(ua)
    ? "Windows"
    : /iPhone|iPad|iOS/i.test(ua)
      ? "iOS"
      : /Android/i.test(ua)
        ? "Android"
        : /Mac OS X|Macintosh/i.test(ua)
          ? "macOS"
          : /Linux/i.test(ua)
            ? "Linux"
            : "Thiết bị khác";

  const browser = /Zalo/i.test(ua)
    ? "Zalo"
    : /FBAN|FBAV|Facebook/i.test(ua)
      ? "Facebook"
      : /Edg\//i.test(ua)
        ? "Edge"
        : /coc_coc_browser/i.test(ua)
          ? "Cốc Cốc"
          : /Chrome\//i.test(ua) && !/Chromium/i.test(ua)
            ? "Chrome"
            : /Safari\//i.test(ua) && !/Chrome\//i.test(ua)
              ? "Safari"
              : /Firefox\//i.test(ua)
                ? "Firefox"
                : "Trình duyệt";

  const deviceType: "MOBILE" | "DESKTOP" =
    /iPhone|iPad|Android|Mobile|Zalo/i.test(ua) ? "MOBILE" : "DESKTOP";

  return {
    browser,
    os,
    deviceType,
    deviceLabel: `${browser} trên ${os}`,
  };
}

export function getClientMeta(request: Request): {
  ipAddress: string;
  userAgent: string;
  deviceLabel: string;
  browser: string;
  os: string;
  deviceType: "MOBILE" | "DESKTOP";
  countryCode: string;
  city: string;
  lat: number | null;
  lng: number | null;
} {
  const forwarded = request.headers.get("x-forwarded-for");
  const ipAddress =
    forwarded?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "127.0.0.1";
  const userAgent = (request.headers.get("user-agent") || "").slice(0, 300);
  const parsedUa = parseUserAgent(userAgent);
  const countryCode = (
    request.headers.get("x-vercel-ip-country") ||
    request.headers.get("cf-ipcountry") ||
    ""
  )
    .trim()
    .toUpperCase()
    .slice(0, 8);
  let city = "";
  const rawCity = (request.headers.get("x-vercel-ip-city") || "").trim();
  if (rawCity) {
    try {
      city = decodeURIComponent(rawCity).slice(0, 80);
    } catch {
      city = rawCity.slice(0, 80);
    }
  }
  const rawLat = parseFloat(request.headers.get("x-vercel-ip-latitude") || "");
  const rawLng = parseFloat(request.headers.get("x-vercel-ip-longitude") || "");
  const lat =
    Number.isFinite(rawLat) && rawLat >= -90 && rawLat <= 90 ? rawLat : null;
  const lng =
    Number.isFinite(rawLng) && rawLng >= -180 && rawLng <= 180 ? rawLng : null;

  return {
    ipAddress,
    userAgent,
    deviceLabel: parsedUa.deviceLabel,
    browser: parsedUa.browser,
    os: parsedUa.os,
    deviceType: parsedUa.deviceType,
    countryCode,
    city,
    lat,
    lng,
  };
}

export function parseDeviceLabel(ua: string): string {
  if (!ua) return "Trình duyệt không xác định";
  const os = /Windows/i.test(ua)
    ? "Windows"
    : /iPhone|iPad|iOS/i.test(ua)
      ? "iOS"
      : /Android/i.test(ua)
        ? "Android"
        : /Mac OS X|Macintosh/i.test(ua)
          ? "macOS"
          : /Linux/i.test(ua)
            ? "Linux"
            : "Thiết bị khác";

  const browser = /Edg\//i.test(ua)
    ? "Edge"
    : /Chrome\//i.test(ua) && !/Chromium/i.test(ua)
      ? "Chrome"
      : /Safari\//i.test(ua) && !/Chrome/i.test(ua)
        ? "Safari"
        : /Firefox\//i.test(ua)
          ? "Firefox"
          : "Trình duyệt";

  return `${browser} trên ${os}`;
}

/**
 * Validate Vietnamese tax code:
 * - 10 digits or 10-3 branch digits (Enterprise, e.g. 0312345678, 0312345678-001, 0312345678001)
 * - 12 digits or 12-3 digits (Household business / Personal ID CCCD per Circular 86/2024/TT-BTC, e.g. 062097004364)
 */
export function isValidTaxCode(raw: string): boolean {
  const cleaned = raw.trim().replace(/\s+/g, "").replace(/[–—]/g, "-");
  return /^(\d{10}|\d{12})(-\d{3})?$/.test(cleaned) || /^\d{13}$/.test(cleaned);
}

/**
 * Check if a user has completed all mandatory e-invoice business fields.
 */
export function hasCompleteInvoiceProfile(profile: {
  businessName?: string | null;
  taxCode?: string | null;
  taxAddress?: string | null;
  invoiceEmail?: string | null;
}): boolean {
  return Boolean(
    profile.businessName?.trim() &&
      profile.taxCode?.trim() &&
      isValidTaxCode(profile.taxCode) &&
      profile.taxAddress?.trim() &&
      profile.invoiceEmail?.trim() &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.invoiceEmail.trim())
  );
}

/**
 * Verify PDF magic bytes (%PDF-) to prevent disguised file uploads.
 */
export function isPdfBuffer(buf: Buffer): boolean {
  if (buf.length < 5) return false;
  return (
    buf[0] === 0x25 && // %
    buf[1] === 0x50 && // P
    buf[2] === 0x44 && // D
    buf[3] === 0x46 && // F
    buf[4] === 0x2d // -
  );
}

export function sanitizeFileName(name: string): string {
  return name
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/_{2,}/g, "_")
    .slice(0, 120);
}

/**
 * Validate internal relative path (prevents open redirect & javascript: XSS).
 * Allows "" or paths starting with single "/" (rejects "//" and "/\").
 */
export function isSafeInternalPath(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  return (
    trimmed.startsWith("/") &&
    !trimmed.startsWith("//") &&
    !trimmed.startsWith("/\\")
  );
}

/**
 * Validate product/variant media URLs: allows "", relative "/..." (not "//"),
 * or valid "https://" URLs. Rejects javascript:, data:, vbscript:, etc.
 */
export function isSafeMediaUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (isSafeInternalPath(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Validate user avatar URLs: allows "", safe media URL, or strict raster base64
 * data URI (JPEG/PNG/WebP only — explicitly rejects image/svg+xml).
 */
export function isSafeAvatarUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (isSafeMediaUrl(trimmed)) return true;
  return /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed);
}

/**
 * Neutralize CSV Formula Injection (CWE-1236) and escape double quotes.
 */
export function escapeCsvCell(val: unknown): string {
  let str = String(val ?? "");
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

/**
 * Cryptographically strong order code: PTW-YYYYMMDD-XXXXXX
 */
export function generateOrderCode(now: Date = new Date()): string {
  // Lock date prefix to Vietnam timezone (UTC+7) so 00:00-06:59 VN orders match the VN calendar day
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const y = parts.find((p) => p.type === "year")?.value || String(now.getFullYear());
  const m = parts.find((p) => p.type === "month")?.value || String(now.getMonth() + 1).padStart(2, "0");
  const d = parts.find((p) => p.type === "day")?.value || String(now.getDate()).padStart(2, "0");
  const datePart = `${y}${m}${d}`;
  const randPart = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `PTW-${datePart}-${randPart}`;
}

/**
 * Strips `unitCost` from order items whenever caller is not Super Admin (`ADMIN`).
 */
export function sanitizeOrderForRole<
  T extends { items?: Array<Record<string, unknown>> },
>(order: T, role: string | undefined | null): T {
  if (role === "ADMIN" || !Array.isArray(order.items)) return order;
  return {
    ...order,
    items: order.items.map((item) => {
      const { unitCost: _omit, ...rest } = item;
      void _omit;
      return rest;
    }),
  };
}

/**
 * Strips `costPrice` from product variants whenever caller is not Super Admin (`ADMIN`).
 */
export function sanitizeProductForRole<
  T extends { variants?: Array<Record<string, unknown>> },
>(product: T, role: string | undefined | null): T {
  if (role === "ADMIN" || !Array.isArray(product.variants)) return product;
  return {
    ...product,
    variants: product.variants.map((v) => {
      const { costPrice: _omit, ...rest } = v;
      void _omit;
      return rest;
    }),
  };
}
