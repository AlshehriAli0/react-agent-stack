import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

import { fetchAllProducts, type Product } from '@/services/products-api';

const CACHE_KEY = 'products-cache-v1';
const PAGE_SIZE = 24;

type ProductsState = {
  status: 'idle' | 'loading' | 'loaded' | 'error';
  error: string | null;
  products: Product[];
  revealCount: number;
  hasCache: boolean;
  init: () => Promise<void>;
  retry: () => Promise<void>;
  loadMore: () => void;
};

async function readCache(): Promise<Product[] | null> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { products: Product[] };
    return parsed.products;
  } catch {
    return null;
  }
}

async function writeCache(products: Product[]) {
  try {
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify({ products, cachedAt: Date.now() }));
  } catch {
    // Non-fatal: worst case we just refetch next launch.
  }
}

export const useProductsStore = create<ProductsState>((set, get) => ({
  status: 'idle',
  error: null,
  products: [],
  revealCount: PAGE_SIZE,
  hasCache: false,

  init: async () => {
    if (get().status !== 'idle') return;
    set({ status: 'loading' });

    const cached = await readCache();
    if (cached && cached.length > 0) {
      set({ products: cached, hasCache: true });
    }

    try {
      const fresh = await fetchAllProducts();
      set({ products: fresh, status: 'loaded', error: null, hasCache: true });
      writeCache(fresh);
    } catch (err) {
      if (cached && cached.length > 0) {
        // We already have something on screen from cache; treat the failed
        // refresh as a soft error rather than blocking the whole screen.
        set({ status: 'loaded', error: (err as Error).message });
      } else {
        set({ status: 'error', error: (err as Error).message });
      }
    }
  },

  retry: async () => {
    set({ status: 'loading', error: null });
    try {
      const fresh = await fetchAllProducts();
      set({ products: fresh, status: 'loaded', error: null, hasCache: true });
      writeCache(fresh);
    } catch (err) {
      set({ status: get().hasCache ? 'loaded' : 'error', error: (err as Error).message });
    }
  },

  loadMore: () => {
    set((state) => ({
      revealCount: Math.min(state.revealCount + PAGE_SIZE, state.products.length),
    }));
  },
}));

export { PAGE_SIZE };
