import { useEffect, useRef } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

/**
 * Remembers where you were scrolled to before you started narrowing a list down
 * with search, so clearing the search can put you back rather than resetting to
 * the top. Restoring happens on the next content-size change after the query
 * goes back to empty (the list needs to have re-rendered with full data first).
 */
export function useScrollMemory(query: string) {
  const lastOffset = useRef(0);
  const savedOffset = useRef(0);
  const wasSearching = useRef(false);
  const pendingRestore = useRef(false);

  useEffect(() => {
    const isSearching = query.length > 0;
    if (isSearching && !wasSearching.current) {
      savedOffset.current = lastOffset.current;
    } else if (!isSearching && wasSearching.current) {
      pendingRestore.current = true;
    }
    wasSearching.current = isSearching;
  }, [query]);

  function onScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    if (!pendingRestore.current) {
      lastOffset.current = event.nativeEvent.contentOffset.y;
    }
  }

  function consumeRestore(): number | null {
    if (!pendingRestore.current) return null;
    pendingRestore.current = false;
    return savedOffset.current;
  }

  return { onScroll, consumeRestore };
}
