# Cancel, snapshot, write, roll back, reconcile

Reach for an optimistic update when the outcome is predictable: a toggle, a rename, a reorder, a like. When
the server decides something you need back — a generated id, a computed total, a validated transformation —
invalidate instead, which is simpler and still feels instant.

## Contents

- [The whole thing](#the-whole-thing)
- [Why each step is there](#why-each-step-is-there)
- [Patching a list instead of a detail](#patching-a-list-instead-of-a-detail)
- [When the change shows in one place](#when-the-change-shows-in-one-place)
- [Overlapping mutations](#overlapping-mutations)
- [Showing that something is pending](#showing-that-something-is-pending)
- [Going deeper](#going-deeper)

## The whole thing

```ts
export const useToggleLike = () => {
  const queryClient = useQueryClient();

  return useMutation({
    onMutate: async ({ id, liked }) => {
      await queryClient.cancelQueries({ queryKey: postQueries.detail(id).queryKey });

      const previous = queryClient.getQueryData<Post>(postQueries.detail(id).queryKey);

      if (previous) {
        queryClient.setQueryData<Post>(postQueries.detail(id).queryKey, { ...previous, liked });
      }

      return { previous };
    },

    onError: (_error, { id }, onMutateResult) => {
      if (onMutateResult?.previous) {
        queryClient.setQueryData(postQueries.detail(id).queryKey, onMutateResult.previous);
      }
    },

    onSuccess: (server, { id }) => {
      queryClient.setQueryData(postQueries.detail(id).queryKey, server);
    },

    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: postQueries.lists() });
    },

    mutationFn: toggleLike,
  });
};
```

## Why each step is there

- **Cancel and snapshot every key you are about to write**: patch a list as well as a detail and you do both
  for both. What `onMutate` returns reaches `onError` as its third argument and `onSettled` as its fourth.
- **Roll back to the snapshot**, not to a value you recompute: after two overlapping mutations you no longer
  know what was there.
- **`onSuccess` writes the server's version over your guess**, which may carry what you did not know: an
  `updatedAt`, a normalised string, a counter that also moved. Without it the approximation stays in the
  cache and, because successful queries are persisted, on the device.
- **`onSettled` refreshes the lists on success and failure alike**: a list containing this item is wrong
  either way.

## Patching a list instead of a detail

When the item also appears in a cached list, patch the list in place too; invalidating waits for the server:

```ts
queryClient.setQueriesData<Post[]>({ queryKey: postQueries.lists() }, previous =>
  previous?.map(post => (post.id === id ? { ...post, liked } : post))
);
```

`setQueriesData` takes a filter and patches every cached variant behind that prefix, which is what a list
cached once per filter needs. `setQueryData` writes the one exact key it is given, so handed a prefix it
either does nothing or creates an entry no query will ever read. An infinite query caches
`{ pages, pageParams }`, so its map is one level deeper:
[`infinite-queries.md`](infinite-queries.md#patching-pages-from-a-mutation).

## When the change shows in one place

Writing to the cache is for a change several screens can see. When only the component that fired the
mutation renders it, the mutation's own `variables` are enough and there is nothing to roll back:

```tsx
const { isPending, variables } = useToggleLike();
const liked = isPending ? variables.liked : post.liked;
```

`variables` is typed as present while `isPending` is true, and the narrowing survives destructuring.

## Overlapping mutations

Four quick taps on a toggle are four concurrent mutations. Each snapshots what the previous one wrote, so
rolling one back restores an intermediate state rather than the original. Where the last write must win — a
rename, a counter — `scope: { id }` makes every mutation sharing that id run one after another. Where order
does not matter, let the final `onSettled` invalidation correct the cache.

## Showing that something is pending

For a component other than the one that fired the mutation — a header badge, a disabled tab —
`useMutationState` reads mutations matching a filter from anywhere in the tree. Filtering by `mutationKey`
needs the mutation to have set one; `status: "pending"` alone matches every mutation in flight.

## Going deeper

- Optimistic updates — <https://tanstack.com/query/latest/docs/framework/react/guides/optimistic-updates>
- `useMutationState` — <https://tanstack.com/query/latest/docs/framework/react/reference/useMutationState>
- Query cancellation — <https://tanstack.com/query/latest/docs/framework/react/guides/query-cancellation>
