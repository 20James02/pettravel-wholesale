"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { trackAnalyticsEvent } from "@/lib/analytics-client";

export function AnalyticsTracker() {
  const pathname = usePathname();
  const lastTrackedRef = useRef<{ path: string; ts: number }>({ path: "", ts: 0 });

  useEffect(() => {
    if (!pathname || pathname.startsWith("/admin")) return;
    const now = Date.now();
    // Deduplicate rapid duplicate mounts on same route within 2s
    if (
      lastTrackedRef.current.path === pathname &&
      now - lastTrackedRef.current.ts < 2000
    ) {
      return;
    }
    lastTrackedRef.current = { path: pathname, ts: now };

    trackAnalyticsEvent({ eventType: "PAGE_VIEW", path: pathname });
    if (pathname === "/checkout") {
      trackAnalyticsEvent({ eventType: "BEGIN_CHECKOUT", path: pathname });
    }
  }, [pathname]);

  return null;
}
