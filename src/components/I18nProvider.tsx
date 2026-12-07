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

interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  dict: Dictionary;
  ui: UiStrings;
  tCategory: (slug: string, fallback: string) => string;
}

const I18nContext = createContext<I18nContextValue>({
  locale: DEFAULT_LOCALE,
  setLocale: () => {},
  dict: DICTIONARIES[DEFAULT_LOCALE],
  ui: getUiStrings(DEFAULT_LOCALE),
  tCategory: (_slug, fallback) => fallback,
});

export function I18nProvider({
  initialLocale,
  children,
}: {
  initialLocale: Locale;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [locale, setLocaleState] = useState<Locale>(initialLocale);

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
      tCategory: (slug: string, fallback: string) =>
        dict.categories[slug] || fallback,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}
