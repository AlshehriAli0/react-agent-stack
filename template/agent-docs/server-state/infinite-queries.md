# A feed is one growing cache entry per filter

Build it in the key factory with `infiniteQueryOptions()` in place of `queryOptions()`, and put `gcTime: 0`
in the hook. Every filter combination is its own entry holding every page the user scrolled through, so
without that one line a session accumulates all of them, and the persisted cache writes them to disk on the
way. A list with a known end, or a table with numbered pages, is an ordinary query with the page in its key
— this is for the ones that grow while someone scrolls.

## Contents

- [Cursor pagination](#cursor-pagination)
- [Offset pagination](#offset-pagination)
- [Wiring it to a list](#wiring-it-to-a-list)
- [Patching pages from a mutation](#patching-pages-from-a-mutation)
- [Keeping memory bounded](#keeping-memory-bounded)
- [Going deeper](#going-deeper)

## Cursor pagination

```ts
export const postQueries = {
  all: () => ["posts"] as const,
  infinites: () => [...postQueries.all(), "infinite"] as const,

  infinite: (filters?: PostFilters) => {
    const limit = 40;
    return infiniteQueryOptions({
      queryKey: [...postQueries.infinites(), { filters, limit }],
      initialPageParam: null as { id: string; createdAt: string } | null,
      queryFn: ({ pageParam, signal }) => fetchPostsPage({ limit, filters, cursor: pageParam }, signal),
      getNextPageParam: lastPage => {
        if (lastPage.length < limit) return undefined;
        const last = lastPage[lastPage.length - 1];
        return last && { id: last.id, createdAt: last.createdAt };
      },
    });
  },
};
```

```ts
interface UseInfinitePostsOptions {
  filters?: PostFilters;
  queryConfig?: InfiniteQueryConfig<typeof postQueries.infinite>;
}

export const useInfinitePosts = ({ queryConfig = {}, filters }: UseInfinitePostsOptions = {}) =>
  useInfiniteQuery({ ...postQueries.infinite(filters), gcTime: 0, ...queryConfig });
```

`initialPageParam` is what types the whole chain: annotate it, and `pageParam` inside `queryFn` and the
return type of `getNextPageParam` both follow. Leave it inferred from `null` and everything downstream is
`null`. `InfiniteQueryConfig` is `QueryConfig` minus the page-param pair, so a caller can pass `gcTime` or
`enabled` but cannot redefine how paging works.

The end-of-list test is "the last page came back short", not "the cursor is missing". An API asked for 40
that returns 39 is done. When the endpoint answers with an envelope rather than an array, the test is its own
field — `getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined` — and the reading side flattens
with `data.pages.flatMap((page) => page.items)`.

The cursor's type has to match what the server sorts by. Sending a number when the sort key is a timestamp
produces pagination that appears to work and quietly skips or repeats rows.

## Offset pagination

Same shape, simpler:

```ts
initialPageParam: 0,
queryFn: ({ pageParam, signal }) => fetchPostsPage({ offset: pageParam, limit: 40 }, signal),
getNextPageParam: (lastPage, _pages, lastOffset) =>
  lastPage.length < 40 ? undefined : lastOffset + 40,
```

Cursors are better when the list can change underneath the user: an insert at the top shifts every offset,
so page two repeats a row page one already showed. For a read-mostly list, offsets are fine.

## Wiring it to a list

```tsx
const { data, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfinitePosts();
const posts = data?.pages.flat() ?? [];

<LegendList
  data={posts}
  renderItem={renderItem}
  keyExtractor={keyOf}
  recycleItems
  onEndReached={() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }}
  onEndReachedThreshold={0.5}
/>;
```

Guard on `hasNextPage && !isFetchingNextPage`. `onEndReached` fires repeatedly while the user sits near the
bottom, and without the guard that is one request per frame.

`data.pages.flat()` creates a new array each render, which is fine — the _objects_ inside it are the same
references, and that is what the virtualizer compares. Mapping over them to reshape is what breaks it.

## Patching pages from a mutation

The cached value is `{ pages, pageParams }`, so a patch maps twice, and `setQueriesData` applies it to every
filter variant that is cached rather than to the one key you guessed at:

```ts
queryClient.setQueriesData<InfiniteData<Post[]>>(
  { queryKey: postQueries.infinites() },
  previous =>
    previous && {
      ...previous,
      pages: previous.pages.map(page => page.map(post => (post.id === updated.id ? updated : post))),
    }
);
```

Prepending a new item is the same call, replacing the map with
`pages: [[created, ...(previous.pages[0] ?? [])], ...previous.pages.slice(1)]`.

Invalidating an infinite query refetches **every page it has loaded**, in sequence. On a list the user has
scrolled a long way into, that is expensive and visible. Patch when you can; invalidate when the ordering
itself changed.

## Keeping memory bounded

`gcTime: 0` handles the session. Within one screen, `maxPages` caps how many pages are retained, dropping
from the far end as new ones load; it needs `getPreviousPageParam` as well, so the dropped pages can be
fetched again when the user scrolls back. Worth it for a feed someone can scroll for minutes, or a chat that
loads in both directions. Unnecessary for a list with a realistic end.

While the screen is open, whatever pages are loaded are also being written to MMKV. A feed that is expensive
to store and worthless when stale belongs out of that snapshot: `meta: { persist: false }` in the factory
entry.

## Going deeper

- Infinite queries — <https://tanstack.com/query/latest/docs/framework/react/guides/infinite-queries>
- `infiniteQueryOptions` — <https://tanstack.com/query/latest/docs/framework/react/reference/infiniteQueryOptions>
