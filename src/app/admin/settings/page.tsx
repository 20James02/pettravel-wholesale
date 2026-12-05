import { requireAdminPagePermission } from "@/lib/auth";
import { getWholesaleSettings } from "@/lib/settings";
import { maskSecretToken } from "@/lib/settings-types";
import { AdminSettingsClient } from "@/components/admin/AdminSettingsClient";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  await requireAdminPagePermission("settings:manage");
  const settings = await getWholesaleSettings();
  return (
    <AdminSettingsClient
      initialSettings={{
        ...settings,
        telegramBotToken: "",
      }}
      initialTelegramMasked={maskSecretToken(settings.telegramBotToken)}
      initialHasTelegramToken={Boolean(settings.telegramBotToken.trim())}
    />
  );
}
