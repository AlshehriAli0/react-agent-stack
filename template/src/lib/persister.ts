import { observable, syncState, when } from "@legendapp/state";
import type { PersistedClient, Persister } from "@tanstack/react-query-persist-client";

import { persist } from "@/lib/storage";

const cache$ = observable<PersistedClient | undefined>(undefined);

persist(cache$, "tanstack-query-cache");

export const persister: Persister = {
  persistClient: client => {
    cache$.set(client);
  },
  removeClient: () => {
    cache$.delete();
  },
  restoreClient: async () => {
    await when(syncState(cache$).isPersistLoaded);
    return cache$.peek();
  },
};
