"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Search,
  ShoppingCart,
  Zap,
  ClipboardList,
  ShieldCheck,
  LogOut,
  LogIn,
  Package,
  Plus,
  Check,
  X,
  Bell,
  User as UserIcon,
  BookOpen,
  BadgeCheck,
} from "lucide-react";
import type { SessionUser } from "@/lib/auth";
import type { CatalogProductDTO } from "@/types/wholesale";
import { computeCartSummary, useCartStore } from "@/store/cart-store";
import { formatVnd, isDefaultVariantLabel, normalizeVietnamese } from "@/lib/text";
import { useI18n } from "@/components/I18nProvider";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { isAdminPortalRole } from "@/lib/rbac";

export function Header({
  user,
  unreadNotifications = 0,
}: {
  user: SessionUser | null;
  unreadNotifications?: number;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { dict, ui, locale, formatPrice, formatUsd } = useI18n();
  const { items, openCart, addItem } = useCartStore();
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    setHydrated(true);
  }, []);

  // Globally sync persisted cart item names/units whenever locale changes on any route
  useEffect(() => {
    if (useCartStore.getState().items.length === 0) return;
    let cancelled = false;
    fetch("/api/products?compact=1")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { products?: CatalogProductDTO[] } | null) => {
        if (cancelled || !data?.products?.length) return;
        const localizedMap: Record<
          string,
          { productName: string; variantName: string; packUnit: string }
        > = {};
        for (const p of data.products) {
          for (const v of p.variants) {
            localizedMap[v.id] = {
              productName: p.name,
              variantName: v.variantName,
              packUnit: v.packUnit,
            };
          }
        }
        useCartStore.getState().syncLocaleNames(localizedMap);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [locale]);
  const summary = computeCartSummary(hydrated ? items : []);

  // Instant Omni-Search state
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CatalogProductDTO[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [addedVariantId, setAddedVariantId] = useState<string | null>(null);
  const addedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Keyboard shortcuts: "/" or Ctrl+K to focus search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
        setShowDropdown(true);
      } else if (
        e.key === "/" &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA"
      ) {
        e.preventDefault();
        inputRef.current?.focus();
        setShowDropdown(true);
      } else if (e.key === "Escape") {
        setShowDropdown(false);
        inputRef.current?.blur();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Close dropdown on click outside
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  // Debounced instant search
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setIsSearching(false);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await fetch(
          `/api/products?q=${encodeURIComponent(trimmed)}&limit=6`
        );
        if (res.ok) {
          const data = await res.json();
          setResults(data.products || []);
        }
      } finally {
        setIsSearching(false);
      }
    }, 180);

    return () => clearTimeout(timer);
  }, [query, locale]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setShowDropdown(false);
    const trimmed = query.trim();
    if (trimmed) {
      router.push(`/?q=${encodeURIComponent(trimmed)}`);
    } else {
      router.push("/");
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    useCartStore.getState().clearCart();
    router.refresh();
    router.push("/");
  };

  const handleQuickAdd = (product: CatalogProductDTO, variantIdx = 0) => {
    const v = product.variants[variantIdx];
    if (!v || v.wholesalePrice === null || v.stockQty <= 0) return;
    addItem(
      {
        variantId: v.id,
        productId: product.id,
        productName: product.name,
        variantName: v.variantName,
        sku: v.sku,
        imageUrl: v.imageUrl || product.imageUrl,
        packUnit: v.packUnit,
        packSize: v.packSize,
        moq: v.moq,
        basePrice: v.wholesalePrice,
        tierPrices: v.tierPrices,
        stockQty: v.stockQty,
      },
      v.moq
    );
    setAddedVariantId(v.id);
    if (addedTimerRef.current) {
      clearTimeout(addedTimerRef.current);
    }
    addedTimerRef.current = setTimeout(() => {
      setAddedVariantId(null);
      addedTimerRef.current = null;
    }, 900);
  };

  const navLinkClass = (href: string) =>
    `inline-flex items-center gap-1 rounded-lg px-1.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap xl:px-2 xl:text-xs ${
      pathname === href || (href !== "/" && pathname.startsWith(`${href}/`))
        ? "bg-teal-500/20 text-teal-300 ring-1 ring-teal-500/30"
        : "text-slate-300 hover:bg-slate-800 hover:text-white"
    }`;

  return (
    <header className="sticky top-0 z-40 w-full max-w-full border-b border-slate-800/90 bg-slate-950/95 text-slate-100 shadow-sm backdrop-blur-md print:hidden">
      <div className="mx-auto flex max-w-[1440px] items-center gap-1.5 px-3 py-2 sm:gap-2 sm:px-5 lg:px-6">
        {/* Brand */}
        <Link href="/" className="flex shrink-0 items-center gap-2">
          <img
            src="/brand-logo.png"
            alt="LyePet WholeSale"
            className="h-9 w-9 shrink-0 rounded-lg bg-white object-cover shadow-sm ring-1 ring-white/25"
          />
          <div className="hidden min-w-0 sm:block">
            <div className="text-sm font-bold leading-tight whitespace-nowrap text-white">
              LyePet WholeSale
            </div>
            <div className="max-w-[135px] truncate text-[9px] font-bold tracking-wide text-teal-300 xl:max-w-[175px]">
              {ui.brandSubtitle}
            </div>
          </div>
        </Link>

        {/* Instant Omni-Search */}
        <div ref={containerRef} className="relative min-w-0 flex-1 max-w-md lg:min-w-[180px]">
          <form onSubmit={handleSearchSubmit} className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 sm:left-3" />
            <input
              ref={inputRef}
              type="search"
              value={query}
              onFocus={() => setShowDropdown(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setShowDropdown(true);
              }}
              aria-label={dict.nav.searchPlaceholder}
              placeholder={ui.searchShort}
              className="min-h-[38px] w-full rounded-xl border border-slate-700/80 bg-slate-900/90 py-1.5 pl-8 pr-7 text-xs text-slate-100 placeholder:text-slate-400 focus:border-teal-400 focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/25 sm:pl-9 sm:pr-8 2xl:pr-14"
            />
            {query ? (
              <button
                type="button"
                aria-label={ui.clearQty}
                onClick={() => {
                  setQuery("");
                  setResults([]);
                  inputRef.current?.focus();
                }}
                className="absolute right-1 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : (
              <kbd className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-400 2xl:inline-block">
                Ctrl K
              </kbd>
            )}
          </form>

          {/* Instant Search Dropdown with Quick Add */}
          {showDropdown && query.trim().length > 0 && (
            <div className="fixed left-3 right-3 top-[54px] z-50 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl sm:absolute sm:left-0 sm:right-auto sm:top-full sm:mt-1.5 sm:w-[420px] sm:max-w-[90vw]">
              <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-3.5 py-2 text-[11px] font-medium text-slate-500">
                <span>
                  {isSearching
                    ? ui.searchingStatus
                    : `${results.length} ${ui.foundProductsCount}`}
                </span>
                <button
                  onClick={handleSearchSubmit}
                  className="font-semibold text-teal-700 hover:underline"
                >
                  {ui.viewAllResults}
                </button>
              </div>
              {results.length === 0 && !isSearching ? (
                <div className="px-4 py-6 text-center text-xs text-slate-500">
                  {ui.noSearchMatch} &ldquo;{query}&rdquo;
                </div>
              ) : (
                <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
                  {results.map((product) => {
                    const normQ = normalizeVietnamese(query.trim());
                    const matchedIdx = normQ
                      ? product.variants.findIndex(
                          (v) =>
                            v.sku.toLowerCase().includes(normQ) ||
                            normalizeVietnamese(v.variantName).includes(normQ) ||
                            normalizeVietnamese(v.color || "").includes(normQ)
                        )
                      : -1;
                    const activeIdx = matchedIdx >= 0 ? matchedIdx : 0;
                    const activeVar = product.variants[activeIdx];
                    if (!activeVar) return null;
                    const isAdded = addedVariantId === activeVar.id;

                    return (
                      <div
                        key={product.id}
                        className="flex items-center gap-3 px-3.5 py-2.5 hover:bg-slate-50"
                      >
                        <img
                          src={activeVar.imageUrl || product.imageUrl}
                          alt={product.name}
                          className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                              {activeVar.sku}
                            </span>
                            {activeVar.color && !isDefaultVariantLabel(activeVar.color) && (
                              <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold text-teal-800">
                                {activeVar.color}
                              </span>
                            )}
                            {product.variants.length > 1 && (
                              <span className="text-[10px] font-medium text-slate-500">
                                +{product.variants.length - 1} {ui.variantsUnit}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setShowDropdown(false);
                              router.push(`/?q=${encodeURIComponent(activeVar.sku)}`);
                            }}
                            className="mt-0.5 block truncate text-left text-xs font-semibold text-slate-900 hover:text-teal-700"
                          >
                            {product.name}
                          </button>
                          <div className="text-[11px] text-slate-500">
                            {activeVar.wholesalePrice !== null ? (
                              <span className="font-bold tabular-nums text-teal-700">
                                {formatVnd(activeVar.wholesalePrice)}/{activeVar.packUnit}
                                {formatUsd(activeVar.wholesalePrice) && (
                                  <span className="ml-1 font-semibold text-slate-500">
                                    ({formatUsd(activeVar.wholesalePrice)})
                                  </span>
                                )}
                              </span>
                            ) : (
                              <span className="text-amber-700">
                                {ui.loginToSeePrice}
                              </span>
                            )}{" "}
                            · {ui.stockShortLabel}: {activeVar.stockQty} · MOQ: {activeVar.moq}
                          </div>
                        </div>

                        {user && activeVar.wholesalePrice !== null && activeVar.stockQty > 0 && (
                          <button
                            type="button"
                            onClick={() => handleQuickAdd(product, activeIdx)}
                            className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                              isAdded
                                ? "bg-emerald-600 text-white"
                                : "bg-teal-50 text-teal-800 hover:bg-teal-700 hover:text-white"
                            }`}
                          >
                            {isAdded ? (
                              <>
                                <Check className="h-3.5 w-3.5" /> {dict.catalog.added}
                              </>
                            ) : (
                              <>
                                <Plus className="h-3.5 w-3.5" /> +{activeVar.moq}
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Navigation Links */}
        <nav className="hidden shrink-0 items-center gap-0.5 lg:flex">
          <Link href="/" className={navLinkClass("/")}>
            {dict.nav.catalog}
          </Link>
          <Link href="/quick-order" className={navLinkClass("/quick-order")}>
            <Zap className="hidden h-3.5 w-3.5 text-amber-500 2xl:inline-block" />
            {dict.nav.quickOrder}
          </Link>
          <Link href="/chinh-sach-si" className={navLinkClass("/chinh-sach-si")}>
            <BadgeCheck className="hidden h-3.5 w-3.5 text-teal-400 2xl:inline-block" />
            {ui.wholesalePolicy}
          </Link>
          <Link href="/kien-thuc" className={navLinkClass("/kien-thuc")}>
            <BookOpen className="hidden h-3.5 w-3.5 text-sky-400 2xl:inline-block" />
            {ui.knowledgeHub}
          </Link>
          {user && (
            <Link href="/orders" className={navLinkClass("/orders")}>
              <ClipboardList className="hidden h-3.5 w-3.5 2xl:inline-block" />
              {dict.nav.orders}
            </Link>
          )}
          {isAdminPortalRole(user?.role) && (
            <Link href="/admin" className={navLinkClass("/admin")}>
              <ShieldCheck className="hidden h-3.5 w-3.5 text-teal-400 2xl:inline-block" />
              {dict.nav.admin}
            </Link>
          )}
        </nav>

        {/* Actions */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <LanguageSwitcher />

          <button
            type="button"
            onClick={openCart}
            aria-label={dict.nav.cart}
            className="relative inline-flex h-8 items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-900 px-2 text-xs font-semibold text-slate-100 hover:border-teal-500 hover:text-white sm:px-2.5"
          >
            <ShoppingCart className="h-4 w-4 shrink-0 text-teal-400" />
            <span className="hidden 2xl:inline tabular-nums">
              {user && summary.subtotal > 0 ? formatVnd(summary.subtotal) : dict.nav.cart}
            </span>
            {summary.skuCount > 0 && (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-teal-600 px-1.5 text-[10px] font-bold text-white">
                {summary.skuCount}
              </span>
            )}
          </button>

          {user ? (
            <div className="flex items-center gap-1.5">
              <Link
                href="/account?tab=notifications"
                aria-label={dict.account.tabNotifications}
                className="relative hidden h-8 w-8 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-900 text-slate-300 hover:border-teal-500 hover:text-white sm:inline-flex"
              >
                <Bell className="h-4 w-4" />
                {unreadNotifications > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                    {unreadNotifications}
                  </span>
                )}
              </Link>

              <Link
                href="/account"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-900 px-2 py-1 hover:border-teal-500"
              >
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.fullName}
                    className="h-6 w-6 rounded-lg object-cover"
                  />
                ) : (
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-teal-600 text-[10px] font-bold text-white">
                    <UserIcon className="h-3.5 w-3.5" />
                  </span>
                )}
                <div className="hidden text-left 2xl:block">
                  <div className="max-w-[110px] truncate text-[11px] font-bold leading-tight text-white">
                    {user.shopName}
                  </div>
                  <div className="max-w-[110px] truncate text-[10px] text-slate-400">
                    {dict.nav.account}
                  </div>
                </div>
              </Link>

              <button
                onClick={handleLogout}
                title={dict.nav.logout}
                aria-label={dict.nav.logout}
                className="hidden items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-900 p-1.5 text-slate-400 hover:border-slate-600 hover:bg-slate-800 hover:text-white sm:inline-flex"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-500"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{dict.nav.login}</span>
            </Link>
          )}
        </div>
      </div>

      {/* Compact Mobile & Tablet Quick Links for Wholesale Policy & Pet Shop Guides */}
      <div className="border-t border-slate-800/80 bg-slate-900/90 px-3 py-1.5 lg:hidden">
        <div className="no-scrollbar mx-auto flex max-w-[1440px] items-center gap-1.5 overflow-x-auto text-[11px] font-semibold">
          <Link
            href="/chinh-sach-si"
            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 transition-colors ${
              pathname.startsWith("/chinh-sach-si")
                ? "bg-teal-600 text-white"
                : "bg-slate-800 text-teal-300 hover:bg-slate-700"
            }`}
          >
            <BadgeCheck className="h-3 w-3" />
            {ui.wholesalePolicy}
          </Link>
          <Link
            href="/kien-thuc"
            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 transition-colors ${
              pathname.startsWith("/kien-thuc")
                ? "bg-teal-600 text-white"
                : "bg-slate-800 text-slate-200 hover:bg-slate-700"
            }`}
          >
            <BookOpen className="h-3 w-3 text-sky-400" />
            {ui.knowledgeHub}
          </Link>
          <Link
            href="/quick-order"
            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 transition-colors ${
              pathname.startsWith("/quick-order")
                ? "bg-teal-600 text-white"
                : "bg-slate-800 text-slate-200 hover:bg-slate-700"
            }`}
          >
            <Zap className="h-3 w-3 text-amber-400" />
            {dict.nav.quickOrder}
          </Link>
        </div>
      </div>
    </header>
  );
}
