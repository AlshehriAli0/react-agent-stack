# Cancel, snapshot, write, roll back, reconcile

An optimistic update writes the expected result into the cache before the server confirms it. Four steps,
and skipping any one produces UI that looks correct until the next refresh — the worst class of bug, because
nobody reports it and everybody stops trusting the app. Reach for it when the outcome is predictable: a
toggle, a rename, a reorder, a like. Skip it when the server decides something you need back — a generated
id, a computed total, a validated transformation — where invalidating is simpler and still feels instant.

## Contents

- [The whole thing](#the-whole-thing)
- [Why each step is there](#why-each-step-is-there)
- [Patching a list instead of a detail](#patching-a-list-instead-of-a-detail)
- [When the change shows in one place](#when-the-change-shows-in-one-place)
- [Overlapping mutations](#overlapping-mutations)
- [Showing that something is pending](#showing-that-something-is-pending)
- [Offline](#offline)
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

**`cancelQueries`** stops any refetch already in flight for that key. Without it, a response that left the
server before your write can land after it, silently reverting the change. This is the step people skip, and
it fails intermittently, which makes it expensive to find.

**The snapshot** returned from `onMutate` becomes the third argument of `onError` and `onSettled`, named `onMutateResult` in TanStack Query 5's types. It is
the only record of what to restore, so it has to cover every key you are about to write — patch a list as
well as a detail and you snapshot both. `getQueryData` returns `undefined` when nothing is cached, which is
fine: there is then nothing to roll back to.

**`onError`** puts the snapshot back. Roll back to the snapshot, not to a value you recompute — recomputing
assumes you know what was there, and after two overlapping mutations you do not.

**`onSuccess`** writes the server's version over your guess. The server almost always knows something you did
not: an `updatedAt`, a normalised string, a counter that also moved. Skipping this leaves your approximation
in the cache until something else evicts it — and, because successful queries are persisted, on the device
until then too.

**`onSettled`** refreshes the lists whether the write succeeded or failed, because a list that contains this
item is now wrong either way.

## Patching a list instead of a detail

When the mutation changes an item that appears inside a cached list, patch the list in place rather than
invalidating it — invalidation blanks or flickers a list the user is looking at:

```ts
queryClient.setQueriesData<Post[]>({ queryKey: postQueries.lists() }, previous =>
  previous?.map(post => (post.id === id ? { ...post, liked } : post))
);
```

`setQueriesData` takes a filter and patches every cached variant behind that prefix, which is what a list
cached once per filter needs. `setQueryData` writes the one exact key it is given, so handed a prefix it
either does nothing or creates an entry no query will ever read.

For an infinite query the cached shape is `{ pages, pageParams }`, so the map is one level deeper:

```ts
queryClient.setQueryData<InfiniteData<Post[]>>(
  postQueries.infinite().queryKey,
  previous =>
    previous && {
      ...previous,
      pages: previous.pages.map(page => page.map(post => (post.id === id ? { ...post, liked } : post))),
    }
);
```

## When the change shows in one place

Writing to the cache is for a change several screens can see. When only the component that fired the
mutation renders it, the mutation's own `variables` are enough and there is nothing to roll back:

```tsx
const { isPending, variables } = useToggleLike();
const liked = isPending ? variables.liked : post.liked;
```

`variables` is typed as present while `isPending` is true, and the narrowing survives destructuring.

## Overlapping mutations

A user tapping a toggle four times fires four mutations at once. Each snapshots what the previous one wrote,
so rolling one back restores an intermediate state rather than the original.

`scope: { id }` on the mutation makes every mutation sharing that id run one after another instead, which is
the fix when the order matters — a rename, a counter, anything where the last write must win. Where it does
not matter, the final `onSettled` invalidation corrects everything anyway, and that is usually the honest
answer.

## Showing that something is pending

`isPending` on the hook covers the component that fired the mutation. For a different component that needs
to know — a header badge, a disabled tab — `useMutationState` reads mutations matching a filter from
anywhere in the tree. Filtering by `mutationKey` needs the mutation to have set one; `status: "pending"`
alone matches every mutation in flight.

## Offline

TanStack Query is not wired to this device's connectivity, so a mutation with no network is not paused. It
fails immediately — mutations do not retry by default — and lands in `onError`, which rolls the optimistic
write back. For a like or a rename that is the right outcome: the tap simply did not take.

A write that must survive going through a tunnel or being killed mid-flight belongs in a persisted queue,
which is a feature you build, not a flag you set.

## Going deeper

- Optimistic updates — <https://tanstack.com/query/latest/docs/framework/react/guides/optimistic-updates>
- `useMutationState` — <https://tanstack.com/query/latest/docs/framework/react/reference/useMutationState>
- Query cancellation — <https://tanstack.com/query/latest/docs/framework/react/guides/query-cancellation>
