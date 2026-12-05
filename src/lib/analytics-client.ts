"use client";

export type AnalyticsEventType =
  | "PAGE_VIEW"
  | "VIEW_PRODUCT"
  | "ADD_TO_CART"
  | "BEGIN_CHECKOUT"
  | "PURCHASE"
  | "SEARCH";

const VISITOR_STORAGE_KEY = "ptpet_visitor_id_v1";
const ATTRIBUTION_STORAGE_KEY = "lyepet_utm_v1";

export interface AttributionParams {
  referrer: string;
  utmSource: string;
  utmCampaign: string;
}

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

function extractReferrerHost(): string {
  if (typeof document === "undefined" || !document.referrer) return "";
  try {
    const refUrl = new URL(document.referrer);
    if (
      typeof window !== "undefined" &&
      refUrl.hostname === window.location.hostname
    ) {
      return "";
    }
    return refUrl.hostname.slice(0, 120);
  } catch {
    return "";
  }
}

export function getAttributionParams(): AttributionParams {
  if (typeof window === "undefined") {
    return { referrer: "", utmSource: "", utmCampaign: "" };
  }
  try {
    const params = new URLSearchParams(window.location.search);
    const urlUtmSource = (params.get("utm_source") || "").trim().slice(0, 60);
    const urlUtmCampaign = (params.get("utm_campaign") || "").trim().slice(0, 80);
    const refHost = extractReferrerHost();

    const storedRaw = window.sessionStorage.getItem(ATTRIBUTION_STORAGE_KEY);
    let stored: AttributionParams = {
      referrer: "",
      utmSource: "",
      utmCampaign: "",
    };
    if (storedRaw) {
      try {
        stored = { ...stored, ...JSON.parse(storedRaw) };
      } catch {
        // ignore invalid json
      }
    }

    const next: AttributionParams = {
      referrer: stored.referrer || refHost,
      utmSource: urlUtmSource || stored.utmSource,
      // If a fresh utm_source arrives in URL, reset campaign to match it instead of mixing old campaign
      utmCampaign: urlUtmSource
        ? urlUtmCampaign
        : urlUtmCampaign || stored.utmCampaign,
    };

    if (
      next.referrer !== stored.referrer ||
      next.utmSource !== stored.utmSource ||
      next.utmCampaign !== stored.utmCampaign
    ) {
      window.sessionStorage.setItem(
        ATTRIBUTION_STORAGE_KEY,
        JSON.stringify(next)
      );
    }
    return next;
  } catch {
    return { referrer: "", utmSource: "", utmCampaign: "" };
  }
}

export function trackAnalyticsEvent(payload: {
  eventType: AnalyticsEventType;
  path?: string;
  productId?: string;
  productCode?: string;
  sku?: string;
  searchQuery?: string;
  resultCount?: number;
  value?: number;
}) {
  if (typeof window === "undefined") return;
  const path = payload.path || window.location.pathname || "/";
  if (path.startsWith("/admin")) return;

  const attr = getAttributionParams();
  const body = JSON.stringify({
    visitorId: getVisitorId(),
    eventType: payload.eventType,
    path,
    productId: payload.productId,
    productCode: payload.productCode,
    sku: payload.sku,
    searchQuery: payload.searchQuery,
    resultCount:
      typeof payload.resultCount === "number" ? payload.resultCount : undefined,
    referrer: attr.referrer,
    utmSource: attr.utmSource,
    utmCampaign: attr.utmCampaign,
    value: Math.max(0, Math.round(payload.value || 0)),
    deviceType: detectDeviceType(),
  });

  try {
    if (navigator.sendBeacon) {
      const blob = new Blob([body], { type: "application/json" });
      if (navigator.sendBeacon("/api/analytics/track", blob)) {
        return;
      }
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
