"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE,
  isValidLocale,
  type Locale,
} from "@/lib/i18n/config";
import { DICTIONARIES, type Dictionary } from "@/lib/i18n/dictionaries";
import { getUiStrings, type UiStrings } from "@/lib/i18n/ui-strings";
import { useSettings } from "@/components/SettingsProvider";
import {
  DEFAULT_USD_RATE,
  formatPriceByLocale,
  formatUsdApprox,
  formatVnd,
} from "@/lib/text";

interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  dict: Dictionary;
  ui: UiStrings;
  tCategory: (slug: string, fallback: string) => string;
  usdRate: number;
  formatPrice: (vndAmount: number) => string;
  formatUsd: (vndAmount: number) => string | null;
}

const I18nContext = createContext<I18nContextValue>({
  locale: DEFAULT_LOCALE,
  setLocale: () => {},
  dict: DICTIONARIES[DEFAULT_LOCALE],
  ui: getUiStrings(DEFAULT_LOCALE),
  tCategory: (_slug, fallback) => fallback,
  usdRate: DEFAULT_USD_RATE,
  formatPrice: (amt) => formatVnd(amt),
  formatUsd: () => null,
});

export function I18nProvider({
  initialLocale,
  children,
}: {
  initialLocale: Locale;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const settings = useSettings();
  const [locale, setLocaleState] = useState<Locale>(initialLocale);
  const usdRate = settings.usdExchangeRate || DEFAULT_USD_RATE;

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(LOCALE_COOKIE);
      if (isValidLocale(saved) && saved !== locale) {
        setLocaleState(saved);
        document.documentElement.lang = saved;
        const hasCookie = document.cookie
          .split(";")
          .some((c) => c.trim().startsWith(`${LOCALE_COOKIE}=${saved}`));
        if (!hasCookie) {
          document.cookie = `${LOCALE_COOKIE}=${saved}; path=/; max-age=31536000; SameSite=Lax`;
          router.refresh();
        }
      }
    } catch {
      // ignore storage errors
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setLocale = (next: Locale) => {
    setLocaleState(next);
    document.documentElement.lang = next;
    document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=31536000; SameSite=Lax`;
    try {
      window.localStorage.setItem(LOCALE_COOKIE, next);
    } catch {
      // ignore
    }
    router.refresh();
  };

  const value = useMemo<I18nContextValue>(() => {
    const dict = DICTIONARIES[locale] || DICTIONARIES[DEFAULT_LOCALE];
    const ui = getUiStrings(locale);
    return {
      locale,
      setLocale,
      dict,
      ui,
      tCategory: (slug: string, fallback: string) => {
        if (locale === "vi") return fallback || dict.categories[slug] || slug;
        // During instant client locale switch before SSR refresh completes, fallback may still equal default VN name
        if (!fallback || fallback === DICTIONARIES.vi.categories[slug]) {
          return dict.categories[slug] || fallback;
        }
        // Otherwise fallback is already server-translated (covering both built-in, renamed, and newly created categories!)
        return fallback;
      },
      usdRate,
      formatPrice: (amt: number) => formatPriceByLocale(amt, locale, usdRate),
      formatUsd: (amt: number) =>
        locale === "vi" ? null : formatUsdApprox(amt, usdRate),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale, usdRate]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}
