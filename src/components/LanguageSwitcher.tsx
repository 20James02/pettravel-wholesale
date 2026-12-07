"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Globe, Check, ChevronDown } from "lucide-react";
import { SUPPORTED_LOCALES } from "@/lib/i18n/config";
import { useI18n } from "@/components/I18nProvider";

export function LanguageSwitcher() {
  const router = useRouter();
  const { locale, setLocale } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const current =
    SUPPORTED_LOCALES.find((l) => l.code === locale) || SUPPORTED_LOCALES[0];

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Chọn ngôn ngữ"
        aria-expanded={open}
        className="inline-flex h-8 items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-900 px-1.5 text-xs font-bold text-slate-200 hover:border-teal-500 hover:text-white sm:px-2"
      >
        <Globe className="h-3.5 w-3.5 shrink-0 text-teal-400" />
        <span className="font-mono text-[11px]">{current.shortCode}</span>
        <ChevronDown className="hidden h-3 w-3 text-slate-400 sm:block" />
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-1.5 w-52 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
          <div className="border-b border-slate-100 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            ASEAN Languages
          </div>
          {SUPPORTED_LOCALES.map((item) => {
            const active = item.code === locale;
            return (
              <button
                key={item.code}
                type="button"
                onClick={() => {
                  setLocale(item.code);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs transition-colors ${
                  active
                    ? "bg-teal-50 font-bold text-teal-800"
                    : "text-slate-700 hover:bg-slate-50"
                }`}
              >
                <span className="flex items-center gap-2">
                  <span className="inline-flex w-6 justify-center rounded bg-slate-100 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                    {item.shortCode}
                  </span>
                  <span>{item.nativeName}</span>
                </span>
                {active && <Check className="h-3.5 w-3.5 text-teal-700" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
