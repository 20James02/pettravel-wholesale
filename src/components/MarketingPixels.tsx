"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";

const GA4_RE = /^G-[A-Z0-9]{6,16}$/;
const META_RE = /^\d{10,20}$/;
const TIKTOK_RE = /^[A-Z0-9]{10,30}$/;

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    fbq?: (...args: unknown[]) => void;
    ttq?: { track?: (event: string, data?: Record<string, unknown>) => void };
  }
}

export function firePixelEvent(
  eventName: "Lead" | "ViewContent" | "AddToCart" | "Purchase",
  params?: Record<string, string | number | string[] | undefined>
) {
  if (typeof window === "undefined") return;
  try {
    const cleanParams: Record<string, unknown> = {};
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        if (v !== undefined) cleanParams[k] = v;
      }
    }
    if (window.gtag) {
      const gaEvent =
        eventName === "Lead"
          ? "generate_lead"
          : eventName === "AddToCart"
            ? "add_to_cart"
            : eventName === "Purchase"
              ? "purchase"
              : "view_item";
      window.gtag("event", gaEvent, cleanParams);
    }
    if (window.fbq) {
      window.fbq("track", eventName, cleanParams);
    }
    if (window.ttq?.track) {
      const ttEvent =
        eventName === "Lead"
          ? "SubmitForm"
          : eventName === "AddToCart"
            ? "AddToCart"
            : eventName === "Purchase"
              ? "CompletePayment"
              : "ViewContent";
      window.ttq.track(ttEvent, cleanParams);
    }
  } catch {
    // Non-blocking
  }
}

export function MarketingPixels({
  ga4MeasurementId,
  metaPixelId,
  tiktokPixelId,
}: {
  ga4MeasurementId?: string;
  metaPixelId?: string;
  tiktokPixelId?: string;
}) {
  const pathname = usePathname();
  // Never fire ad pixels on Admin portal routes
  if (pathname?.startsWith("/admin")) return null;

  const ga4 = (ga4MeasurementId || "").trim().toUpperCase();
  const meta = (metaPixelId || "").trim();
  const tiktok = (tiktokPixelId || "").trim().toUpperCase();

  const validGa4 = GA4_RE.test(ga4) ? ga4 : "";
  const validMeta = META_RE.test(meta) ? meta : "";
  const validTiktok = TIKTOK_RE.test(tiktok) ? tiktok : "";

  if (!validGa4 && !validMeta && !validTiktok) return null;

  return (
    <>
      {validGa4 && (
        <>
          <Script
            src={`https://www.googletagmanager.com/gtag/js?id=${validGa4}`}
            strategy="afterInteractive"
          />
          <Script id="ga4-init" strategy="afterInteractive">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${validGa4}');`}
          </Script>
        </>
      )}

      {validMeta && (
        <Script id="meta-pixel-init" strategy="afterInteractive">
          {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${validMeta}');fbq('track','PageView');`}
        </Script>
      )}

      {validTiktok && (
        <Script id="tiktok-pixel-init" strategy="afterInteractive">
          {`!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie"];ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.load=function(e,n){var i="https://analytics.tiktok.com/i18n/pixel/events.js";ttq._i=ttq._i||{};ttq._i[e]=[];ttq._i[e]._u=i;ttq._t=ttq._t||{};ttq._t[e]=+new Date;ttq._o=ttq._o||{};ttq._o[e]=n||{};var o=document.createElement("script");o.type="text/javascript";o.async=!0;o.src=i+"?sdkid="+e+"&lib="+t;var a=document.getElementsByTagName("script")[0];a.parentNode.insertBefore(o,a)};ttq.load('${validTiktok}');ttq.page();}(window,document,'ttq');`}
        </Script>
      )}
    </>
  );
}
