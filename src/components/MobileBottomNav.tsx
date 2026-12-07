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
import { isAdminPortalRole } from "@/lib/rbac";
import { computeCartSummary, useCartStore } from "@/store/cart-store";
import { formatVnd } from "@/lib/text";
import { useI18n } from "@/components/I18nProvider";

export function MobileBottomNav({
  user,
  unreadNotifications = 0,
}: {
  user: SessionUser | null;
  unreadNotifications?: number;
}) {
  const pathname = usePathname();
  const { dict, ui, formatPrice } = useI18n();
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
            className="fixed bottom-[72px] left-3 right-3 z-30 lg:hidden print:hidden"
          >
            <button
              type="button"
              onClick={openCart}
              className="flex min-h-[48px] w-full items-center justify-between rounded-2xl bg-teal-700 px-4 py-2.5 text-white shadow-xl ring-1 ring-teal-900/10 transition-transform active:scale-[0.98]"
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 min-w-7 items-center justify-center rounded-full bg-white/20 px-2 text-xs font-bold tabular-nums">
                  {summary.skuCount}
                </span>
                <div className="text-left">
                  <div className="text-xs font-bold leading-tight">
                    {dict.nav.viewCartSummary} ({summary.totalUnits})
                  </div>
                  <div className="text-[11px] text-teal-100">
                    {dict.nav.tapToCheckout}
                  </div>
                </div>
              </div>
              <div className="text-sm font-bold tabular-nums">
                {formatPrice(summary.subtotal)}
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
            className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold transition-colors ${
              pathname === "/"
                ? "text-teal-700"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <LayoutGrid className="h-5 w-5" />
            <span className="truncate max-w-[80px]">{dict.nav.catalog}</span>
          </Link>

          {user ? (
            <>
              <Link
                href="/quick-order"
                className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold transition-colors ${
                  pathname === "/quick-order"
                    ? "text-teal-700"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Zap className="h-5 w-5" />
                <span className="truncate max-w-[80px]">{dict.nav.quickOrder}</span>
              </Link>

              <Link
                href="/orders"
                className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold transition-colors ${
                  pathname.startsWith("/orders")
                    ? "text-teal-700"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <ClipboardList className="h-5 w-5" />
                <span className="truncate max-w-[80px]">{dict.nav.orders}</span>
              </Link>
            </>
          ) : (
            <>
              <Link
                href="/chinh-sach-si"
                className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold transition-colors ${
                  pathname.startsWith("/chinh-sach-si")
                    ? "text-teal-700"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <BadgeCheck className="h-5 w-5" />
                <span className="truncate max-w-[80px]">{ui.wholesalePolicy}</span>
              </Link>

              <Link
                href="/kien-thuc"
                className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold transition-colors ${
                  pathname.startsWith("/kien-thuc")
                    ? "text-teal-700"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <BookOpen className="h-5 w-5" />
                <span className="truncate max-w-[80px]">{ui.knowledgeHub}</span>
              </Link>
            </>
          )}

          {isAdminPortalRole(user?.role) ? (
            <Link
              href="/admin"
              className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold transition-colors ${
                pathname.startsWith("/admin")
                  ? "text-teal-700"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <ShieldCheck className="h-5 w-5" />
              <span className="truncate max-w-[76px]">{dict.nav.admin}</span>
            </Link>
          ) : (
            <Link
              href={user ? "/account" : "/login"}
              className={`relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold transition-colors ${
                pathname.startsWith("/account") ||
                pathname.startsWith("/orders") ||
                pathname === "/login"
                  ? "text-teal-700"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <div className="relative">
                <UserIcon className="h-5 w-5" />
                {unreadNotifications > 0 && (
                  <span className="absolute -right-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-bold text-white">
                    {unreadNotifications}
                  </span>
                )}
              </div>
              <span className="truncate max-w-[76px]">
                {user ? dict.nav.account : dict.nav.login}
              </span>
            </Link>
          )}
        </div>
      </nav>
    </>
  );
}
