"use client";

import { useEffect, useRef } from "react";
import { useCartStore } from "@/store/cart-store";
import type { CartItem } from "@/types/wholesale";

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

    // 1. Initial pull & merge from server
    (async () => {
      try {
        const res = await fetch("/api/account/cart", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const json = await res.json();
        const serverItems: CartItem[] = Array.isArray(json.items)
          ? json.items
          : [];
        const localItems = useCartStore.getState().items;

        if (serverItems.length > 0 && localItems.length === 0) {
          lastPushedRef.current = serializeCompact(serverItems);
          useCartStore.setState({ items: serverItems });
        } else if (serverItems.length > 0 && localItems.length > 0) {
          // Merge by variantId (prefer local qty if same SKU, keep server items missing locally)
          const mergedMap = new Map<string, CartItem>();
          for (const si of serverItems) mergedMap.set(si.variantId, si);
          for (const li of localItems) mergedMap.set(li.variantId, li);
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

    // 2. Subscribe to Zustand cart updates (debounced 900ms)
    const unsub = useCartStore.subscribe((state) => {
      if (!hydratedRef.current || cancelled) return;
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
