import { useEffect, useRef } from "react";
import { useRemoteKeptList } from "@/api/kept";
import { kept$, keptActions, keptReconcileNotice$ } from "@/stores/kept-store";

// why: reconciles once per launch, against whatever the server answers first
// — `useKeptSync` (mounted alongside this) is the only thing allowed to
// change the server after that, so a background refetch of this query must
// never be allowed to reconcile a second time this session.
export const useKeptReconcile = () => {
  const remote = useRemoteKeptList();
  const reconciledRef = useRef(false);

  useEffect(() => {
    if (reconciledRef.current || remote.data === undefined) return;
    reconciledRef.current = true;

    const localItems = kept$.items.peek();
    const remoteItems = remote.data;
    const sameOrder =
      localItems.length === remoteItems.length && localItems.every((item, index) => item.id === remoteItems[index]?.id);
    if (sameOrder) return;

    // why: a local edit made since the last confirmed push is one the server
    // has never seen, so it wins outright — `useKeptSync`'s own mount-time
    // push (it fires on every launch, not just this one) is what re-sends it.
    const hasUnsyncedLocalChange = kept$.lastModifiedAt.peek() > (kept$.lastSyncedAt.peek() ?? 0);
    if (hasUnsyncedLocalChange) {
      keptReconcileNotice$.set("Kept your latest changes — nothing was lost.");
      return;
    }

    keptActions.replaceAll(remoteItems);
    keptReconcileNotice$.set("Loaded your kept list from the server.");
  }, [remote.data]);
};
