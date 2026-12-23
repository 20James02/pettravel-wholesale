import { requireAdminPagePermission } from "@/lib/auth";
import { AdminDropshipClient } from "@/components/admin/AdminDropshipClient";

export const dynamic = "force-dynamic";

export default async function AdminDropshipPage() {
  await requireAdminPagePermission("customers:manage");
  return <AdminDropshipClient />;
}
