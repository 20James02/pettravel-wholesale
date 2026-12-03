"use client";

export const INVENTORY_SYNC_CHANNEL = "ptpet-inventory-sync";

export interface LiveStockEntry {
  stockQty: number;
  stockStatus: string;
  wholesalePrice?: number;
  imageUrl?: string;
}

export type LiveStockMap = Record<string, LiveStockEntry>;

/**
 * Notify all open browser tabs (Client Catalog, Cart, Checkout, Admin Inventory, Admin Products)
 * that one or more variant stock/price values have changed.
 */
export function broadcastInventoryUpdate(variants?: LiveStockMap) {
  if (typeof window === "undefined") return;
  try {
    if ("BroadcastChannel" in window) {
      const ch = new BroadcastChannel(INVENTORY_SYNC_CHANNEL);
      ch.postMessage({
        type: "INVENTORY_UPDATED",
        updatedAt: Date.now(),
        variants: variants || null,
      });
      ch.close();
    }
  } catch {
    // Ignore unsupported environments
  }
}

/**
 * Subscribe to cross-tab inventory updates.
 * Returns an unsubscribe cleanup function.
 */
export function subscribeInventoryUpdates(
  onUpdate: (variants: LiveStockMap | null) => void
): () => void {
  if (typeof window === "undefined" || !("BroadcastChannel" in window)) {
    return () => {};
  }
  try {
    const ch = new BroadcastChannel(INVENTORY_SYNC_CHANNEL);
    const handler = (ev: MessageEvent) => {
      if (ev.data?.type === "INVENTORY_UPDATED") {
        onUpdate(ev.data.variants || null);
      }
    };
    ch.addEventListener("message", handler);
    return () => {
      ch.removeEventListener("message", handler);
      ch.close();
    };
  } catch {
    return () => {};
  }
}
