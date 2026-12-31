import { requireAdminPagePermission } from "@/lib/auth";
import { AdminAnalyticsClient } from "@/components/admin/analytics/AdminAnalyticsClient";

export const dynamic = "force-dynamic";

export default async function AdminAnalyticsPage() {
  await requireAdminPagePermission("orders:view");
  return <AdminAnalyticsClient />;
}
