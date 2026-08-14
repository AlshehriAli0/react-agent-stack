import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

import { fetchRemoteFavorites, pushRemoteFavorites } from '@/services/favorites-sync-api';
import { subscribeOnline } from '@/hooks/use-online';

const STORAGE_KEY = 'favorites-v1';
const SYNC_DEBOUNCE_MS = 700;
const RECONCILE_NOTE_MS = 5000;

type FavoritesState = {
  order: number[];
  updatedAt: number;
  hydrated: boolean;
  syncStatus: 'idle' | 'syncing' | 'error' | 'synced';
  syncError: string | null;
  /** Reassurance message shown once after a hydrate/push resolves a local-vs-remote conflict. */
  reconcileNote: string | null;
  hydrate: () => Promise<void>;
  toggle: (id: number) => void;
  setOrder: (order: number[]) => void;
  isFavorite: (id: number) => boolean;
  dismissReconcileNote: () => void;
};

let syncTimer: ReturnType<typeof setTimeout> | null = null;
let onlineUnsubscribe: (() => void) | null = null;
let reconcileNoteTimer: ReturnType<typeof setTimeout> | null = null;

// Only one PUT is ever in flight; if the favorites change again while one is
// out, we don't fire a second request in parallel (that's how a stale response
// could win a race with a newer one) — we just remember to re-run once the
// in-flight one settles, always reading the *latest* order/updatedAt at that
// point. This guarantees the server converges to "whatever was picked last."
let syncInFlight = false;
let syncPending = false;

function showReconcileNote(set: (partial: Partial<FavoritesState>) => void, note: string) {
  if (reconcileNoteTimer) clearTimeout(reconcileNoteTimer);
  set({ reconcileNote: note });
  reconcileNoteTimer = setTimeout(() => set({ reconcileNote: null }), RECONCILE_NOTE_MS);
}

async function persistLocal(order: number[], updatedAt: number) {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ order, updatedAt }));
  } catch {
    // Local storage failing is rare (disk full etc); the in-memory state still
    // holds the truth for this session, which is the best we can do.
  }
}

async function runSync(get: () => FavoritesState, set: (partial: Partial<FavoritesState>) => void) {
  if (syncInFlight) {
    // A push is already out. Don't start a second one — just make sure we
    // run again (with whatever is current by then) once it settles.
    syncPending = true;
    return;
  }
  syncInFlight = true;
  const { order, updatedAt } = get();
  set({ syncStatus: 'syncing', syncError: null });
  try {
    const stored = await pushRemoteFavorites({ order, updatedAt });
    if (stored.updatedAt > get().updatedAt) {
      // Another device's write already won by the time ours landed, and we
      // haven't changed our mind again since sending ours — adopt the winner
      // now rather than waiting for next launch to notice.
      set({ order: stored.order, updatedAt: stored.updatedAt, syncStatus: 'synced', syncError: null });
      persistLocal(stored.order, stored.updatedAt);
      showReconcileNote(set, 'Synced from your other device — nothing was lost');
    } else {
      set({ syncStatus: 'synced', syncError: null });
    }
  } catch (err) {
    set({ syncStatus: 'error', syncError: (err as Error).message });
  } finally {
    syncInFlight = false;
    if (syncPending) {
      syncPending = false;
      runSync(get, set);
    }
  }
}

function scheduleSync(get: () => FavoritesState, set: (partial: Partial<FavoritesState>) => void) {
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => runSync(get, set), SYNC_DEBOUNCE_MS);
}

export const useFavoritesStore = create<FavoritesState>((set, get) => ({
  order: [],
  updatedAt: 0,
  hydrated: false,
  syncStatus: 'idle',
  syncError: null,
  reconcileNote: null,

  hydrate: async () => {
    if (get().hydrated) return;

    let localOrder: number[] = [];
    let localUpdatedAt = 0;
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { order: number[]; updatedAt: number };
        localOrder = parsed.order;
        localUpdatedAt = parsed.updatedAt;
      }
    } catch {
      // Fall through with whatever we have (nothing) — never block startup on this.
    }

    set({ order: localOrder, updatedAt: localUpdatedAt, hydrated: true });

    try {
      const remote = await fetchRemoteFavorites();
      // Re-read current state rather than trusting localOrder/localUpdatedAt from
      // above: the user may have already toggled something while this fetch was
      // in flight, and that action must not be clobbered by a now-stale remote
      // snapshot — same "last thing I did wins" guarantee as the sync push path.
      const current = get();
      if (!remote) {
        // Nothing on the server yet — this device's copy is the only one, push it up.
        if (current.order.length > 0) scheduleSync(get, set);
      } else {
        const sameOrder = JSON.stringify(remote.order) === JSON.stringify(current.order);
        if (remote.updatedAt > current.updatedAt) {
          // The server has a newer write than this device does — it wins, per
          // "the last thing I did wins." Adopt it, but say so if it actually
          // changed anything, so it's clear this device's list wasn't wiped by
          // accident.
          set({ order: remote.order, updatedAt: remote.updatedAt, syncStatus: 'synced' });
          persistLocal(remote.order, remote.updatedAt);
          if (!sameOrder) showReconcileNote(set, 'Synced from your other device — nothing was lost');
        } else if (!sameOrder) {
          // This device's write is newer than the server's stale copy — push it
          // up rather than waiting for the next change to trigger a sync.
          set({ syncStatus: 'synced' });
          showReconcileNote(set, 'Your latest changes are saved — nothing was lost');
          scheduleSync(get, set);
        } else {
          set({ syncStatus: 'synced' });
        }
      }
    } catch (err) {
      // No remote reachable yet — local data (just set above) remains authoritative.
      set({ syncStatus: 'error', syncError: (err as Error).message });
    }

    if (!onlineUnsubscribe) {
      onlineUnsubscribe = subscribeOnline((isOnline) => {
        if (isOnline && get().syncStatus === 'error') {
          scheduleSync(get, set);
        }
      });
    }
  },

  toggle: (id) => {
    const { order } = get();
    const updatedAt = Date.now();
    const nextOrder = order.includes(id) ? order.filter((x) => x !== id) : [id, ...order];
    set({ order: nextOrder, updatedAt });
    persistLocal(nextOrder, updatedAt);
    scheduleSync(get, set);
  },

  setOrder: (nextOrder) => {
    const updatedAt = Date.now();
    set({ order: nextOrder, updatedAt });
    persistLocal(nextOrder, updatedAt);
    scheduleSync(get, set);
  },

  isFavorite: (id) => get().order.includes(id),

  dismissReconcileNote: () => {
    if (reconcileNoteTimer) clearTimeout(reconcileNoteTimer);
    set({ reconcileNote: null });
  },
}));
