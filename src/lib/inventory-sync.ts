"use client";

export const INVENTORY_SYNC_CHANNEL = "ptpet-inventory-sync";

export interface LiveStockEntry {
  stockQty: number;
  stockStatus: string;
  wholesalePrice?: number;
  imageUrl?: string;
}

export type LiveStockMap = Record<string, LiveStockEntry>;

type InventoryListener = (variants: LiveStockMap | null) => void;

const listeners = new Set<InventoryListener>();
let pollTimer: ReturnType<typeof setInterval> | null = null;
let sharedChannel: BroadcastChannel | null = null;
let lastServerFetchAt = 0;
let fetchInFlight = false;
let visibilityBound = false;

const POLL_INTERVAL_MS = 45_000; // Cross-device sync every 45s while tab is visible
const FOCUS_MIN_GAP_MS = 10_000; // Debounce focus/visibility refreshes to >=10s

async function pullServerLiveStock(force = false) {
  if (typeof window === "undefined" || listeners.size === 0) return;
  if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
  const now = Date.now();
  if (!force && now - lastServerFetchAt < FOCUS_MIN_GAP_MS) return;
  if (fetchInFlight) return;

  fetchInFlight = true;
  lastServerFetchAt = now;
  try {
    const res = await fetch("/api/products/live-stock", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    if (data?.variants && typeof data.variants === "object") {
      for (const cb of listeners) {
        cb(data.variants as LiveStockMap);
      }
    }
  } catch {
    // Ignore transient network errors
  } finally {
    fetchInFlight = false;
  }
}

function handleVisibilityOrFocus() {
  if (typeof document !== "undefined" && document.visibilityState === "visible") {
    void pullServerLiveStock(false);
  }
}

function startSharedSync() {
  if (typeof window === "undefined") return;

  if (!sharedChannel && "BroadcastChannel" in window) {
    try {
      sharedChannel = new BroadcastChannel(INVENTORY_SYNC_CHANNEL);
      sharedChannel.addEventListener("message", (ev: MessageEvent) => {
        if (ev.data?.type === "INVENTORY_UPDATED") {
          for (const cb of listeners) {
            cb(ev.data.variants || null);
          }
        }
      });
    } catch {
      sharedChannel = null;
    }
  }

  if (!pollTimer) {
    pollTimer = setInterval(() => {
      void pullServerLiveStock(false);
    }, POLL_INTERVAL_MS);
  }

  if (!visibilityBound) {
    visibilityBound = true;
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("focus", handleVisibilityOrFocus);
  }
}

function stopSharedSyncIfIdle() {
  if (listeners.size > 0) return;
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  if (sharedChannel) {
    try {
      sharedChannel.close();
    } catch {}
    sharedChannel = null;
  }
  if (visibilityBound && typeof window !== "undefined") {
    visibilityBound = false;
    document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    window.removeEventListener("focus", handleVisibilityOrFocus);
  }
}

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
 * Subscribe to both cross-tab (BroadcastChannel) AND cross-device (45s visible polling + focus refresh)
 * live inventory updates. Returns an unsubscribe cleanup function.
 */
export function subscribeInventoryUpdates(
  onUpdate: InventoryListener
): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  listeners.add(onUpdate);
  startSharedSync();

  return () => {
    listeners.delete(onUpdate);
    stopSharedSyncIfIdle();
  };
}
