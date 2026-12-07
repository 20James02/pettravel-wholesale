"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useI18n } from "@/components/I18nProvider";
import { useSettings } from "@/components/SettingsProvider";
import {
  buildLocalizedRegisterSample,
  buildOrderContactUrl,
  buildProductInquiryMessage,
  buildWhatsAppUrl,
  buildZaloUrl,
  normalizeWhatsAppDigits,
  resolveContactChannel,
  type ContactChannel,
} from "@/lib/contact-channel";

interface ContactChannelContextValue {
  channel: ContactChannel;
  isWhatsApp: boolean;
  geoCountry: string;
  hasExplicitLocale: boolean;
  markExplicitLocale: () => void;
  label: string;
  adminName: string;
  adminPhone: string;
  groupUrl: string;
  sampleMessage: string;
  buildChatUrl: (prefillText?: string) => string;
  buildProductChatUrl: (code: string, name: string) => string;
  buildOrderUrl: (orderCode: string, totalFormatted?: string) => string;
}

const ContactChannelContext = createContext<ContactChannelContextValue | null>(
  null
);

export function ContactChannelProvider({
  initialGeoCountry = "VN",
  initialHasLocaleCookie = false,
  children,
}: {
  initialGeoCountry?: string;
  initialHasLocaleCookie?: boolean;
  children: ReactNode;
}) {
  const { locale } = useI18n();
  const settings = useSettings();
  const [hasExplicitLocale, setHasExplicitLocale] = useState(
    initialHasLocaleCookie
  );
  const initialLocaleRef = useRef(locale);

  useEffect(() => {
    if (locale !== initialLocaleRef.current) {
      setHasExplicitLocale(true);
    }
  }, [locale]);

  const value = useMemo<ContactChannelContextValue>(() => {
    const channel = resolveContactChannel({
      locale,
      geoCountry: initialGeoCountry,
      hasExplicitLocale,
    });
    const isWhatsApp = channel === "WHATSAPP";
    const waDigits = normalizeWhatsAppDigits(
      settings.whatsappPhone,
      settings.zaloPhone
    );
    const adminPhone = isWhatsApp
      ? settings.whatsappPhone?.trim() || (waDigits ? `+${waDigits}` : settings.zaloPhone)
      : settings.zaloPhone;
    const adminName = isWhatsApp
      ? settings.whatsappName?.trim() || "LyePet WholeSale Global"
      : settings.zaloName;
    const groupUrl = isWhatsApp
      ? (settings.whatsappGroupUrl || "").trim()
      : (settings.zaloGroupUrl || "").trim();
    const sampleMessage = isWhatsApp
      ? locale === "en"
        ? settings.whatsappSampleMessage?.trim() || buildLocalizedRegisterSample("en")
        : buildLocalizedRegisterSample(locale)
      : settings.zaloSampleMessage;

    return {
      channel,
      isWhatsApp,
      geoCountry: initialGeoCountry,
      hasExplicitLocale,
      markExplicitLocale: () => setHasExplicitLocale(true),
      label: isWhatsApp ? "WhatsApp" : "Zalo",
      adminName,
      adminPhone,
      groupUrl,
      sampleMessage,
      buildChatUrl: (prefillText?: string) =>
        isWhatsApp
          ? buildWhatsAppUrl(adminPhone, prefillText ?? sampleMessage)
          : buildZaloUrl(settings.zaloPhone),
      buildProductChatUrl: (code: string, name: string) => {
        const msg = buildProductInquiryMessage({ locale, code, name });
        return isWhatsApp
          ? buildWhatsAppUrl(adminPhone, msg)
          : buildZaloUrl(settings.zaloPhone);
      },
      buildOrderUrl: (orderCode: string, totalFormatted?: string) =>
        buildOrderContactUrl({
          channel,
          phone: adminPhone,
          orderCode,
          orderLocale: locale,
          totalFormatted,
        }),
    };
  }, [locale, initialGeoCountry, hasExplicitLocale, settings]);

  return (
    <ContactChannelContext.Provider value={value}>
      {children}
    </ContactChannelContext.Provider>
  );
}

export function useContactChannel(): ContactChannelContextValue {
  const ctx = useContext(ContactChannelContext);
  if (!ctx) {
    throw new Error(
      "useContactChannel must be used inside ContactChannelProvider"
    );
  }
  return ctx;
}
