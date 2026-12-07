"use client";

import { useEffect, useRef } from "react";
import { useCartStore } from "@/store/cart-store";
import { normalizeOrderQuantity } from "@/lib/text";
import type { CartItem } from "@/types/wholesale";

const CART_OWNER_KEY = "lyepet-cart-owner-v1";
const CART_LOCAL_TS_KEY = "lyepet-cart-local-ts-v1";

function serializeCompact(items: CartItem[]): string {
  return JSON.stringify(
    items.map((i) => ({
      variantId: i.variantId,
      quantity: i.quantity,
      note: i.note || "",
    }))
  );
}

/**
 * Synchronizes authenticated dealer's cart with PostgreSQL (/api/account/cart)
 * so items picked on Mobile seamlessly appear on Desktop and vice versa.
 */
export function CartSyncManager({
  isAuthenticated,
  userId,
}: {
  isAuthenticated: boolean;
  userId?: string | null;
}) {
  const hydratedRef = useRef(false);
  const lastPushedRef = useRef("");

  useEffect(() => {
    if (!isAuthenticated || !userId) {
      hydratedRef.current = false;
      lastPushedRef.current = "";
      if (useCartStore.getState().items.length > 0) {
        useCartStore.getState().clearCart();
      }
      if (typeof window !== "undefined") {
        window.localStorage.removeItem(CART_OWNER_KEY);
        window.localStorage.removeItem(CART_LOCAL_TS_KEY);
      }
      return;
    }

    let cancelled = false;
    let pushTimer: ReturnType<typeof setTimeout> | null = null;

    const pushToServer = async (items: CartItem[]) => {
      const compactStr = serializeCompact(items);
      if (compactStr === lastPushedRef.current) return;
      lastPushedRef.current = compactStr;
      try {
        await fetch("/api/account/cart", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          keepalive: true,
          body: JSON.stringify({
            items: items.map((i) => ({
              variantId: i.variantId,
              quantity: i.quantity,
              note: i.note || "",
            })),
          }),
        });
      } catch {
        // Non-blocking sync
      }
    };

    // 1. Initial pull & merge from server (scoped per userId + timestamp-aware)
    (async () => {
      try {
        const prevOwner =
          typeof window !== "undefined"
            ? window.localStorage.getItem(CART_OWNER_KEY)
            : null;
        if (prevOwner && prevOwner !== userId) {
          useCartStore.getState().clearCart();
          if (typeof window !== "undefined") {
            window.localStorage.removeItem(CART_LOCAL_TS_KEY);
          }
        }
        if (typeof window !== "undefined") {
          window.localStorage.setItem(CART_OWNER_KEY, userId);
        }

        const res = await fetch("/api/account/cart", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const json = await res.json();
        const serverItems: CartItem[] = Array.isArray(json.items)
          ? json.items
          : [];
        const serverUpdatedMs = json.updatedAt
          ? new Date(json.updatedAt).getTime()
          : 0;
        const localUpdatedMs =
          typeof window !== "undefined"
            ? Number(window.localStorage.getItem(CART_LOCAL_TS_KEY) || "0")
            : 0;
        const localItems = useCartStore.getState().items;

        // If server was updated more recently (including an intentional clear on another device), trust server
        if (serverUpdatedMs > 0 && serverUpdatedMs >= localUpdatedMs) {
          lastPushedRef.current = serializeCompact(serverItems);
          useCartStore.setState({ items: serverItems });
          if (typeof window !== "undefined") {
            window.localStorage.setItem(
              CART_LOCAL_TS_KEY,
              String(serverUpdatedMs)
            );
          }
        } else if (serverItems.length > 0 && localItems.length === 0) {
          if (localUpdatedMs > serverUpdatedMs) {
            // Local cart was intentionally cleared more recently than server — sync empty state
            await pushToServer([]);
          } else {
            lastPushedRef.current = serializeCompact(serverItems);
            useCartStore.setState({ items: serverItems });
          }
        } else if (serverItems.length > 0 && localItems.length > 0) {
          // Always preserve fresh commercial & localized fields from server, taking only user quantity/note from newer local edits
          const serverMap = new Map<string, CartItem>(
            serverItems.map((si) => [si.variantId, si])
          );
          const mergedMap = new Map<string, CartItem>();
          for (const si of serverItems) mergedMap.set(si.variantId, si);
          for (const li of localItems) {
            const fresh = serverMap.get(li.variantId);
            if (fresh) {
              const normQty = Math.min(
                fresh.stockQty,
                Math.max(
                  1,
                  normalizeOrderQuantity(li.quantity, fresh.moq, fresh.packSize)
                )
              );
              mergedMap.set(li.variantId, {
                ...fresh,
                quantity: normQty,
                note: li.note ?? fresh.note,
              });
            } else if (li.stockQty > 0) {
              mergedMap.set(li.variantId, li);
            }
          }
          const merged = Array.from(mergedMap.values());
          useCartStore.setState({ items: merged });
          await pushToServer(merged);
        } else if (localItems.length > 0 && serverItems.length === 0) {
          await pushToServer(localItems);
        }
      } catch {
        // Non-blocking
      } finally {
        if (!cancelled) hydratedRef.current = true;
      }
    })();

    // 2. Subscribe to Zustand cart updates (debounced 900ms) — ignore UI-only isOpen/locale/liveStock updates.
    // Register BEFORE initial fetch so early user clicks (+1 right after page open) immediately stamp CART_LOCAL_TS_KEY
    // and cannot be overwritten when GET /api/account/cart resolves.
    const unsub = useCartStore.subscribe((state, prevState) => {
      if (cancelled) return;
      if (state.items === prevState.items) return;
      if (serializeCompact(state.items) === serializeCompact(prevState.items)) {
        return;
      }
      if (typeof window !== "undefined") {
        window.localStorage.setItem(CART_LOCAL_TS_KEY, String(Date.now()));
      }
      if (!hydratedRef.current) return;
      if (pushTimer) clearTimeout(pushTimer);
      pushTimer = setTimeout(() => {
        pushToServer(state.items);
      }, 900);
    });

    return () => {
      cancelled = true;
      if (pushTimer) clearTimeout(pushTimer);
      unsub();
    };
  }, [isAuthenticated, userId]);

  return null;
}
