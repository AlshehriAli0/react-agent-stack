import { queryOptions } from "@tanstack/react-query";
import { fetchKeptList } from "./kept.requests";

export const keptQueries = {
  all: () => ["kept"] as const,

  remote: () =>
    queryOptions({
      queryKey: [...keptQueries.all(), "remote"],
      queryFn: ({ signal }) => fetchKeptList(signal),
      // why: read once to reconcile at launch, never a screen's own data —
      // a stale kept list sitting on disk is the opposite of what
      // reconciliation is for.
      meta: { persist: false },
    }),
};
