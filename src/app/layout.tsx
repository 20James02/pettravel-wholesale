import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import { Be_Vietnam_Pro } from "next/font/google";
import "./globals.css";
import { canAccessWholesale, getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Header } from "@/components/Header";
import { CartDrawer } from "@/components/CartDrawer";
import { MobileBottomNav } from "@/components/MobileBottomNav";
import { ForceChangePasswordModal } from "@/components/ForceChangePasswordModal";
import { I18nProvider } from "@/components/I18nProvider";
import { SettingsProvider } from "@/components/SettingsProvider";
import { MotionProvider, MotionPageTransition } from "@/components/MotionProvider";
import { AnalyticsTracker } from "@/components/AnalyticsTracker";
import { MarketingPixels } from "@/components/MarketingPixels";
import { CartSyncManager } from "@/components/CartSyncManager";
import { ContactChannelProvider } from "@/components/ContactChannelProvider";
import { WelcomeLanguageModal } from "@/components/WelcomeLanguageModal";
import { DropshipRouteGuard } from "@/components/dropship/DropshipRouteGuard";
import { normalizeGeoCountry } from "@/lib/contact-channel";
import {
  DEFAULT_WHOLESALE_SETTINGS,
  getWholesaleSettings,
} from "@/lib/settings";
import {
  ADMIN_REF_COOKIE,
  resolveEffectiveSettingsForVisitor,
} from "@/lib/admin-scope";
import { sanitizePublicSettings } from "@/lib/settings-types";
import { buildOrganizationJsonLd, safeJsonLd } from "@/lib/seo";
import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE,
  isValidLocale,
  type Locale,
} from "@/lib/i18n/config";

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: "#0f766e",
};

function resolveSiteUrl(): string {
  if (process.env.NEXT_PUBLIC_SITE_URL) {
    return process.env.NEXT_PUBLIC_SITE_URL;
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }
  return "https://wholesale.lyepet.com";
}

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getWholesaleSettings();
  const siteUrl = resolveSiteUrl();
  const title =
    settings.ogTitle?.trim() || DEFAULT_WHOLESALE_SETTINGS.ogTitle;
  const description =
    settings.ogDescription?.trim() || DEFAULT_WHOLESALE_SETTINGS.ogDescription;
  const imageUrl = settings.ogImageUrl?.trim() || "/brand-logo.png";

  return {
    metadataBase: new URL(siteUrl),
    title,
    description,
    openGraph: {
      type: "website",
      locale: "vi_VN",
      url: "/",
      siteName: "LyePet WholeSale",
      title,
      description,
      images: [
        {
          url: imageUrl,
          width: 1200,
          height: 630,
          alt: title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [imageUrl],
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [user, cookieStore, headerStore] = await Promise.all([
    getSessionUser().catch(() => null),
    cookies(),
    headers(),
  ]);
  const resolvedContext = await resolveEffectiveSettingsForVisitor({
    sessionUser: user,
    refSlugCookie: cookieStore.get(ADMIN_REF_COOKIE)?.value || null,
  });
  const initialSettings = sanitizePublicSettings(resolvedContext.settings);
  const rawLocale = cookieStore.get(LOCALE_COOKIE)?.value;
  const hasLocaleCookie = isValidLocale(rawLocale);
  const initialLocale: Locale = hasLocaleCookie
    ? rawLocale
    : DEFAULT_LOCALE;
  const geoCountry = normalizeGeoCountry(
    headerStore.get("x-vercel-ip-country") ||
      headerStore.get("cf-ipcountry") ||
      "VN"
  );

  const unreadNotifications = user
    ? await prisma.notification
        .count({
          where: { userId: user.id, isRead: false },
        })
        .catch(() => 0)
    : 0;

  return (
    <html lang={initialLocale} className={beVietnamPro.variable}>
      <body className="min-h-screen bg-slate-50 font-sans text-slate-900 antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: safeJsonLd(buildOrganizationJsonLd(initialSettings.zaloPhone)),
          }}
        />
        <MotionProvider>
          <SettingsProvider initialSettings={initialSettings}>
            <I18nProvider initialLocale={initialLocale}>
              <ContactChannelProvider
                initialGeoCountry={geoCountry}
                initialHasLocaleCookie={hasLocaleCookie}
              >
              {user?.role === "DROPSHIP" && <DropshipRouteGuard />}
              {user?.role !== "DROPSHIP" && (
                <Header user={user} unreadNotifications={unreadNotifications} />
              )}
              <AnalyticsTracker />
              <MarketingPixels
                ga4MeasurementId={initialSettings.ga4MeasurementId}
                metaPixelId={initialSettings.metaPixelId}
                tiktokPixelId={initialSettings.tiktokPixelId}
              />
              <main
                className={
                  user?.role === "DROPSHIP"
                    ? "mx-auto w-full max-w-[1440px] overflow-x-clip px-3 py-3 pb-24 sm:px-6 sm:py-4 lg:px-8 lg:pb-10"
                    : "mx-auto w-full max-w-[1440px] overflow-x-clip px-3 py-4 pb-36 sm:px-6 sm:py-5 lg:px-8 lg:pb-10 print:max-w-none print:p-0"
                }
              >
                <MotionPageTransition>{children}</MotionPageTransition>
              </main>
              {user?.role !== "DROPSHIP" && (
                <>
                  <CartDrawer
                    isAuthenticated={canAccessWholesale(user)}
                    allowBelowMinOrder={Boolean(user?.allowBelowMinOrder)}
                  />
                  <CartSyncManager
                    isAuthenticated={canAccessWholesale(user)}
                    userId={user?.id}
                  />
                  <MobileBottomNav
                    user={user}
                    unreadNotifications={unreadNotifications}
                  />
                </>
              )}
              {user?.mustChangePassword && (
                <ForceChangePasswordModal open={true} phone={user.phone} />
              )}
              {user?.role !== "DROPSHIP" && <WelcomeLanguageModal />}
              </ContactChannelProvider>
            </I18nProvider>
          </SettingsProvider>
        </MotionProvider>
      </body>
    </html>
  );
}
