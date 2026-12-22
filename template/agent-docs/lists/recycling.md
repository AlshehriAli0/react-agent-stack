# A recycled row keeps its state and gets a new item

`recycleItems` is where most of a list's speed comes from: Legend List keeps the mounted row and hands it a
different item, and the row's React state, refs, timers, subscriptions and animations all survive that swap.
A row that keeps anything about _its_ item in a plain `useState` shows the previous item's value afterwards,
and it looks like a data bug.

## Contents

- [What breaks](#what-breaks)
- [useRecyclingState](#userecyclingstate)
- [useRecyclingEffect](#userecyclingeffect)
- [When to key a subtree instead](#when-to-key-a-subtree-instead)
- [Turning it off](#turning-it-off)
- [Auditing a row](#auditing-a-row)
- [Going deeper](#going-deeper)

## What breaks

Anything that belongs to the item rather than to the position on screen:

- `useState` holding an expanded flag, a draft, a selected option
- An uncontrolled `TextInput` — native owns the text, and native does not know the item changed
- A shared value mid-animation
- A `setTimeout` or `setInterval` started for this item
- A subscription, listener, or WebSocket opened per item
- A video or audio handle
- A ref holding a measurement of this item's content

Derived values, props, styles and anything read from a store by item id are safe: they recompute from the new
item on the render after the swap, `useValue(() => selectedId$.get() === id)` included.

## useRecyclingState

Same shape as `useState`, but it resets when the row receives a different item key. It is the default answer
for anything the row owns about the item:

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

With an empty dependency array it runs once for the _view_, so the subscription for item 1 is still open
when the row is showing item 40.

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

`recycleItems={false}` makes every one of these problems disappear by remounting, at the cost of the speed
recycling was there for. It is right when the row contains something genuinely un-recyclable and the list is
short enough that mounting is cheap; run the audit below before concluding that. Record which part of the row
required it, so it can be turned back on when that part changes.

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
