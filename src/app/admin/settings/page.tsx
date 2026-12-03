import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { getWholesaleSettings } from "@/lib/settings";
import { AdminSettingsClient } from "@/components/admin/AdminSettingsClient";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const user = await getSessionUser();
  if (!user || !hasPermission(user.role, "settings:manage")) {
    redirect("/admin");
  }
  const settings = await getWholesaleSettings();
  return <AdminSettingsClient initialSettings={settings} />;
}
