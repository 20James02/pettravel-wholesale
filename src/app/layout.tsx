import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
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
import { getWholesaleSettings } from "@/lib/settings";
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
  viewportFit: "cover",
  themeColor: "#0f766e",
};

export const metadata: Metadata = {
  title: "PT Pet WholeSale - Tổng kho Phụ Kiện Thú Cưng",
  description:
    "PT Pet WholeSale - Tổng kho Phụ Kiện Thú Cưng. Bảng giá sỉ phụ kiện thú cưng cập nhật thời gian thực, tìm kiếm SKU tức thì và đặt hàng siêu tốc.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [user, cookieStore, initialSettings] = await Promise.all([
    getSessionUser(),
    cookies(),
    getWholesaleSettings(),
  ]);
  const rawLocale = cookieStore.get(LOCALE_COOKIE)?.value;
  const initialLocale: Locale = isValidLocale(rawLocale)
    ? rawLocale
    : DEFAULT_LOCALE;

  const unreadNotifications = user
    ? await prisma.notification.count({
        where: { userId: user.id, isRead: false },
      })
    : 0;

  return (
    <html lang={initialLocale} className={beVietnamPro.variable}>
      <body className="min-h-screen bg-slate-50 font-sans text-slate-900 antialiased">
        <MotionProvider>
          <SettingsProvider initialSettings={initialSettings}>
            <I18nProvider initialLocale={initialLocale}>
              <Header user={user} unreadNotifications={unreadNotifications} />
              <AnalyticsTracker />
              <main className="mx-auto max-w-[1440px] px-3 py-4 pb-32 sm:px-6 sm:py-5 lg:px-8 lg:pb-10">
                <MotionPageTransition>{children}</MotionPageTransition>
              </main>
              <CartDrawer isAuthenticated={canAccessWholesale(user)} />
              <MobileBottomNav
                user={user}
                unreadNotifications={unreadNotifications}
              />
              {user?.mustChangePassword && (
                <ForceChangePasswordModal open={true} phone={user.phone} />
              )}
            </I18nProvider>
          </SettingsProvider>
        </MotionProvider>
      </body>
    </html>
  );
}
