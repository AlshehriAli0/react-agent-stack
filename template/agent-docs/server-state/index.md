# Anything from the network lives in `src/api/<feature>/`, keyed once

Every endpoint is a typed function in `<feature>.requests.ts`, its cache key is defined once in
`<feature>.keys.ts` inside `queryOptions()`, and hooks spread that factory. A `queryKey` array written
anywhere else is the bug this whole layout exists to prevent, and the linter will stop you writing one.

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
- [Optimistic updates](#optimistic-updates)
- [Freshness, and what reaches the disk](#freshness-and-what-reaches-the-disk)
- [Infinite queries](#infinite-queries)
- [Reading several queries, and less of one](#reading-several-queries-and-less-of-one)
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

One domain per folder, a screen aggregating several of them gets a folder of its own, and a file holding two
unrelated feature names has stopped being greppable — the only reason to group them.

## Requests

A request is one line: `export const fetchPosts = (signal: AbortSignal) => api.get<Post[]>("/posts", { signal })`.
That client (`src/api/lib/client.ts`) attaches the auth token, applies the 20-second timeout, retries a GET,
PUT or DELETE answered 429 or 5xx with backoff, and throws `ApiError` carrying the status and parsed body — which is why the linter rejects a bare
`fetch` in a `queryFn`. `publicApi` is the same client with `auth: false`, for endpoints that must not send
a token.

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

`all()` is the root every key spreads, and the named scopes below it — `lists()`, `details()` — are what a
mutation invalidates: naming the scope lets a mutation say "the lists changed" without rebuilding the array.
`as const` belongs on `all()` alone; the spread widens everything below it anyway.

A factory entry holds four things: `queryKey`, `queryFn`, `enabled`, `meta`. `staleTime`, `gcTime`,
`select`, `placeholderData` are per-use decisions and belong in the hook. The entry itself is accepted
anywhere options are — `queryClient.query`, `setQueryData(entry.queryKey, …)`.

Every value the result depends on goes in the key: a user id, a filter, a locale, a sort order. Leave one
out and the cache serves one user's data to another. Key parts must survive `JSON.stringify` — no `Date`
(use an ISO string), `Map`, `Set`, function, or class instance — and `undefined` entries are dropped before
hashing, so `[...postQueries.details(), undefined]` is the same entry as `postQueries.details()`. Use `null`
when "no value" needs one of its own.

## Query hooks

```ts
export const usePosts = ({ queryConfig = {} }: UsePostsOptions = {}) =>
  useQuery({ ...postQueries.list(), staleTime: 60_000, ...queryConfig });
```

Domain arguments — the id you are fetching by — are named parameters. Knobs on the query itself go in
`queryConfig`, typed from `src/lib/react-query.ts`: `QueryConfig<typeof postQueries.list>` is that entry's
options minus `queryKey` and `queryFn`, so a caller gets every real option and cannot redefine the query.
`InfiniteQueryConfig` drops the page-param pair too, and `MutationConfig<typeof createPost>` types a
mutation hook's data, error and variables from the request function.

A query depending on a value that is not ready yet needs an `enabled` guard, written so the caller can turn
the query off but not on: `enabled: token !== null && queryConfig.enabled !== false`. Without it the query
fires on mount, fails, retries, and shows error UI before anything was ever requested.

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

Two things happen after a successful write: the cache reconciles, which the hook owns, and the UI reacts,
which the caller owns. Pulling `onSuccess` out of `mutationConfig` and calling it after yours keeps both;
spreading `mutationConfig` whole means the caller's callback silently replaces the invalidation. `...rest`
goes before `mutationFn` so a caller cannot replace the function itself.

Invalidate the narrowest scope that still covers what changed: `postQueries.lists()` when a list moved,
`postQueries.all()` for a feature-wide change, `exact: true` when your key is also the prefix of keys that
should be left alone. A write affecting another feature imports that feature's factory and invalidates
through it. Invalidation refetches only the queries a mounted component is using and marks the rest stale,
so nothing visibly happening is not evidence that it missed.

When the response _is_ the new state of a query, `setQueryData` skips the round trip and `setQueriesData`
does that across every cached variant of a prefix; invalidate instead when the server computed something you
cannot reproduce.

## Optimistic updates

Worth it when the outcome is predictable — a toggle, a rename, a reorder — and not when the server decides
something you need, like a generated id. Cancel, snapshot, write, roll back, reconcile — drop any one of
those and the UI looks right until a refresh. Doing one:
[`server-state/optimistic-updates.md`](optimistic-updates.md).

## Freshness, and what reaches the disk

`src/lib/query-client.ts` sets the defaults: `staleTime: 30_000`, `gcTime` a day, and two retries for a
request that got no HTTP answer. Override in
the hook only when this query's volatility genuinely differs — reference data that changes weekly, or a
counter that must be current on every mount.

`staleTime` is "may refetch on next use". `gcTime` is "evict this long after the last component using it
unmounted". A `gcTime` below the `staleTime` throws data away while it is still considered fresh.

`src/app/_layout.tsx` writes every **successful** query into MMKV and restores it next launch, so a cold
start shows the last known data instead of a spinner. Persistence is opt-out, and the opt-out is
`meta: { persist: false }` in the factory entry: whatever a query holds sits unencrypted on the device
otherwise, so a token, a precise location, or a megabyte of search results needs that meta. `gcTime: 0`
drops an entry once its screen closes, and it is still written to disk while the screen is open. The stored snapshot is dropped once it is a day old or when
`buster` in `_layout.tsx` changes. Sign-out is `queryClient.clear()`, which empties memory and disk
together; without it the next person to use the device gets the previous account's data at launch.

## Infinite queries

`infiniteQueryOptions()` typechecks `initialPageParam` against `getNextPageParam`'s return against the
`pageParam` your `queryFn` receives. What it cannot catch is memory: without `gcTime: 0` in the hook, every
filter tried keeps its accumulated pages for the session. Building one:
[`server-state/infinite-queries.md`](infinite-queries.md).

## Reading several queries, and less of one

Two known queries are two `useQuery` calls; they run in parallel already. `useQueries` is for when the
_number_ of queries is dynamic — `useQueries({ queries: ids.map((id) => ({ ...postQueries.detail(id) })) })`
— because hooks cannot go in a loop. Its `combine` folds the result array into the shape the screen wants
and re-runs whenever any member changes, so it reshapes and nothing more.

When one query genuinely depends on another's result, guard the second with `enabled` and expect two round
trips in sequence; it is worth asking whether one endpoint could return both.

`select` narrows what a single component re-renders on. A component spreading `postQueries.list()` with
`select: (posts) => posts.length` re-renders when the count changes, not on every refetch that returns the
same list. It runs after structural sharing, on every render where the data or the function changed, so keep
it cheap and keep the function stable — defined outside the component, or left to the compiler.

## Loading, errors, and requests that should stop

`isPending` means there is no data yet. `isFetching` means a request is in flight, including a background
refetch while data is already on screen — replacing that screen with a spinner trades a working view for
nothing.

For a filtered or paginated view, `placeholderData: keepPreviousData` keeps the old results visible while
the new ones load, and `isPlaceholderData` is what dims them. Placeholder data never enters the cache;
`initialData` does, so it is persisted and served to every other reader of that key — use it only for data
you would have accepted from the server.

`error` is an `ApiError` with `status` and the parsed `body`, and `format-error.ts` turns anything thrown
into a readable string. Show the message for something the user can act on — a 401, a validation failure —
and a generic retry for everything else. For a failure that belongs to the whole screen, `throwOnError`
sends it to that route's exported expo-router `ErrorBoundary`; pair that with `useQueryErrorResetBoundary`
so the retry refetches instead of re-rendering the same failure.

Each failure is retried by one layer. The client retries the HTTP statuses, and `queryClient` retries only
what never became an `ApiError` — no network, a timeout — so an HTTP error reaches the UI after at most
three requests. A POST or PATCH is sent once, because repeating it can create the thing twice; pass
`retries` on that request only when the endpoint deduplicates, for example by an idempotency key.

`queryFn` receives an `AbortSignal`. Forward it through the request function to `api` and a superseded
search or an abandoned screen stops its request instead of paying for a response nobody reads. The client
combines that signal with its timeout, and either one ends the request, backoff included.

## Prefetching

`void queryClient.query(postQueries.detail(id)).catch(noop)` fetches before the screen that needs it mounts. A
row that has been rendered is a detail screen about to be opened, so prefetching on render for a visible
list is usually the right trade; prefetching everything is not.

It uses the client's default `staleTime` rather than the hook's, so pass one when the hook has a longer
freshness window. `noop`, from `@tanstack/react-query`, swallows the failure; `await` the call without it for
the data and the error. `staleTime: "static"` returns whatever is cached and fetches only when nothing is,
for something that must not render before it has some. `query` replaces the deprecated `prefetchQuery`,
`fetchQuery` and `ensureQueryData`.

## Offline and connectivity

The persisted cache means a cold start with no network shows the last known data rather than an empty screen.

Nothing else about offline is wired. TanStack Query's `onlineManager` listens for a browser event React
Native never fires, so the library believes it is online permanently: a query with no connection fails and
retries instead of pausing, and a mutation errors instead of waiting. For the paused behaviour, give
`onlineManager.setEventListener` a connectivity listener; for a refetch when the app returns from the
background, do the same with `focusManager` and `AppState`. A write that must survive the app being killed
belongs in a persisted queue either way.

## Going deeper

- Guides and API — <https://tanstack.com/query/latest/docs/framework/react/overview>
- Caching, `staleTime` vs `gcTime` — <https://tanstack.com/query/latest/docs/framework/react/guides/caching>
- React Native, `onlineManager` and `focusManager` — <https://tanstack.com/query/latest/docs/framework/react/react-native>
- Persistence — <https://tanstack.com/query/latest/docs/framework/react/plugins/persistQueryClient>
- TkDodo's series, which is where most of these conventions come from — <https://tkdodo.eu/blog/practical-react-query>
