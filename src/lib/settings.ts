import { prisma } from "@/lib/prisma";
import {
  DEFAULT_WHOLESALE_SETTINGS,
  type WholesaleSettings,
} from "@/lib/settings-types";

export { DEFAULT_WHOLESALE_SETTINGS, type WholesaleSettings };

const SETTINGS_KEY = "wholesale_config";

export async function getWholesaleSettings(): Promise<WholesaleSettings> {
  try {
    const row = await prisma.systemSetting.findUnique({
      where: { key: SETTINGS_KEY },
    });
    if (!row) return DEFAULT_WHOLESALE_SETTINGS;
    const parsed = JSON.parse(row.valueJson) as Partial<WholesaleSettings>;
    return {
      ...DEFAULT_WHOLESALE_SETTINGS,
      ...parsed,
    };
  } catch {
    return DEFAULT_WHOLESALE_SETTINGS;
  }
}

export async function saveWholesaleSettings(
  partial: Partial<WholesaleSettings>
): Promise<WholesaleSettings> {
  const current = await getWholesaleSettings();
  const next: WholesaleSettings = {
    ...current,
    ...partial,
  };
  await prisma.systemSetting.upsert({
    where: { key: SETTINGS_KEY },
    update: { valueJson: JSON.stringify(next) },
    create: { key: SETTINGS_KEY, valueJson: JSON.stringify(next) },
  });
  return next;
}
