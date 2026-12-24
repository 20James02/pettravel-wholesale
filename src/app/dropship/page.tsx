import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { isAdminPortalRole } from "@/lib/rbac";
import { DropshipPortalClient } from "@/components/dropship/DropshipPortalClient";

export const dynamic = "force-dynamic";

export default async function DropshipPortalPage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login?next=/dropship");
  }
  if (user.role !== "DROPSHIP") {
    redirect(isAdminPortalRole(user.role) ? "/admin/dropship" : "/");
  }

  return <DropshipPortalClient />;
}
