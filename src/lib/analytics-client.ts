"use client";

export type AnalyticsEventType =
  | "PAGE_VIEW"
  | "VIEW_PRODUCT"
  | "ADD_TO_CART"
  | "BEGIN_CHECKOUT"
  | "PURCHASE";

const VISITOR_STORAGE_KEY = "ptpet_visitor_id_v1";

function getVisitorId(): string {
  if (typeof window === "undefined") return "ssr";
  try {
    let id = window.localStorage.getItem(VISITOR_STORAGE_KEY);
    if (!id) {
      id =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `v-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      window.localStorage.setItem(VISITOR_STORAGE_KEY, id);
    }
    return id;
  } catch {
    return `anon-${Date.now()}`;
  }
}

function detectDeviceType(): "MOBILE" | "DESKTOP" {
  if (typeof window === "undefined") return "DESKTOP";
  return window.innerWidth < 768 ? "MOBILE" : "DESKTOP";
}

export function trackAnalyticsEvent(payload: {
  eventType: AnalyticsEventType;
  path?: string;
  productId?: string;
  productCode?: string;
  sku?: string;
  value?: number;
}) {
  if (typeof window === "undefined") return;
  const path = payload.path || window.location.pathname || "/";
  if (path.startsWith("/admin")) return;

  const body = JSON.stringify({
    visitorId: getVisitorId(),
    eventType: payload.eventType,
    path,
    productId: payload.productId,
    productCode: payload.productCode,
    sku: payload.sku,
    value: Math.max(0, Math.round(payload.value || 0)),
    deviceType: detectDeviceType(),
  });

  try {
    if (navigator.sendBeacon) {
      const blob = new Blob([body], { type: "application/json" });
      navigator.sendBeacon("/api/analytics/track", blob);
      return;
    }
    fetch("/api/analytics/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Non-blocking analytics
  }
}
