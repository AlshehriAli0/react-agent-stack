import { create } from 'zustand';

export type OriginRect = { x: number; y: number; width: number; height: number };

type TransitionState = {
  origin: (OriginRect & { productId: number }) | null;
  setOrigin: (productId: number, rect: OriginRect) => void;
};

/**
 * Carries the on-screen rect of the card that was tapped so the detail screen
 * can animate its hero image growing out from that exact spot instead of just
 * appearing (see the product-detail expand animation).
 */
export const useTransitionStore = create<TransitionState>((set) => ({
  origin: null,
  setOrigin: (productId, rect) => set({ origin: { productId, ...rect } }),
}));
