"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Globe, MessageCircle, Check } from "lucide-react";
import { SUPPORTED_LOCALES, type Locale } from "@/lib/i18n/config";
import { useI18n } from "@/components/I18nProvider";
import { useContactChannel } from "@/components/ContactChannelProvider";
import { suggestLocaleFromCountry } from "@/lib/contact-channel";

const WELCOME_DISMISSED_KEY = "lyepet_welcome_lang_v1";

const FLAGS: Record<Locale, string> = {
  vi: "🇻🇳",
  en: "🌐",
  th: "🇹🇭",
  id: "🇮🇩",
  ms: "🇲🇾",
  km: "🇰🇭",
  lo: "🇱🇦",
};

export function WelcomeLanguageModal() {
  const pathname = usePathname();
  const { setLocale } = useI18n();
  const { geoCountry, hasExplicitLocale, markExplicitLocale } =
    useContactChannel();
  const [open, setOpen] = useState(false);

  const suggestedLocale = suggestLocaleFromCountry(geoCountry);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (pathname.startsWith("/admin")) return;
    if (hasExplicitLocale) return;
    // Skip for search bots / headless crawlers
    if (/bot|crawler|spider|googlebot|bingbot/i.test(navigator.userAgent)) {
      return;
    }
    const alreadyChosen = window.localStorage.getItem(WELCOME_DISMISSED_KEY);
    if (!alreadyChosen) {
      setOpen(true);
    }
  }, [pathname, hasExplicitLocale]);

  if (!open) return null;

  const handleChoose = (code: Locale) => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(WELCOME_DISMISSED_KEY, code);
    }
    markExplicitLocale();
    setLocale(code);
    setOpen(false);
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-lang-title"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="bg-gradient-to-r from-teal-800 to-slate-900 px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15">
              <Globe className="h-5 w-5 text-teal-300" />
            </div>
            <div>
              <h2 id="welcome-lang-title" className="text-sm font-bold">
                Chọn ngôn ngữ / Choose Your Language
              </h2>
              <p className="text-[11px] text-slate-300">
                LyePet WholeSale — Pet Accessories Wholesale Hub
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-3 p-4">
          <p className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-600">
            <MessageCircle className="mr-1 inline h-3.5 w-3.5 text-teal-700" />
            <b>Tiếng Việt:</b> Hỗ trợ &amp; chốt đơn trực tiếp qua <b>Zalo</b>.{" "}
            <span className="text-emerald-700">
              <b>Other languages:</b> Direct wholesale support via <b>WhatsApp</b>.
            </span>
          </p>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {SUPPORTED_LOCALES.map((loc) => {
              const isSuggested = loc.code === suggestedLocale;
              const isVi = loc.code === "vi";
              return (
                <button
                  key={loc.code}
                  type="button"
                  onClick={() => handleChoose(loc.code)}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-all active:scale-[0.98] ${
                    isSuggested
                      ? "border-teal-600 bg-teal-50/70 ring-1 ring-teal-500/30 hover:bg-teal-50"
                      : "border-slate-200 bg-white hover:border-teal-400 hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="text-lg leading-none">
                      {FLAGS[loc.code]}
                    </span>
                    <div>
                      <div className="text-xs font-bold text-slate-900">
                        {loc.nativeName}
                      </div>
                      <div className="text-[10px] font-semibold text-slate-500">
                        {isVi ? "Zalo VN" : `${loc.englishName} · WhatsApp`}
                      </div>
                    </div>
                  </div>
                  {isSuggested && (
                    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-700 text-white">
                      <Check className="h-3 w-3" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
