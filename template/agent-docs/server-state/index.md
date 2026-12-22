# Anything from the network lives in `src/api/<feature>/`, keyed once

Every endpoint is a typed function in `<feature>.requests.ts`, its cache key is defined once in
`<feature>.keys.ts` inside `queryOptions()`, and hooks spread that factory.

Reading or writing something the server does not own? That is [`client-state/index.md`](../client-state/index.md).

**Open one of these too when it applies:**

| Also read                                                     | When                                                                                    |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| [`server-state/optimistic-updates.md`](optimistic-updates.md) | the UI should change before the server confirms — a toggle, a rename, a reorder, a like |
| [`server-state/infinite-queries.md`](infinite-queries.md)     | a feed, load-more, pagination, a cursor, or a list that grows as it scrolls             |

## Contents

- [The folder](#the-folder)
- [Requests](#requests)
- [Keys](#keys)
- [Query hooks](#query-hooks)
- [Mutations](#mutations)
- [Freshness, and what reaches the disk](#freshness-and-what-reaches-the-disk)
- [Reading less of a query](#reading-less-of-a-query)
- [Loading, errors, and requests that should stop](#loading-errors-and-requests-that-should-stop)
- [Prefetching](#prefetching)
- [Offline and connectivity](#offline-and-connectivity)
- [Going deeper](#going-deeper)

## The folder

```
src/api/<feature>/
  <feature>.types.ts      what the endpoint returns and accepts
  <feature>.requests.ts   typed async functions, the only place a network call lives
  <feature>.keys.ts       the key factory, built from queryOptions()
  <feature>.queries.ts    useQuery / useInfiniteQuery hooks
  <feature>.mutations.ts  useMutation hooks and the invalidation they own
  index.ts                barrel
```

One domain per folder, so each stays greppable; a screen aggregating several gets a folder of its own.

## Requests

A request is one line: `export const fetchPosts = (signal: AbortSignal) => api.get<Post[]>("/posts", { signal })`.
That client (`src/api/lib/client.ts`) attaches the auth token, applies a 20-second timeout,
[retries](#loading-errors-and-requests-that-should-stop) and throws `ApiError`. `publicApi` is the same client
with `auth: false`, for endpoints that must not send a token.

The type parameter on `api.get<Post[]>` is a claim, not a check; pass `parse` when the response needs
validating, so a bad shape fails at the boundary rather than three screens later as `undefined is not an
object`.

A call to that function is the whole of the `queryFn`. A store write or a log put there runs again on every
background refetch and prefetch.

## Keys

```ts
export const postQueries = {
  all: () => ["posts"] as const,
  lists: () => [...postQueries.all(), "list"] as const,
  details: () => [...postQueries.all(), "detail"] as const,

  list: () => queryOptions({ queryKey: postQueries.lists(), queryFn: ({ signal }) => fetchPosts(signal) }),

  detail: (id: string) =>
    queryOptions({
      queryKey: [...postQueries.details(), id],
      queryFn: ({ signal }) => fetchPost(id, signal),
      enabled: id.length > 0,
    }),
};
```

`all()` is the root every key spreads; mutations invalidate the named scopes below it, `lists()` and
`details()`.

A factory entry holds `queryKey`, `queryFn`, `enabled` and `meta`. `staleTime`, `gcTime`, `select` and
`placeholderData` are per-use decisions and belong in the hook.

Every value the result depends on goes in the key: a user id, a filter, a locale, a sort order. Key parts
must survive a JSON round trip: a `Date` goes in as an ISO string, and `Map`, `Set`, functions and class
instances stay out. Hashing drops an `undefined` object property and turns an `undefined` array item into
`null`, so `[...postQueries.details(), undefined]` and `[...postQueries.details(), null]` are one entry.

## Query hooks

```ts
export const usePosts = ({ queryConfig = {} }: UsePostsOptions = {}) =>
  useQuery({ ...postQueries.list(), staleTime: 60_000, ...queryConfig });
```

Domain arguments, such as the id you fetch by, are named parameters. Knobs on the query itself go in
`queryConfig`, typed by `src/lib/react-query.ts`: `QueryConfig<typeof postQueries.list>` takes the factory
entry, `MutationConfig<typeof createPost>` the request function.

A query depending on a value that is not ready yet needs an `enabled` guard that a caller can turn off but
not on: `enabled: token !== null && queryConfig.enabled !== false`.

## Mutations

```ts
export const useCreatePost = ({ mutationConfig }: UseCreatePostOptions = {}) => {
  const queryClient = useQueryClient();
  const { onSuccess, ...rest } = mutationConfig ?? {};

  return useMutation({
    onSuccess: (...args) => {
      void queryClient.invalidateQueries({ queryKey: postQueries.lists() });
      onSuccess?.(...args);
    },
    ...rest,
    mutationFn: createPost,
  });
};
```

The hook owns reconciling the cache and the caller owns the UI reaction, so `onSuccess` is pulled out of
`mutationConfig` and called after the invalidation.

Invalidate the narrowest scope that covers what changed: `postQueries.lists()` when a list moved,
`postQueries.all()` for a feature-wide change, `exact: true` when your key is also the prefix of keys that
should be left alone. A write affecting another feature invalidates through that feature's factory.

When the response _is_ the new state of a query, `setQueryData` skips the round trip (`setQueriesData` for
every cached variant of a prefix); invalidate when the server computed something you cannot reproduce.

## Freshness, and what reaches the disk

The defaults are in `src/lib/query-client.ts`. Override in the hook only when this query's volatility
genuinely differs: reference data that changes weekly, or a counter that must be current on every mount.

`src/app/_layout.tsx` persists every **successful** query to MMKV and restores it next launch, so a cold
start shows the last known data instead of a spinner. The opt-out is `meta: { persist: false }` in the
factory entry: set it for anything that must not sit unencrypted on the device, such as a token, a precise
location, or a megabyte of search results. `gcTime: 0` drops an entry once its screen closes, and it is still
written to disk while the screen is open. The stored snapshot is dropped once it is a day old or when
`buster` in `_layout.tsx` changes. Sign out with `queryClient.clear()`, which empties memory and disk
together; otherwise the next person to use the device gets the previous account's data at launch.

## Reading less of a query

`select` narrows what one component re-renders on: with `{ ...postQueries.list(), select: (posts) =>
posts.length }` it re-renders when the count changes, not on every refetch that returns the same list.
`select` runs after structural sharing, on every render where the data or the function changed, so keep it
cheap and keep the function stable: defined outside the component, or left to the compiler.

## Loading, errors, and requests that should stop

Gate a full-screen spinner on `isPending`: `isFetching` also covers a background refetch over data already on
screen.

For a filtered or paginated view, `placeholderData: keepPreviousData` keeps the old results visible while
the new ones load, and `isPlaceholderData` is what dims them. Placeholder data never enters the cache;
`initialData` does, so it is persisted and served to every other reader of that key — use it only for data
you would have accepted from the server.

An HTTP failure arrives as an `ApiError` with `status` and the parsed `body`, and `format-error.ts` turns
anything thrown into a readable string. Show the message for something the user can act on — a 401, a
validation failure — and a generic retry for everything else. For a failure that belongs to the whole screen,
`throwOnError` sends it to that route's exported expo-router `ErrorBoundary`; pair that with
`useQueryErrorResetBoundary` so the retry refetches instead of re-rendering the same failure.

Each failure is retried by one layer. The client retries a GET, PUT or DELETE answered 429 or 5xx, with
backoff, and `queryClient` retries only what never became an `ApiError` — no network, a timeout, a failed
`parse` — so an HTTP error reaches the UI after at most three requests. A POST or PATCH is sent once, because
repeating it can create the thing twice; pass `retries` on that request only when the endpoint deduplicates,
for example by an idempotency key.

Forward the `AbortSignal` a `queryFn` receives through the request function to `api`. The client combines it
with its timeout, and either one ends the request, backoff included.

## Prefetching

`void queryClient.query(postQueries.detail(id)).catch(noop)` fetches before the screen that needs it mounts;
`noop` comes from `@tanstack/react-query`. Prefetching on render is usually the right trade for the rows of a
visible list; prefetching everything is not. It uses the client's default `staleTime` rather than the hook's,
so pass one when the hook has a longer freshness window. `await` the call without the `catch` for the data
and the error. `staleTime: "static"` returns whatever is cached and fetches only when nothing is, for
something that must not render before it has some. `query` replaces the deprecated `prefetchQuery`,
`fetchQuery` and `ensureQueryData`.

## Offline and connectivity

The persisted cache covers a cold start with no network; nothing else about offline is wired. TanStack
Query's `onlineManager` listens for a browser event React Native never fires, so the library believes it is
online permanently: a query with no connection fails and retries instead of pausing, and a mutation errors
instead of waiting. For the paused behaviour, give `onlineManager.setEventListener` a connectivity listener;
for a refetch when the app returns from the background, do the same with `focusManager` and `AppState`. A
write that must survive the app being killed belongs in a persisted queue either way.

## Going deeper

- Guides and API — <https://tanstack.com/query/latest/docs/framework/react/overview>
- Caching, `staleTime` vs `gcTime` — <https://tanstack.com/query/latest/docs/framework/react/guides/caching>
- React Native, `onlineManager` and `focusManager` — <https://tanstack.com/query/latest/docs/framework/react/react-native>
- Persistence — <https://tanstack.com/query/latest/docs/framework/react/plugins/persistQueryClient>
- TkDodo's series, which is where most of these conventions come from — <https://tkdodo.eu/blog/practical-react-query>
