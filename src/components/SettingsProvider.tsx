"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  DEFAULT_WHOLESALE_SETTINGS,
  type WholesaleSettings,
} from "@/lib/settings-types";

const SETTINGS_CHANNEL = "ptw_settings_sync";
const SETTINGS_EVENT = "ptw:settings-updated";

const SettingsContext = createContext<WholesaleSettings>(
  DEFAULT_WHOLESALE_SETTINGS
);

/**
 * Broadcast updated settings immediately to the current tab and all other open tabs.
 */
export function broadcastSettingsUpdate(next: WholesaleSettings) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(SETTINGS_EVENT, { detail: next }));
  if ("BroadcastChannel" in window) {
    try {
      const ch = new BroadcastChannel(SETTINGS_CHANNEL);
      ch.postMessage(next);
      ch.close();
    } catch {
      // Ignore if BroadcastChannel is restricted
    }
  }
}

export function SettingsProvider({
  initialSettings,
  children,
}: {
  initialSettings: WholesaleSettings;
  children: ReactNode;
}) {
  const [settings, setSettings] = useState<WholesaleSettings>(initialSettings);

  useEffect(() => {
    setSettings(initialSettings);
  }, [initialSettings]);

  useEffect(() => {
    let active = true;

    const refreshSettings = async () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      try {
        const res = await fetch("/api/settings", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (active && data?.settings) {
          setSettings((prev) =>
            JSON.stringify(prev) === JSON.stringify(data.settings)
              ? prev
              : data.settings
          );
        }
      } catch {
        // Silent retry on next cycle
      }
    };

    // 1. Periodic lightweight real-time sync (every 15s while tab is visible)
    const interval = setInterval(refreshSettings, 15_000);

    // 2. Immediate sync when user returns to tab
    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        refreshSettings();
      }
    };
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);

    // 3. Instant same-tab custom event
    const onCustomUpdate = (e: Event) => {
      const detail = (e as CustomEvent<WholesaleSettings>).detail;
      if (active && detail) setSettings(detail);
    };
    window.addEventListener(SETTINGS_EVENT, onCustomUpdate);

    // 4. Instant cross-tab BroadcastChannel sync (<50ms)
    let bc: BroadcastChannel | null = null;
    if ("BroadcastChannel" in window) {
      try {
        bc = new BroadcastChannel(SETTINGS_CHANNEL);
        bc.onmessage = (ev) => {
          if (active && ev.data) setSettings(ev.data as WholesaleSettings);
        };
      } catch {}
    }

    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
      window.removeEventListener(SETTINGS_EVENT, onCustomUpdate);
      if (bc) bc.close();
    };
  }, []);

  return (
    <SettingsContext.Provider value={settings}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings(): WholesaleSettings {
  return useContext(SettingsContext);
}
