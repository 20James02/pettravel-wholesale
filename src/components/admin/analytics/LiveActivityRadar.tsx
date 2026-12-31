"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Radio, Monitor, Smartphone, MapPin } from "lucide-react";
import {
  EVENT_LABELS,
  formatRelativeVi,
  getCountryMeta,
} from "@/lib/analytics-labels";

export interface LiveRadarItem {
  key: string;
  userId: string | null;
  shopName: string;
  fullName: string;
  phone: string;
  role: string;
  isOnline: boolean;
  isRecent: boolean;
  eventType: string;
  actionTextVi: string;
  path: string;
  ipAddress: string;
  countryCode: string;
  city: string;
  deviceLabel: string;
  createdAt: string;
}

export function LiveActivityRadar({ items }: { items: LiveRadarItem[] }) {
  const [filter, setFilter] = useState<"ALL" | "ACCOUNTS" | "HIGH_INTENT">("ALL");

  const filtered = items.filter((it) => {
    if (filter === "ACCOUNTS") return Boolean(it.userId);
    if (filter === "HIGH_INTENT") {
      return ["ADD_TO_CART", "BEGIN_CHECKOUT", "PURCHASE", "DROPSHIP_ORDER"].includes(
        it.eventType
      );
    }
    return true;
  });

  return (
    <div className="flex h-[480px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
      <div className="border-b border-slate-100 px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
            </span>
            <h3 className="text-sm font-extrabold text-slate-900">
              Ai đang vào web &amp; Đang làm gì
            </h3>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
            <Radio className="h-3 w-3 text-teal-600" />
            {filtered.length} người
          </span>
        </div>

        <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
          {(
            [
              { id: "ALL", label: "Tất cả" },
              { id: "ACCOUNTS", label: "Tài khoản đã đăng nhập" },
              { id: "HIGH_INTENT", label: "Giỏ hàng / Thanh toán" },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`rounded-lg px-2.5 py-1 font-bold transition-colors ${
                filter === f.id
                  ? "bg-teal-700 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 divide-y divide-slate-100 overflow-y-auto px-3 py-1">
        {filtered.length === 0 ? (
          <div className="flex h-full items-center justify-center text-xs text-slate-400">
            Chưa có hoạt động nào trong bộ lọc này.
          </div>
        ) : (
          <AnimatePresence initial={false} mode="popLayout">
            {filtered.map((item) => {
              const evMeta =
                EVENT_LABELS[item.eventType] || EVENT_LABELS.PAGE_VIEW;
              const country = getCountryMeta(item.countryCode);
              const isMobile = item.deviceLabel.startsWith("Điện thoại");
              return (
                <motion.div
                  key={item.key}
                  layout
                  initial={{ opacity: 0, y: -12, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{
                    type: "spring",
                    stiffness: 420,
                    damping: 32,
                    mass: 0.8,
                  }}
                  className="py-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            item.isOnline
                              ? "bg-emerald-500 shadow-[0_0_6px_#10b981]"
                              : item.isRecent
                                ? "bg-amber-400"
                                : "bg-slate-300"
                          }`}
                        />
                        <span className="truncate font-extrabold text-slate-900">
                          {item.shopName}
                        </span>
                        {item.phone && (
                          <span className="font-mono text-[10px] font-semibold text-slate-500">
                            {item.phone}
                          </span>
                        )}
                        {item.role === "DROPSHIP" && (
                          <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[9px] font-bold text-indigo-700">
                            Dropship
                          </span>
                        )}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${evMeta.badgeCls}`}
                        >
                          {evMeta.shortLabel}
                        </span>
                        <span className="text-[11px] font-medium text-slate-700">
                          {item.actionTextVi}
                        </span>
                      </div>
                    </div>

                    <span className="shrink-0 text-[10px] font-semibold text-slate-400">
                      {formatRelativeVi(item.createdAt)}
                    </span>
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3 text-slate-400" />
                      {country.flag} {item.city ? `${item.city}, ` : ""}
                      {country.nameVi}
                    </span>
                    <span className="font-mono text-slate-600">
                      IP: {item.ipAddress}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      {isMobile ? (
                        <Smartphone className="h-3 w-3 text-slate-400" />
                      ) : (
                        <Monitor className="h-3 w-3 text-slate-400" />
                      )}
                      {item.deviceLabel}
                    </span>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        )}
      </div>
    </div>
  );
}
