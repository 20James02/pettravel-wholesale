import { cache } from "react";
import { prisma } from "@/lib/prisma";
import {
  DEFAULT_WHOLESALE_SETTINGS,
  type WholesaleSettings,
} from "@/lib/settings-types";

export { DEFAULT_WHOLESALE_SETTINGS, type WholesaleSettings };

const SETTINGS_KEY = "wholesale_config";
const SETTINGS_TTL_MS = 15_000;

let cachedSettings: WholesaleSettings | null = null;
let cachedSettingsAt = 0;

/**
 * Always reads the latest settings directly from PostgreSQL (bypassing Lambda memory cache)
 * and refreshes the local instance cache. Use this for Admin Settings read/write & Telegram alerts.
 */
export async function getFreshWholesaleSettings(): Promise<WholesaleSettings> {
  const now = Date.now();
  try {
    const row = await prisma.systemSetting.findUnique({
      where: { key: SETTINGS_KEY },
    });
    if (!row) {
      cachedSettings = DEFAULT_WHOLESALE_SETTINGS;
      cachedSettingsAt = now;
      return DEFAULT_WHOLESALE_SETTINGS;
    }
    const parsed = JSON.parse(row.valueJson) as Partial<WholesaleSettings>;
    const merged: WholesaleSettings = {
      ...DEFAULT_WHOLESALE_SETTINGS,
      ...parsed,
    };
    cachedSettings = merged;
    cachedSettingsAt = now;
    return merged;
  } catch {
    return cachedSettings || DEFAULT_WHOLESALE_SETTINGS;
  }
}

export const getWholesaleSettings = cache(
  async (): Promise<WholesaleSettings> => {
    const now = Date.now();
    if (cachedSettings && now - cachedSettingsAt < SETTINGS_TTL_MS) {
      return cachedSettings;
    }
    return getFreshWholesaleSettings();
  }
);

export async function saveWholesaleSettings(
  partial: Partial<WholesaleSettings>
): Promise<WholesaleSettings> {
  const current = await getFreshWholesaleSettings();
  const next: WholesaleSettings = {
    ...current,
    ...partial,
  };
  await prisma.systemSetting.upsert({
    where: { key: SETTINGS_KEY },
    update: { valueJson: JSON.stringify(next) },
    create: { key: SETTINGS_KEY, valueJson: JSON.stringify(next) },
  });
  cachedSettings = next;
  cachedSettingsAt = Date.now();
  return next;
}
