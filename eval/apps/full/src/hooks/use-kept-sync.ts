import { useObserve } from "@legendapp/state/react";
import { useEffect, useRef } from "react";
import { useSyncKeptList } from "@/api/kept";
import { kept$, keptSyncStatus$ } from "@/stores/kept-store";

const SYNC_DEBOUNCE_MS = 1200;

const isAbortError = (error: unknown) => error instanceof Error && error.name === "AbortError";

// why: fires a background push to the server every time the kept list settles
// after a change, mounted once at the root so it keeps syncing whether or not
// the kept sheet is open. The local store above is written first and is never
// touched by a failed push, which is what keeps a dropped connection from
// losing anything the user already kept.
export const useKeptSync = () => {
  const sync = useSyncKeptList();
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  // why: a push already in flight when the person changes their mind again
  // must not be the one that decides the final status — only the most recent
  // generation is allowed to write `keptSyncStatus$`.
  const generationRef = useRef(0);

  useObserve(() => {
    const ids = kept$.items.get().map(item => item.id);

    if (timeoutRef.current) clearTimeout(timeoutRef.current);

    if (ids.length === 0) {
      controllerRef.current?.abort();
      keptSyncStatus$.set("idle");
      return;
    }

    timeoutRef.current = setTimeout(() => {
      // why: abort whatever push is still in flight before sending this one,
      // so the server is never handed an older list after a newer one —
      // requests never race, the latest local state always sends last.
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      const generation = ++generationRef.current;

      keptSyncStatus$.set("syncing");
      sync.mutate(
        { ids, signal: controller.signal },
        {
          onSuccess: () => {
            if (generation !== generationRef.current) return;
            kept$.lastSyncedAt.set(Date.now());
            keptSyncStatus$.set("synced");
          },
          onError: error => {
            if (isAbortError(error)) return;
            if (generation !== generationRef.current) return;
            keptSyncStatus$.set("error");
          },
        },
      );
    }, SYNC_DEBOUNCE_MS);
  });

  useEffect(
    () => () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      controllerRef.current?.abort();
    },
    [],
  );
};
