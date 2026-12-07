"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  LayoutGrid,
  Zap,
  ClipboardList,
  User as UserIcon,
  ShieldCheck,
  BadgeCheck,
  BookOpen,
} from "lucide-react";
import type { SessionUser } from "@/lib/auth";
import type { Locale } from "@/lib/i18n/config";
import { isAdminPortalRole } from "@/lib/rbac";
import { computeCartSummary, useCartStore } from "@/store/cart-store";
import { formatVnd } from "@/lib/text";
import { useI18n } from "@/components/I18nProvider";

const SHORT_MOBILE_NAV: Record<
  Locale,
  {
    catalog: string;
    quickOrder: string;
    orders: string;
    policy: string;
    guides: string;
    admin: string;
    account: string;
    login: string;
  }
> = {
  vi: {
    catalog: "Bảng giá sỉ",
    quickOrder: "Đặt SKU",
    orders: "Đơn hàng",
    policy: "Chính sách",
    guides: "Cẩm nang",
    admin: "Quản trị",
    account: "Tài khoản",
    login: "Đăng nhập",
  },
  en: {
    catalog: "Catalog",
    quickOrder: "Quick SKU",
    orders: "Orders",
    policy: "Policy",
    guides: "Guides",
    admin: "Admin",
    account: "Account",
    login: "Sign In",
  },
  th: {
    catalog: "ราคาส่ง",
    quickOrder: "สั่ง SKU",
    orders: "คำสั่งซื้อ",
    policy: "นโยบายส่ง",
    guides: "คู่มือร้าน",
    admin: "แอดมิน",
    account: "บัญชี",
    login: "เข้าสู่ระบบ",
  },
  id: {
    catalog: "Katalog",
    quickOrder: "Order SKU",
    orders: "Pesanan",
    policy: "Grosir",
    guides: "Panduan",
    admin: "Admin",
    account: "Akun",
    login: "Masuk",
  },
  ms: {
    catalog: "Katalog",
    quickOrder: "Order SKU",
    orders: "Pesanan",
    policy: "Borong",
    guides: "Panduan",
    admin: "Admin",
    account: "Akaun",
    login: "Log Masuk",
  },
  km: {
    catalog: "តារាងតម្លៃ",
    quickOrder: "កម្ម៉ង់ SKU",
    orders: "ការបញ្ជាទិញ",
    policy: "គោលការណ៍",
    guides: "ណែនាំ",
    admin: "គ្រប់គ្រង",
    account: "គណនី",
    login: "ចូលគណនី",
  },
  lo: {
    catalog: "ລາຄາສົ່ງ",
    quickOrder: "ສັ່ງ SKU",
    orders: "ຄຳສັ່ງຊື້",
    policy: "ນະໂຍບາຍ",
    guides: "ຄູ່ມື",
    admin: "ແອັດມິນ",
    account: "ບັນຊີ",
    login: "ເຂົ້າລະບົບ",
  },
};

export function MobileBottomNav({
  user,
  unreadNotifications = 0,
}: {
  user: SessionUser | null;
  unreadNotifications?: number;
}) {
  const pathname = usePathname();
  const { locale, dict, formatUsd } = useI18n();
  const shortNav = SHORT_MOBILE_NAV[locale] || SHORT_MOBILE_NAV.vi;
  const { items, openCart } = useCartStore();
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    setHydrated(true);
  }, []);
  const summary = computeCartSummary(hydrated ? items : []);
  const canSeePrices = Boolean(user && user.status === "ACTIVE" && !user.mustChangePassword);
  const hideFloatingCart =
    !canSeePrices ||
    pathname === "/checkout" ||
    pathname === "/login" ||
    pathname.startsWith("/admin") ||
    pathname.endsWith("/bill");

  return (
    <>
      <AnimatePresence>
        {summary.skuCount > 0 && !hideFloatingCart && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            transition={{ type: "spring", stiffness: 400, damping: 28 }}
            className="fixed bottom-[70px] left-3 right-3 z-30 lg:hidden print:hidden"
          >
            <button
              type="button"
              onClick={openCart}
              className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-2xl bg-teal-700 px-3.5 py-2 text-white shadow-xl ring-1 ring-teal-900/10 transition-transform active:scale-[0.98]"
            >
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <span className="flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full bg-white/20 px-2 text-xs font-bold tabular-nums">
                  {summary.skuCount}
                </span>
                <div className="min-w-0 text-left">
                  <div className="truncate text-xs font-bold leading-tight">
                    {dict.nav.viewCartSummary} ({summary.totalUnits})
                  </div>
                  <div className="truncate text-[10.5px] text-teal-100">
                    {dict.nav.tapToCheckout}
                  </div>
                </div>
              </div>
              <div className="shrink-0 text-right tabular-nums">
                <div className="text-xs font-extrabold leading-tight sm:text-sm">
                  {formatVnd(summary.subtotal)}
                </div>
                {formatUsd(summary.subtotal) && (
                  <div className="text-[10px] font-semibold leading-tight text-teal-100">
                    {formatUsd(summary.subtotal)}
                  </div>
                )}
              </div>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur lg:hidden print:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
      >
        <div className="grid h-16 grid-cols-4 items-center px-1">
          <Link
            href="/"
            className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[10.5px] font-semibold transition-colors ${
              pathname === "/"
                ? "text-teal-700"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <LayoutGrid className="h-5 w-5 shrink-0" />
            <span className="w-full truncate text-center leading-tight">{shortNav.catalog}</span>
          </Link>

          {user ? (
            <>
              <Link
                href="/quick-order"
                className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[10.5px] font-semibold transition-colors ${
                  pathname === "/quick-order"
                    ? "text-teal-700"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Zap className="h-5 w-5 shrink-0" />
                <span className="w-full truncate text-center leading-tight">{shortNav.quickOrder}</span>
              </Link>

              <Link
                href="/orders"
                className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[10.5px] font-semibold transition-colors ${
                  pathname.startsWith("/orders")
                    ? "text-teal-700"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <ClipboardList className="h-5 w-5 shrink-0" />
                <span className="w-full truncate text-center leading-tight">{shortNav.orders}</span>
              </Link>
            </>
          ) : (
            <>
              <Link
                href="/chinh-sach-si"
                className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[10.5px] font-semibold transition-colors ${
                  pathname.startsWith("/chinh-sach-si")
                    ? "text-teal-700"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <BadgeCheck className="h-5 w-5 shrink-0" />
                <span className="w-full truncate text-center leading-tight">{shortNav.policy}</span>
              </Link>

              <Link
                href="/kien-thuc"
                className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[10.5px] font-semibold transition-colors ${
                  pathname.startsWith("/kien-thuc")
                    ? "text-teal-700"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <BookOpen className="h-5 w-5 shrink-0" />
                <span className="w-full truncate text-center leading-tight">{shortNav.guides}</span>
              </Link>
            </>
          )}

          {isAdminPortalRole(user?.role) ? (
            <Link
              href="/admin"
              className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[10.5px] font-semibold transition-colors ${
                pathname.startsWith("/admin")
                  ? "text-teal-700"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <ShieldCheck className="h-5 w-5 shrink-0" />
              <span className="w-full truncate text-center leading-tight">{shortNav.admin}</span>
            </Link>
          ) : (
            <Link
              href={user ? "/account" : "/login"}
              className={`relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[10.5px] font-semibold transition-colors ${
                pathname.startsWith("/account") ||
                pathname.startsWith("/orders") ||
                pathname === "/login"
                  ? "text-teal-700"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <div className="relative">
                <UserIcon className="h-5 w-5 shrink-0" />
                {unreadNotifications > 0 && (
                  <span className="absolute -right-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-bold text-white">
                    {unreadNotifications}
                  </span>
                )}
              </div>
              <span className="w-full truncate text-center leading-tight">
                {user ? shortNav.account : shortNav.login}
              </span>
            </Link>
          )}
        </div>
      </nav>
    </>
  );
}
