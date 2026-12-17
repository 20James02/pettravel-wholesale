"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  X,
  Trash2,
  ShoppingCart,
  ArrowRight,
  Truck,
  Sparkles,
  Minus,
  Plus,
  Copy,
  Check,
} from "lucide-react";
import { computeCartSummary, useCartStore } from "@/store/cart-store";
import { formatVnd, getEffectiveUnitPrice } from "@/lib/text";
import { useI18n } from "@/components/I18nProvider";
import { useSettings } from "@/components/SettingsProvider";
import { useContactChannel } from "@/components/ContactChannelProvider";
import { subscribeInventoryUpdates } from "@/lib/inventory-sync";

export function CartDrawer({
  isAuthenticated,
  allowBelowMinOrder = false,
}: {
  isAuthenticated: boolean;
  allowBelowMinOrder?: boolean;
}) {
  const { dict, ui, locale, formatPrice, formatUsd } = useI18n();
  const settings = useSettings();
  const contact = useContactChannel();
  const {
    items,
    isOpen,
    mergeTarget,
    clearMergeTarget,
    closeCart,
    updateQuantity,
    removeItem,
    clearCart,
  } = useCartStore();
  const [copiedQuote, setCopiedQuote] = useState(false);

  // Sync live stock whenever CartDrawer opens or Admin updates inventory
  useEffect(() => {
    const pull = () => {
      if (useCartStore.getState().items.length === 0) return;
      fetch("/api/products/live-stock", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d?.variants) useCartStore.getState().syncLiveStock(d.variants);
        })
        .catch(() => {});
    };

    if (isOpen) pull();

    const unsub = subscribeInventoryUpdates((variants) => {
      if (variants) useCartStore.getState().syncLiveStock(variants);
      else pull();
    });
    return unsub;
  }, [isOpen]);

  const baseSummary = computeCartSummary(items);
  const rawFreeship = settings.freeshipThreshold ?? 5_000_000;
  const hasFreeshipProgram = rawFreeship > 0;
  const dynamicFreeship = hasFreeshipProgram ? rawFreeship : 5_000_000;
  const minOrderAmount = Math.max(0, settings.minOrderAmount ?? 2_000_000);
  const isBelowMinOrder =
    isAuthenticated &&
    !mergeTarget &&
    !allowBelowMinOrder &&
    minOrderAmount > 0 &&
    baseSummary.subtotal < minOrderAmount;
  const remainingForMinOrder = Math.max(0, minOrderAmount - baseSummary.subtotal);
  const minOrderProgressPct =
    minOrderAmount > 0
      ? Math.min(100, Math.round((baseSummary.subtotal / minOrderAmount) * 100))
      : 100;
  const summary = {
    ...baseSummary,
    freeshipThreshold: dynamicFreeship,
    remainingForFreeship: Math.max(0, dynamicFreeship - baseSummary.subtotal),
  };
  const progressPct = Math.min(
    100,
    Math.round((summary.subtotal / summary.freeshipThreshold) * 100)
  );

  const handleCopyZaloQuote = () => {
    const lines = items.map((it, idx) => {
      const unit = getEffectiveUnitPrice(it.basePrice, it.tierPrices, it.quantity);
      return `${idx + 1}. [${it.sku}] ${it.productName} (${it.variantName}) x ${it.quantity} ${it.packUnit} = ${formatPrice(unit * it.quantity)}`;
    });
    const text = [
      `${ui.quoteHeaderTitle} (${summary.skuCount} SKU · ${summary.totalUnits} ${ui.pcsUnit}):`,
      ...lines,
      `${ui.estimatedTotal}: ${formatPrice(summary.subtotal)}`,
      contact.isWhatsApp
        ? `(WhatsApp: ${contact.adminPhone})`
        : `(Phí ship xác nhận theo thực tế qua Zalo ${contact.adminPhone})`,
    ].join("\n");
    navigator.clipboard.writeText(text);
    setCopiedQuote(true);
    setTimeout(() => setCopiedQuote(false), 2000);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex justify-end print:hidden">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-[2px]"
            onClick={closeCart}
          />
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 360, damping: 34 }}
            className="relative z-10 flex h-full w-full max-w-md flex-col bg-white shadow-2xl"
          >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
              <ShoppingCart className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {dict.cart.title} ({summary.skuCount} SKU)
              </h2>
              <p className="text-xs text-slate-500">
                {summary.totalUnits} {dict.cart.totalUnits}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {items.length > 0 && (
              <button
                onClick={clearCart}
                className="rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-rose-50 hover:text-rose-600"
              >
                {dict.cart.clearAll}
              </button>
            )}
            <button
              onClick={closeCart}
              className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label={dict.catalog.cancel}
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Freeship progress */}
        {isAuthenticated && items.length > 0 && hasFreeshipProgram && (
          <div className="border-b border-slate-100 bg-slate-50 px-5 py-3">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-medium text-slate-700">
                <Truck className="h-3.5 w-3.5 text-teal-600" />
                {summary.remainingForFreeship === 0 ? (
                  <span className="text-emerald-700">
                    {ui.freeshipReached}
                  </span>
                ) : (
                  <span>
                    {ui.addMoreForFreeship}{" "}
                    <strong className="tabular-nums text-teal-700">
                      {formatPrice(summary.remainingForFreeship)}
                    </strong>{" "}
                    {ui.forFreeshipSuffix}
                  </span>
                )}
              </span>
              <span className="tabular-nums font-semibold text-slate-500">
                {progressPct}%
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full rounded-full bg-teal-600 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            {summary.remainingForFreeship > 0 && (
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500">
                  {ui.freeshipUpsell}
                </span>
                <Link
                  href="/?tag=bestseller"
                  onClick={closeCart}
                  className="shrink-0 rounded-lg border border-teal-200 bg-white px-2.5 py-1 text-[11px] font-bold text-teal-700 hover:bg-teal-50"
                >
                  {ui.viewBestSellers}
                </Link>
              </div>
            )}
          </div>
        )}

        {/* Item list */}
        <div className="flex-1 divide-y divide-slate-100 overflow-y-auto overscroll-contain px-4 sm:px-5">
          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center py-16 text-center">
              <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                <ShoppingCart className="h-7 w-7" />
              </div>
              <p className="text-sm font-semibold text-slate-800">
                {ui.emptyCartTitle}
              </p>
              <p className="mt-1 max-w-xs text-xs text-slate-500">
                {ui.emptyCartSub}
              </p>
              <Link
                href="/quick-order"
                onClick={closeCart}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
              >
                {dict.catalog.openQuickOrder}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ) : (
            items.map((item) => {
              const effectivePrice = getEffectiveUnitPrice(
                item.basePrice,
                item.tierPrices,
                item.quantity
              );
              const isDiscounted = effectivePrice < item.basePrice;
              const lineTotal = effectivePrice * item.quantity;

              return (
                <div key={item.variantId} className="flex gap-3 py-3.5">
                  <img
                    src={item.imageUrl}
                    alt={item.productName}
                    className="h-14 w-14 shrink-0 rounded-lg border border-slate-200 object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                          {item.sku}
                        </span>
                        <h3 className="mt-0.5 truncate text-xs font-semibold text-slate-900">
                          {item.productName}
                        </h3>
                        <p className="text-[11px] text-slate-500">
                          {item.variantName} · MOQ {item.moq}
                          {item.packSize > 1 ? ` · ×${item.packSize}` : ""}
                        </p>
                      </div>
                      <button
                        onClick={() => removeItem(item.variantId)}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        title={dict.catalog.cancel}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2">
                      <div className="flex items-center rounded-lg border border-slate-200 bg-white">
                        <button
                          onClick={() => {
                            if (item.quantity <= item.moq) {
                              removeItem(item.variantId);
                            } else {
                              updateQuantity(
                                item.variantId,
                                item.quantity - item.packSize
                              );
                            }
                          }}
                          className="px-2 py-1 text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <input
                          type="number"
                          min={1}
                          max={item.stockQty}
                          value={item.quantity}
                          onChange={(e) =>
                            updateQuantity(
                              item.variantId,
                              Math.max(0, parseInt(e.target.value || "0", 10))
                            )
                          }
                          className="w-12 border-x border-slate-200 py-1 text-center text-xs font-semibold tabular-nums text-slate-900 focus:outline-none"
                        />
                        <button
                          onClick={() =>
                            updateQuantity(
                              item.variantId,
                              item.quantity + item.packSize
                            )
                          }
                          className="px-2 py-1 text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>

                      <div className="text-right">
                        {isAuthenticated ? (
                          <>
                            <div className="text-xs font-bold tabular-nums text-slate-900">
                              {formatVnd(lineTotal)}
                              {formatUsd(lineTotal) && (
                                <span className="ml-1 text-[10px] font-semibold text-slate-500">
                                  ({formatUsd(lineTotal)})
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] tabular-nums text-slate-500">
                              {isDiscounted ? (
                                <span className="font-medium text-emerald-700">
                                  {formatVnd(effectivePrice)}/{item.packUnit}
                                  {formatUsd(effectivePrice) ? ` (${formatUsd(effectivePrice)})` : ""}
                                </span>
                              ) : (
                                <span>
                                  {formatVnd(effectivePrice)}/{item.packUnit}
                                  {formatUsd(effectivePrice) ? ` (${formatUsd(effectivePrice)})` : ""}
                                </span>
                              )}
                            </div>
                          </>
                        ) : (
                          <span className="rounded bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                            {ui.loginToSeePrice}
                          </span>
                        )}
                      </div>
                    </div>

                    {isAuthenticated && (() => {
                      const nextTier = [...item.tierPrices]
                        .sort((a, b) => a.minQty - b.minQty)
                        .find(
                          (t) =>
                            t.minQty > item.quantity &&
                            t.minQty <= item.stockQty &&
                            t.price < effectivePrice
                        );
                      if (!nextTier) return null;
                      const diff = nextTier.minQty - item.quantity;
                      return (
                        <div className="mt-1.5 flex items-center justify-between rounded-md bg-amber-50 px-2 py-1 text-[10px] font-medium text-amber-900">
                          <span>
                            {ui.tierUpsellPrefix} <strong>+{diff}</strong> {ui.tierUpsellMid}{" "}
                            <strong>{formatPrice(nextTier.price)}</strong>/{item.packUnit}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.variantId, nextTier.minQty)}
                            className="ml-2 shrink-0 rounded bg-amber-200/80 px-1.5 py-0.5 font-bold text-amber-950 hover:bg-amber-300"
                          >
                            +{diff}
                          </button>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        {items.length > 0 && (
          <div className="border-t border-slate-200 bg-slate-50 p-5">
            {isAuthenticated && summary.totalSavings > 0 && (
              <div className="mb-2 flex items-center justify-between rounded-lg bg-emerald-50 px-3 py-1.5 text-xs text-emerald-800">
                <span className="flex items-center gap-1 font-medium">
                  <Sparkles className="h-3.5 w-3.5" />
                  {ui.tierSavedLabel}
                </span>
                <span className="font-bold tabular-nums">
                  -{formatPrice(summary.totalSavings)}
                </span>
              </div>
            )}
            {isAuthenticated ? (
              <div className="space-y-1 text-xs text-slate-600">
                <div className="flex justify-between">
                  <span>{dict.cart.subtotal} ({summary.totalUnits})</span>
                  <span className="font-semibold tabular-nums text-slate-900">
                    {formatPrice(summary.subtotal)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>{dict.cart.shipping}</span>
                  <span className="font-medium text-teal-700">
                    {contact.isWhatsApp
                      ? "WhatsApp"
                      : dict.cart.shippingByZalo}
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-900">
                  <span>{dict.cart.estimatedTotal}</span>
                  <span className="tabular-nums text-teal-700">
                    {formatPrice(summary.subtotal)}
                  </span>
                </div>
                {locale !== "vi" && (
                  <p className="pt-1 text-[10px] leading-snug text-slate-400">
                    {ui.usdApproxNote}
                  </p>
                )}
              </div>
            ) : (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                {ui.guestPriceDesc}
              </div>
            )}

            {mergeTarget && (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-xs text-teal-900">
                <span>
                  {locale === "vi"
                    ? `Đang gộp thêm vào đơn `
                    : `Merging into order `}
                  <strong className="font-mono">{mergeTarget.orderCode}</strong>
                </span>
                <button
                  type="button"
                  onClick={clearMergeTarget}
                  className="text-[11px] font-semibold text-teal-700 underline hover:text-rose-600"
                >
                  {locale === "vi" ? "Hủy gộp" : "Cancel"}
                </button>
              </div>
            )}

            {isBelowMinOrder && (
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <div className="flex items-center justify-between font-bold">
                  <span>
                    {ui.minOrderLabel}: {formatPrice(minOrderAmount)}
                  </span>
                  <span className="tabular-nums">{minOrderProgressPct}%</span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-amber-200/70">
                  <div
                    className="h-full rounded-full bg-amber-600 transition-all"
                    style={{ width: `${minOrderProgressPct}%` }}
                  />
                </div>
                <p className="mt-1.5 text-[11px]">
                  {ui.minOrderNeedMore}{" "}
                  <strong>{formatPrice(remainingForMinOrder)}</strong>
                </p>
              </div>
            )}

            {isAuthenticated ? (
              <div className="mt-4 space-y-2">
                {isBelowMinOrder ? (
                  <button
                    type="button"
                    disabled
                    className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl bg-slate-300 px-4 py-3 text-xs font-bold text-slate-600"
                  >
                    {ui.minOrderBtnBlocked}: +{formatPrice(remainingForMinOrder)} ({ui.minOrderLabel} {formatPrice(minOrderAmount)})
                  </button>
                ) : (
                  <Link
                    href="/checkout"
                    onClick={closeCart}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-teal-800"
                  >
                    {mergeTarget
                      ? locale === "vi"
                        ? `Gộp vào đơn ${mergeTarget.orderCode}`
                        : `Merge into ${mergeTarget.orderCode}`
                      : dict.cart.checkoutCta}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                )}
                <button
                  type="button"
                  onClick={handleCopyZaloQuote}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:border-teal-600 hover:text-teal-700"
                >
                  {copiedQuote ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      {ui.copiedQuoteBtn}
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-teal-700" />
                      {ui.copyQuoteBtn}
                    </>
                  )}
                </button>
              </div>
            ) : (
              <Link
                href="/login"
                onClick={closeCart}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white hover:bg-slate-800"
              >
                {dict.cart.loginToOrder}
                <ArrowRight className="h-4 w-4" />
              </Link>
            )}
          </div>
        )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
