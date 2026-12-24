"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

/**
 * Ensures authenticated DROPSHIP accounts stay strictly inside /dropship
 * and cannot manually navigate into wholesale storefront, cart, checkout, or dealer pages.
 */
export function DropshipRouteGuard() {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!pathname) return;
    const isAllowed =
      pathname === "/dropship" ||
      pathname.startsWith("/dropship/") ||
      pathname === "/login";
    if (!isAllowed) {
      router.replace("/dropship");
    }
  }, [pathname, router]);

  return null;
}
