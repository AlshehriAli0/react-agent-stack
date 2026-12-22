# A recycled row keeps its state and gets a new item

`recycleItems` is where most of a list's speed comes from: instead of unmounting a row and mounting another,
Legend List keeps the mounted row and hands it a different item. The row's React state, refs, timers,
subscriptions and animations all survive that swap.

That is the whole bug class. A row that stores anything about _its_ item in a plain `useState` will show the
previous item's value after the swap, and it will look like a data bug.

## Contents

- [What breaks](#what-breaks)
- [useRecyclingState](#userecyclingstate)
- [useRecyclingEffect](#userecyclingeffect)
- [Things that are safe](#things-that-are-safe)
- [When to key a subtree instead](#when-to-key-a-subtree-instead)
- [Turning it off](#turning-it-off)
- [Item types](#item-types)
- [Auditing a row](#auditing-a-row)
- [Going deeper](#going-deeper)

## What breaks

Go through the row and everything it renders, looking for anything that belongs to the item rather than to
the position on screen:

- `useState` holding an expanded flag, a draft, a selected option
- An uncontrolled `TextInput` — native owns the text, and native does not know the item changed
- A shared value mid-animation
- A `setTimeout` or `setInterval` started for this item
- A subscription, listener, or WebSocket opened per item
- A video or audio handle
- A ref holding a measurement of this item's content

Each of those either shows the wrong value, leaks, or attaches to the wrong item.

## useRecyclingState

Same shape as `useState`, but it resets when the row receives a different item key:

```tsx
const [expanded, setExpanded] = useRecyclingState(false);
```

Use it for anything the row owns about the item and that should start fresh for the next one. It is the
default answer, and it is a one-word change from `useState`.

If the state should _follow_ the item rather than reset — a set of expanded rows the user has built up while
scrolling — it does not belong in the row at all. Put it in a store keyed by item id and read one key:

```tsx
const expanded = useValue(() => expandedIds$[id]?.get() ?? false);
```

That also survives the row scrolling off screen, which row state never does, recycling or not.

Make that store a `Record<string, boolean>`, not a `Set`. An observable `Set`'s `has` runs straight through
to the underlying set and never tracks, so the selector would never re-run — see
[`../client-state/index.md`](../client-state/index.md) on tracking.

## useRecyclingEffect

Runs when the row's item, its index or the callback's identity changes, so a refetch, a prepend or a
callback that captures changing state fires it for the same post. It is for clearing something imperative
that the next item must not inherit, and that is safe to lose then — a nested scroll position, a native
view's text, an animation mid-flight:

```tsx
useRecyclingEffect(() => {
  void carouselRef.current?.scrollToOffset({ offset: 0, animated: false });
});
```

The callback receives `item`, `prevItem`, `index` and `prevIndex`, with the items typed `unknown`.

Anything started per item — a subscription, a listener, a timer, a media handle — has to start for the first
item too, so it is a plain effect keyed on the id:

```tsx
useEffect(() => {
  const sub = subscribeToPost(id);
  return () => sub.remove();
}, [id]);
```

An empty dependency array here runs once for the _view_, so the subscription for item 1 is still open when
the row is showing item 40.

## Things that are safe

Derived values, props, styles, and anything read from a store by item id are all fine. They recompute from
the new item on the render that follows the swap.

`useValue(() => selectedId$.get() === id)` is safe because `id` comes from the new item.

## When to key a subtree instead

Sometimes a child genuinely has to remount — a third-party component with internal state you cannot reach, a
chart that only reads its data on mount. Give that child a `key={item.id}` so it remounts while the row
around it is still recycled:

```tsx
<Chart key={id} data={data} />
```

Key the smallest subtree that needs it. Keying the row itself defeats recycling for that row, which is the
same as turning it off.

## Turning it off

`recycleItems={false}` makes every one of these problems disappear by remounting, and costs the performance
recycling was there for.

It is the right call when the row contains something genuinely un-recyclable and the list is short enough
that mounting is cheap. It is the wrong call as a way of avoiding the audit.

If it is off, leave a note saying which part of the row required it, so the next person does not have to
rediscover it — and so it can be turned back on when that part changes.

## Item types

Recycling pools are per item type. Without `getItemType`, a list of mixed layouts recycles a header into a
photo row, which means the mounted tree is wrong for the item and React has to rebuild most of it — the
opposite of what recycling is for.

```tsx
getItemType={item => item.type}
```

With types, each pool holds rows of one shape, and the list averages measured sizes per type instead of
producing one average that is wrong for all of them.

## Auditing a row

Read the `renderItem` callback, then every component in the tree it returns. Recycling bugs hide two or
three levels down, in a child nobody thinks of as part of the row.

In each of those components, look at every `useCallback`, `useMemo` and effect dependency array for `item`
or anything derived from it. A refresh that replaces item identities re-runs all of them at once across
every mounted row, and the ones that reach a gesture, an animation, a video, or a native view are where a
scroll turns into a stall.

Then scroll far enough to reuse rows — several screens, then back — and check that state, inputs,
animations and media are attached to the item actually on screen.

## Going deeper

- Guides, including recycling and the recycling hooks — <https://legendapp.com/open-source/list/v3/guides/>
- Props and hooks reference — <https://legendapp.com/open-source/list/v3/api/>
- Everything in one file, for searching — <https://legendapp.com/open-source/list/v3/llms.txt>
