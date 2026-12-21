import { prisma } from "@/lib/prisma";
import { getFreshWholesaleSettings, getWholesaleSettings } from "@/lib/settings";
import type { WholesaleSettings } from "@/lib/settings-types";
import type { UserRole } from "@/lib/rbac";

export const ADMIN_REF_COOKIE = "ptw_ref";
export const ADMIN_REF_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days
export const ADMIN_REF_SLUG_REGEX = /^[a-z0-9][a-z0-9_-]{1,39}$/;

export type AdminTagColor =
  | "teal"
  | "blue"
  | "violet"
  | "amber"
  | "rose"
  | "emerald"
  | "orange"
  | "slate";

export const ADMIN_TAG_COLORS: Record<
  AdminTagColor,
  { label: string; badgeClass: string; dotClass: string }
> = {
  teal: {
    label: "Xanh ngọc",
    badgeClass: "bg-teal-50 text-teal-700 border-teal-200",
    dotClass: "bg-teal-500",
  },
  blue: {
    label: "Xanh dương",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
    dotClass: "bg-blue-500",
  },
  violet: {
    label: "Tím",
    badgeClass: "bg-violet-50 text-violet-700 border-violet-200",
    dotClass: "bg-violet-500",
  },
  amber: {
    label: "Vàng hổ phách",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    dotClass: "bg-amber-500",
  },
  rose: {
    label: "Hồng đỏ",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
    dotClass: "bg-rose-500",
  },
  emerald: {
    label: "Xanh lá",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    dotClass: "bg-emerald-500",
  },
  orange: {
    label: "Cam",
    badgeClass: "bg-orange-50 text-orange-700 border-orange-200",
    dotClass: "bg-orange-500",
  },
  slate: {
    label: "Xám đá",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
    dotClass: "bg-slate-500",
  },
};

export function normalizeTagColor(raw: string | null | undefined): AdminTagColor {
  if (raw && raw in ADMIN_TAG_COLORS) {
    return raw as AdminTagColor;
  }
  return "teal";
}

export function getAdminTagStyle(color: string | null | undefined) {
  return ADMIN_TAG_COLORS[normalizeTagColor(color)];
}

export function normalizeRefSlug(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export interface ScopedActor {
  id: string;
  role: UserRole;
  isSuperAdmin?: boolean;
  ownerAdminId?: string | null;
}

/**
 * Returns the Admin branch ID that this user belongs to:
 * - ADMIN -> their own userId
 * - Staff (SALES_STAFF / ACCOUNTANT / WAREHOUSE_STAFF) -> their creator Admin's userId
 * - CUSTOMER -> their owning Admin's userId
 */
export function getEffectiveOwnerAdminId(
  actor: ScopedActor | null | undefined
): string | null {
  if (!actor) return null;
  if (actor.role === "ADMIN") return actor.id;
  return actor.ownerAdminId || null;
}

/**
 * Strict Rule A1 + Super Admin God-Mode:
 * - Super Admin can view & mutate ALL orders across the entire system without restriction.
 * - Branch Admin (and their staff) can only mutate orders belonging to their own branch.
 */
export function canMutateOrder(
  actor: ScopedActor,
  order: { ownerAdminId?: string | null }
): boolean {
  if (actor.isSuperAdmin) return true;
  const actorScope = getEffectiveOwnerAdminId(actor);
  if (!actorScope) return false;
  if (order.ownerAdminId) {
    return actorScope === order.ownerAdminId;
  }
  return false;
}

/**
 * Strict customer isolation + Super Admin God-Mode:
 * - Super Admin sees & manages ALL dealers across all branches.
 * - Each branch Admin (and their staff) only sees & manages their own dealers.
 */
export function canManageCustomer(
  actor: ScopedActor,
  customer: { ownerAdminId?: string | null }
): boolean {
  if (actor.isSuperAdmin) return true;
  const actorScope = getEffectiveOwnerAdminId(actor);
  if (!actorScope) return false;
  if (customer.ownerAdminId) {
    return actorScope === customer.ownerAdminId;
  }
  return false;
}

/**
 * Strict lead isolation + Super Admin God-Mode:
 * - Super Admin sees & manages ALL leads across all branches.
 * - Each branch Admin (and their staff) only sees & manages leads from their own link.
 */
export function canManageLead(
  actor: ScopedActor,
  lead: { ownerAdminId?: string | null }
): boolean {
  if (actor.isSuperAdmin) return true;
  const actorScope = getEffectiveOwnerAdminId(actor);
  if (!actorScope) return false;
  if (lead.ownerAdminId) {
    return actorScope === lead.ownerAdminId;
  }
  return false;
}

/**
 * Strict staff isolation + Super Admin Governance:
 * - Nobody can modify/suspend a Super Admin account (and Super Admin is hidden from others).
 * - Super Admin can manage ALL other ADMIN branches and ALL staff across the entire system.
 * - Branch Admin can only manage staff they directly created (target.ownerAdminId === actor.id).
 */
export function canManageStaff(
  actor: ScopedActor,
  target: {
    id: string;
    role: string;
    isSuperAdmin?: boolean;
    ownerAdminId?: string | null;
  }
): boolean {
  if (actor.role !== "ADMIN") return false;
  if (target.id === actor.id) return false;
  if (target.isSuperAdmin) return false;
  if (actor.isSuperAdmin) return true;
  if (target.role === "ADMIN") return false;
  return target.ownerAdminId === actor.id;
}

/**
 * Builds the Prisma `where` clause for Leads / Customers lists:
 * - Super Admin -> `{}` (unrestricted full visibility across all branches)
 * - Branch Admin / Staff -> strictly `{ ownerAdminId: actorScope }`
 */
export function buildOwnedScopeWhere(actor: ScopedActor) {
  if (actor.isSuperAdmin) {
    return {};
  }
  const actorScope = getEffectiveOwnerAdminId(actor);
  if (!actorScope) {
    return { ownerAdminId: "__NONE__" };
  }
  return { ownerAdminId: actorScope };
}

/**
 * Ensures an ADMIN account has an AdminProfile row (auto-generates unique refSlug & tagName).
 */
export async function ensureAdminProfile(admin: {
  id: string;
  fullName: string;
  phone: string;
}) {
  const existing = await prisma.adminProfile.findUnique({
    where: { userId: admin.id },
  });
  if (existing) return existing;

  const baseSlug =
    normalizeRefSlug(admin.fullName) ||
    `admin-${admin.phone.replace(/\D/g, "").slice(-4) || admin.id.slice(-4)}`;

  let candidate = baseSlug.length >= 2 ? baseSlug : `admin-${admin.id.slice(-4)}`;
  for (let attempt = 0; attempt < 10; attempt++) {
    const taken = await prisma.adminProfile.findUnique({
      where: { refSlug: candidate },
      select: { userId: true },
    });
    if (!taken) break;
    candidate = `${baseSlug.slice(0, 32)}-${Math.floor(100 + Math.random() * 900)}`;
  }

  const tagName = admin.fullName.trim().slice(0, 40) || "Admin";
  return prisma.adminProfile.create({
    data: {
      userId: admin.id,
      refSlug: candidate,
      tagName,
      tagColor: "teal",
      zaloName: admin.fullName.trim().slice(0, 100),
      zaloPhone: admin.phone,
      supportHotline: admin.phone,
    },
  });
}

/**
 * Resolves the immutable tag snapshot for an order given its ownerAdminId.
 */
export async function getAdminOrderTagSnapshot(
  ownerAdminId: string | null | undefined
): Promise<{ ownerAdminTag: string; ownerAdminColor: string }> {
  if (!ownerAdminId) {
    return { ownerAdminTag: "", ownerAdminColor: "" };
  }
  const admin = await prisma.user.findUnique({
    where: { id: ownerAdminId },
    select: {
      id: true,
      fullName: true,
      phone: true,
      adminProfile: { select: { tagName: true, tagColor: true } },
    },
  });
  if (!admin) return { ownerAdminTag: "", ownerAdminColor: "" };
  if (admin.adminProfile) {
    return {
      ownerAdminTag: admin.adminProfile.tagName || admin.fullName,
      ownerAdminColor: normalizeTagColor(admin.adminProfile.tagColor),
    };
  }
  return {
    ownerAdminTag: admin.fullName.slice(0, 40),
    ownerAdminColor: "teal",
  };
}

export interface ResolvedVisitorContext {
  settings: WholesaleSettings;
  resolvedAdminId: string | null;
  resolvedRefSlug: string;
  resolvedTagName: string;
  resolvedTagColor: AdminTagColor;
  isLockedToAccount: boolean;
}

type CachedProfileRecord = {
  userId: string;
  refSlug: string;
  tagName: string;
  tagColor: string;
  zaloPhone: string;
  zaloName: string;
  zaloSampleMessage: string;
  zaloGroupUrl: string;
  whatsappPhone: string;
  whatsappName: string;
  whatsappSampleMessage: string;
  whatsappGroupUrl: string;
  supportHotline: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountName: string;
};

const PROFILE_CACHE_TTL_MS = 30_000;
const profileByUserIdCache = new Map<
  string,
  { value: CachedProfileRecord | null; expiresAt: number }
>();
const profileBySlugCache = new Map<
  string,
  { value: CachedProfileRecord | null; expiresAt: number }
>();
let defaultOrganicAdminCache: {
  value: { userId: string; refSlug: string; tagName: string; tagColor: AdminTagColor } | null;
  expiresAt: number;
} | null = null;

export function invalidateAdminProfileCache() {
  profileByUserIdCache.clear();
  profileBySlugCache.clear();
  defaultOrganicAdminCache = null;
}

/**
 * Resolves the default Branch Admin assigned to organic registrations from the root URL
 * (visitors without a branch referral cookie). Defaults to James Admin (0989626638 / tag "James"),
 * configurable via DEFAULT_ORGANIC_ADMIN_ID env var.
 */
export async function getDefaultOrganicAdmin(): Promise<{
  userId: string;
  refSlug: string;
  tagName: string;
  tagColor: AdminTagColor;
} | null> {
  const now = Date.now();
  if (defaultOrganicAdminCache && defaultOrganicAdminCache.expiresAt > now) {
    return defaultOrganicAdminCache.value;
  }

  const envId = process.env.DEFAULT_ORGANIC_ADMIN_ID?.trim();
  const candidates = await prisma.user.findMany({
    where: {
      role: "ADMIN",
      isSuperAdmin: false,
      isActive: true,
      status: "ACTIVE",
    },
    select: {
      id: true,
      fullName: true,
      phone: true,
      adminProfile: {
        select: { refSlug: true, tagName: true, tagColor: true },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  const picked =
    (envId ? candidates.find((c) => c.id === envId) : undefined) ||
    candidates.find((c) => c.phone === "0989626638") ||
    candidates.find((c) =>
      (c.adminProfile?.tagName || c.fullName).toLowerCase().includes("james")
    ) ||
    candidates.find((c) => Boolean(c.adminProfile)) ||
    candidates[0];

  const resolved = picked
    ? {
        userId: picked.id,
        refSlug: picked.adminProfile?.refSlug || "",
        tagName: picked.adminProfile?.tagName || picked.fullName,
        tagColor: normalizeTagColor(picked.adminProfile?.tagColor),
      }
    : null;

  defaultOrganicAdminCache = {
    value: resolved,
    expiresAt: now + PROFILE_CACHE_TTL_MS,
  };
  return resolved;
}

async function getCachedProfileByUserId(
  userId: string
): Promise<CachedProfileRecord | null> {
  const now = Date.now();
  const hit = profileByUserIdCache.get(userId);
  if (hit && hit.expiresAt > now) return hit.value;

  const found = await prisma.adminProfile.findFirst({
    where: {
      userId,
      user: { role: "ADMIN", isActive: true, status: "ACTIVE" },
    },
    select: {
      userId: true,
      refSlug: true,
      tagName: true,
      tagColor: true,
      zaloPhone: true,
      zaloName: true,
      zaloSampleMessage: true,
      zaloGroupUrl: true,
      whatsappPhone: true,
      whatsappName: true,
      whatsappSampleMessage: true,
      whatsappGroupUrl: true,
      supportHotline: true,
      bankName: true,
      bankAccountNumber: true,
      bankAccountName: true,
    },
  });
  profileByUserIdCache.set(userId, {
    value: found,
    expiresAt: now + PROFILE_CACHE_TTL_MS,
  });
  return found;
}

async function getCachedProfileBySlug(
  cleanSlug: string
): Promise<CachedProfileRecord | null> {
  const now = Date.now();
  const hit = profileBySlugCache.get(cleanSlug);
  if (hit && hit.expiresAt > now) return hit.value;

  const found = await prisma.adminProfile.findFirst({
    where: {
      refSlug: cleanSlug,
      isLinkActive: true,
      user: { role: "ADMIN", isSuperAdmin: false, isActive: true, status: "ACTIVE" },
    },
    select: {
      userId: true,
      refSlug: true,
      tagName: true,
      tagColor: true,
      zaloPhone: true,
      zaloName: true,
      zaloSampleMessage: true,
      zaloGroupUrl: true,
      whatsappPhone: true,
      whatsappName: true,
      whatsappSampleMessage: true,
      whatsappGroupUrl: true,
      supportHotline: true,
      bankName: true,
      bankAccountNumber: true,
      bankAccountName: true,
    },
  });
  profileBySlugCache.set(cleanSlug, {
    value: found,
    expiresAt: now + PROFILE_CACHE_TTL_MS,
  });
  return found;
}

/**
 * Resolves the effective Bank Account for a specific order (Admin override -> Global Warehouse fallback).
 */
export async function resolveOrderBankInfo(
  ownerAdminId: string | null | undefined
): Promise<{
  bankName: string;
  accountNo: string;
  accountName: string;
}> {
  const base = await getWholesaleSettings();
  if (ownerAdminId) {
    const prof = await getCachedProfileByUserId(ownerAdminId);
    if (prof && prof.bankAccountNumber.trim()) {
      return {
        bankName: prof.bankName.trim() || base.bankName,
        accountNo: prof.bankAccountNumber.trim(),
        accountName: prof.bankAccountName.trim() || base.bankAccountName,
      };
    }
  }
  return {
    bankName: base.bankName,
    accountNo: base.bankAccountNumber,
    accountName: base.bankAccountName,
  };
}

/**
 * Core Storefront Attribution Resolver (Enforces Rules A2 & A3, with 30s TTL cache):
 * 1. Logged-in CUSTOMER with ownerAdminId -> HARD-LOCKED to that Admin's profile (ignores ref cookie).
 * 2. Guest (or unassigned customer) with valid active `ptw_ref` cookie -> uses that Admin's profile (Last-Click).
 * 3. Fallback -> Global Warehouse Settings.
 */
export async function resolveEffectiveSettingsForVisitor(params: {
  sessionUser?: {
    id: string;
    role: UserRole;
    ownerAdminId?: string | null;
  } | null;
  refSlugCookie?: string | null;
}): Promise<ResolvedVisitorContext> {
  const baseSettings = await getWholesaleSettings();

  let profile: CachedProfileRecord | null = null;
  let isLockedToAccount = false;

  // Priority 1: Logged-in customer locked to their owning Admin
  if (
    params.sessionUser?.role === "CUSTOMER" &&
    params.sessionUser.ownerAdminId
  ) {
    const found = await getCachedProfileByUserId(params.sessionUser.ownerAdminId);
    if (found) {
      profile = found;
      isLockedToAccount = true;
    }
  }

  // Priority 2: Guest referral cookie (Last-Click)
  if (!profile && params.refSlugCookie) {
    const cleanSlug = params.refSlugCookie.trim().toLowerCase();
    if (ADMIN_REF_SLUG_REGEX.test(cleanSlug)) {
      const found = await getCachedProfileBySlug(cleanSlug);
      if (found) {
        profile = found;
      }
    }
  }

  if (!profile) {
    return {
      settings: baseSettings,
      resolvedAdminId: null,
      resolvedRefSlug: "",
      resolvedTagName: "",
      resolvedTagColor: "teal",
      isLockedToAccount: false,
    };
  }

  // Merge non-empty overrides onto global Warehouse settings (Rule A2: bank falls back to global if blank)
  const merged: WholesaleSettings = {
    ...baseSettings,
    zaloPhone: profile.zaloPhone.trim() || baseSettings.zaloPhone,
    zaloName: profile.zaloName.trim() || baseSettings.zaloName,
    zaloSampleMessage:
      profile.zaloSampleMessage.trim() || baseSettings.zaloSampleMessage,
    zaloGroupUrl: profile.zaloGroupUrl.trim() || baseSettings.zaloGroupUrl,
    whatsappPhone: profile.whatsappPhone.trim() || baseSettings.whatsappPhone,
    whatsappName: profile.whatsappName.trim() || baseSettings.whatsappName,
    whatsappSampleMessage:
      profile.whatsappSampleMessage.trim() ||
      baseSettings.whatsappSampleMessage,
    whatsappGroupUrl:
      profile.whatsappGroupUrl.trim() || baseSettings.whatsappGroupUrl,
    supportHotline:
      profile.supportHotline.trim() ||
      profile.zaloPhone.trim() ||
      baseSettings.supportHotline,
    bankName: profile.bankName.trim() || baseSettings.bankName,
    bankAccountNumber:
      profile.bankAccountNumber.trim() || baseSettings.bankAccountNumber,
    bankAccountName:
      profile.bankAccountName.trim() || baseSettings.bankAccountName,
  };

  return {
    settings: merged,
    resolvedAdminId: profile.userId,
    resolvedRefSlug: profile.refSlug,
    resolvedTagName: profile.tagName,
    resolvedTagColor: normalizeTagColor(profile.tagColor),
    isLockedToAccount,
  };
}

/**
 * Resolves the Telegram destination for a given ownerAdminId:
 * - If ownerAdminId has configured private Telegram botToken + chatId -> sends ONLY to that Admin's Telegram.
 * - If ownerAdminId is null (Organic) -> sends to Global Warehouse Telegram.
 * - If ownerAdminId is set but hasn't configured private Telegram yet -> falls back to Global Warehouse Telegram so no order/lead is ever silently missed.
 */
export async function resolveTelegramDestination(
  ownerAdminId: string | null | undefined,
  eventKind: "order" | "cancel" | "lead"
): Promise<{ botToken: string; chatId: string; tagName: string } | null> {
  if (ownerAdminId) {
    const profile = await prisma.adminProfile.findUnique({
      where: { userId: ownerAdminId },
      select: {
        tagName: true,
        telegramBotToken: true,
        telegramChatId: true,
        telegramAlertOnOrder: true,
        telegramAlertOnCancel: true,
        telegramAlertOnLead: true,
      },
    });
    if (profile) {
      const enabled =
        eventKind === "order"
          ? profile.telegramAlertOnOrder
          : eventKind === "cancel"
            ? profile.telegramAlertOnCancel
            : profile.telegramAlertOnLead;
      if (
        enabled &&
        profile.telegramBotToken.trim() &&
        profile.telegramChatId.trim()
      ) {
        return {
          botToken: profile.telegramBotToken.trim(),
          chatId: profile.telegramChatId.trim(),
          tagName: profile.tagName,
        };
      }
      // If Admin explicitly disabled this alert type AND has a bot configured, respect their opt-out
      if (
        !enabled &&
        profile.telegramBotToken.trim() &&
        profile.telegramChatId.trim()
      ) {
        return null;
      }
    }
  }

  // Fallback to global Warehouse Telegram
  const globalSettings = await getFreshWholesaleSettings();
  const globalEnabled =
    eventKind === "order"
      ? globalSettings.telegramAlertOnOrder
      : eventKind === "cancel"
        ? globalSettings.telegramAlertOnCancel
        : true;
  if (
    !globalEnabled ||
    !globalSettings.telegramBotToken.trim() ||
    !globalSettings.telegramChatId.trim()
  ) {
    return null;
  }
  return {
    botToken: globalSettings.telegramBotToken.trim(),
    chatId: globalSettings.telegramChatId.trim(),
    tagName: "",
  };
}
