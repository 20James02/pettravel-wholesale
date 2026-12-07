import { requireAdminPagePermission } from "@/lib/auth";
import { getFreshWholesaleSettings } from "@/lib/settings";
import { maskSecretToken } from "@/lib/settings-types";
import { AdminSettingsClient } from "@/components/admin/AdminSettingsClient";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  await requireAdminPagePermission("settings:manage");
  const settings = await getFreshWholesaleSettings();
  const botIdPrefix = settings.telegramBotToken.includes(":")
    ? settings.telegramBotToken.split(":")[0]
    : "";
  return (
    <AdminSettingsClient
      initialSettings={{
        ...settings,
        telegramBotToken: "",
      }}
      initialTelegramMasked={maskSecretToken(settings.telegramBotToken)}
      initialHasTelegramToken={Boolean(settings.telegramBotToken.trim())}
      initialTelegramBotId={botIdPrefix}
    />
  );
}
