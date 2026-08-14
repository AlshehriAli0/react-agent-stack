/**
 * Re-slots a reordered subsequence back into the full list, leaving items that
 * weren't part of the filtered subsequence exactly where they were. This is what
 * lets drag-to-reorder work correctly while the favorites list is narrowed by search:
 * we only ever see/move the filtered subset, then splice the new relative order of
 * that subset back into the original positions it occupied.
 */
export function applyFilteredReorder<T>(fullOrder: T[], newFilteredOrder: T[]): T[] {
  const filteredSet = new Set(newFilteredOrder);
  const queue = [...newFilteredOrder];
  return fullOrder.map((item) => (filteredSet.has(item) ? queue.shift()! : item));
}
