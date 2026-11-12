'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type CartLine = {
  variantId: string;
  productId: string;
  slug: string;
  title: string;
  vendorName: string;
  vendorSlug: string;
  image?: string;
  size: string;
  color: string;
  unitPricePaisa: number;
  quantity: number;
  stock: number;
};

type CartState = {
  lines: CartLine[];
  add: (line: CartLine) => void;
  setQuantity: (variantId: string, quantity: number) => void;
  remove: (variantId: string) => void;
  clear: () => void;
};

/**
 * Optimistic cart state, persisted per-device (survives refresh & sessions).
 * Server-side Cart (guest token / user) is the source of truth; API routes in
 * /api/cart sync this store. Merge happens server-side on login.
 */
export const useCart = create<CartState>()(
  persist(
    (set) => ({
      lines: [],
      add: (line) =>
        set((s) => {
          const existing = s.lines.find((l) => l.variantId === line.variantId);
          if (existing) {
            const qty = Math.min(existing.quantity + line.quantity, line.stock);
            return { lines: s.lines.map((l) => (l.variantId === line.variantId ? { ...l, quantity: qty } : l)) };
          }
          return { lines: [...s.lines, { ...line, quantity: Math.min(line.quantity, line.stock) }] };
        }),
      setQuantity: (variantId, quantity) =>
        set((s) => ({
          lines: s.lines.map((l) => (l.variantId === variantId ? { ...l, quantity: Math.max(1, Math.min(quantity, l.stock)) } : l)),
        })),
      remove: (variantId) => set((s) => ({ lines: s.lines.filter((l) => l.variantId !== variantId) })),
      clear: () => set({ lines: [] }),
    }),
    { name: 'trae-cart' },
  ),
);

export const cartCount = (lines: CartLine[]) => lines.reduce((a, l) => a + l.quantity, 0);
export const cartSubtotalPaisa = (lines: CartLine[]) => lines.reduce((a, l) => a + l.unitPricePaisa * l.quantity, 0);
