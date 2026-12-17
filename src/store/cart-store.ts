"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { CartItem } from "@/types/wholesale";
import { getEffectiveUnitPrice, normalizeOrderQuantity } from "@/lib/text";
import type { LiveStockMap } from "@/lib/inventory-sync";

export interface MergeTargetOrder {
  orderId: string;
  orderCode: string;
}

interface CartState {
  items: CartItem[];
  isOpen: boolean;
  mergeTarget: MergeTargetOrder | null;
  openCart: () => void;
  closeCart: () => void;
  toggleCart: () => void;
  setMergeTarget: (target: MergeTargetOrder | null) => void;
  clearMergeTarget: () => void;
  addItem: (item: Omit<CartItem, "quantity">, qty: number) => void;
  addManyItems: (entries: Array<{ item: Omit<CartItem, "quantity">; qty: number }>) => void;
  updateQuantity: (variantId: string, qty: number) => void;
  updateNote: (variantId: string, note: string) => void;
  syncLiveStock: (variantsMap: LiveStockMap) => void;
  syncLocaleNames: (
    localizedByVariantId: Record<
      string,
      { productName: string; variantName: string; packUnit: string }
    >
  ) => void;
  removeItem: (variantId: string) => void;
  clearCart: () => void;
}

export const useCartStore = create<CartState>()(
  persist(
    (set) => ({
      items: [],
      isOpen: false,
      mergeTarget: null,
      openCart: () => set({ isOpen: true }),
      closeCart: () => set({ isOpen: false }),
      toggleCart: () => set((s) => ({ isOpen: !s.isOpen })),
      setMergeTarget: (target) => set({ mergeTarget: target }),
      clearMergeTarget: () => set({ mergeTarget: null }),

      addItem: (item, qty) =>
        set((state) => {
          const existing = state.items.find((i) => i.variantId === item.variantId);
          const rawTarget = (existing?.quantity ?? 0) + qty;
          const normalized = Math.min(
            item.stockQty,
            normalizeOrderQuantity(rawTarget, item.moq, item.packSize)
          );
          if (normalized <= 0) return state;

          if (existing) {
            return {
              items: state.items.map((i) =>
                i.variantId === item.variantId
                  ? { ...item, quantity: normalized, note: i.note }
                  : i
              ),
            };
          }
          return {
            items: [...state.items, { ...item, quantity: normalized }],
          };
        }),

      addManyItems: (entries) =>
        set((state) => {
          const map = new Map(state.items.map((i) => [i.variantId, { ...i }]));
          for (const { item, qty } of entries) {
            if (qty <= 0 || item.stockQty <= 0) continue;
            const prev = map.get(item.variantId);
            const rawTarget = (prev?.quantity ?? 0) + qty;
            const normalized = Math.min(
              item.stockQty,
              normalizeOrderQuantity(rawTarget, item.moq, item.packSize)
            );
            if (normalized > 0) {
              map.set(item.variantId, {
                ...item,
                quantity: normalized,
                note: prev?.note,
              });
            }
          }
          return { items: Array.from(map.values()) };
        }),

      updateQuantity: (variantId, qty) =>
        set((state) => {
          if (qty <= 0) {
            return { items: state.items.filter((i) => i.variantId !== variantId) };
          }
          return {
            items: state.items.map((i) => {
              if (i.variantId !== variantId) return i;
              const normalized = normalizeOrderQuantity(qty, i.moq, i.packSize);
              const clamped =
                i.stockQty > 0 ? Math.min(i.stockQty, normalized) : Math.max(1, qty);
              return { ...i, quantity: clamped };
            }),
          };
        }),

      updateNote: (variantId, note) =>
        set((state) => ({
          items: state.items.map((i) =>
            i.variantId === variantId ? { ...i, note } : i
          ),
        })),

      syncLiveStock: (variantsMap) =>
        set((state) => {
          if (!state.items.length || !variantsMap) return state;
          let changed = false;
          const nextItems = state.items.map((item) => {
            const live = variantsMap[item.variantId];
            if (!live) return item;
            const nextPrice =
              live.wholesalePrice !== undefined
                ? live.wholesalePrice
                : item.basePrice;
            const nextQty =
              live.stockQty > 0
                ? Math.min(item.quantity, live.stockQty)
                : item.quantity;
            if (
              live.stockQty === item.stockQty &&
              nextPrice === item.basePrice &&
              nextQty === item.quantity
            ) {
              return item;
            }
            changed = true;
            return {
              ...item,
              stockQty: live.stockQty,
              basePrice: nextPrice,
              quantity: nextQty,
            };
          });
          return changed ? { items: nextItems } : state;
        }),

      syncLocaleNames: (localizedByVariantId) =>
        set((state) => {
          if (!state.items.length || !localizedByVariantId) return state;
          let changed = false;
          const nextItems = state.items.map((item) => {
            const loc = localizedByVariantId[item.variantId];
            if (!loc) return item;
            if (
              loc.productName === item.productName &&
              loc.variantName === item.variantName &&
              loc.packUnit === item.packUnit
            ) {
              return item;
            }
            changed = true;
            return {
              ...item,
              productName: loc.productName,
              variantName: loc.variantName,
              packUnit: loc.packUnit,
            };
          });
          return changed ? { items: nextItems } : state;
        }),

      removeItem: (variantId) =>
        set((state) => ({
          items: state.items.filter((i) => i.variantId !== variantId),
        })),

      clearCart: () => set({ items: [], mergeTarget: null }),
    }),
    {
      name: "ptw-wholesale-cart-v1",
      partialize: (state) => ({ items: state.items, mergeTarget: state.mergeTarget }),
    }
  )
);

export function computeCartSummary(items: CartItem[]) {
  let subtotal = 0;
  let totalUnits = 0;
  let totalSavings = 0;

  for (const item of items) {
    if (item.stockQty <= 0) continue;
    const effectivePrice = getEffectiveUnitPrice(
      item.basePrice,
      item.tierPrices,
      item.quantity
    );
    subtotal += effectivePrice * item.quantity;
    totalUnits += item.quantity;
    if (effectivePrice < item.basePrice) {
      totalSavings += (item.basePrice - effectivePrice) * item.quantity;
    }
  }

  const freeshipThreshold = 5_000_000;
  const remainingForFreeship = Math.max(0, freeshipThreshold - subtotal);
  const shippingFee = subtotal === 0 ? 0 : remainingForFreeship === 0 ? 0 : 50_000;

  return {
    skuCount: items.length,
    totalUnits,
    subtotal,
    totalSavings,
    freeshipThreshold,
    remainingForFreeship,
    shippingFee,
    grandTotal: subtotal + shippingFee,
  };
}
