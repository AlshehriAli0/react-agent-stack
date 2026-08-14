import { observable } from "@legendapp/state";
import { persist } from "@/lib/storage";
import { reorderWithinSubset } from "@/modules/reorder";

export interface KeptItem {
  id: string;
  title: string;
  price: number;
  thumbnail: string;
}

interface KeptState {
  items: KeptItem[];
  // why: "the last thing I did wins" needs a fact to compare against the
  // server with, so every local edit stamps this and only a local edit does —
  // see `replaceAll` below, which is the server's answer, not a local edit.
  lastModifiedAt: number;
  // why: null means "never confirmed with the server", which reconciliation
  // treats the same as "everything local is unsynced".
  lastSyncedAt: number | null;
}

// why: `observable()` takes ownership of the object it is given, so a shared
// module-level constant becomes the store's own state and every write mutates
// it — see settings-store.ts for the same note.
const initialState = (): KeptState => ({ items: [], lastModifiedAt: 0, lastSyncedAt: null });

export const kept$ = observable<KeptState>(initialState());

persist(kept$, "kept-items");

export type KeptSyncStatus = "idle" | "syncing" | "synced" | "error";

// why: whether the last background push to the server succeeded is a fact
// about this session, not something worth losing sleep over persisting — the
// local list above is the one that has to survive a relaunch.
export const keptSyncStatus$ = observable<KeptSyncStatus>("idle");

// why: a one-shot message for whatever the launch reconciliation decided —
// not persisted, it is only worth telling the person once, right after it
// happens.
export const keptReconcileNotice$ = observable<string | null>(null);

const touch = () => {
  kept$.lastModifiedAt.set(Date.now());
};

export const keptActions = {
  add: (item: KeptItem) => {
    if (kept$.items.peek().some(existing => existing.id === item.id)) return;
    kept$.items.push(item);
    touch();
  },

  remove: (id: string) => {
    kept$.items.set(items => items.filter(item => item.id !== id));
    touch();
  },

  toggle: (item: KeptItem) => {
    if (kept$.items.peek().some(existing => existing.id === item.id)) {
      keptActions.remove(item.id);
      return;
    }
    keptActions.add(item);
  },

  reorderVisible: (visibleIdsInNewOrder: string[]) => {
    const fullIds = kept$.items.peek().map(item => item.id);
    const nextIds = reorderWithinSubset(fullIds, visibleIdsInNewOrder);
    const byId = new Map(kept$.items.peek().map(item => [item.id, item]));
    kept$.items.set(nextIds.map(id => byId.get(id)).filter((item): item is KeptItem => item !== undefined));
    touch();
  },

  // why: this is the server's answer arriving at launch, not something the
  // person just did — it must not stamp `lastModifiedAt`, or the next
  // reconciliation would mistake the server's own data for a pending local
  // edit that has to defend itself.
  replaceAll: (items: KeptItem[]) => {
    kept$.items.set(items);
  },

  clear: () => {
    kept$.set(initialState());
  },
};
