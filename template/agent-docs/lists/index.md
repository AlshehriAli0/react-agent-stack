# A list is a key, a recycled row, and nothing the row does not need

Every list is `LegendList` with a stable `keyExtractor` and `recycleItems`. The three bugs people actually
hit — blank rows, a row showing the previous row's data, a feed that stutters — all come from one of those
three being wrong, not from a prop that needs tuning.

Rendering a fixed handful of things that never scroll? None of this applies.

**Open one of these too when it applies:**

| Also read                                                      | When                                                                                                                                |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| [`lists/recycling.md`](recycling.md)                           | a row showing the previous row's data, state that will not reset, an input with the wrong text, or anything the row starts per item |
| [`lists/measurement-and-scroll.md`](measurement-and-scroll.md) | blank rows while scrolling, a jumping scrollbar, a chat that will not stay put, sizing, or scrolling to a row in code               |

## Contents

- [The shape](#the-shape)
- [Keys](#keys)
- [Recycling](#recycling)
- [Mixed row types](#mixed-row-types)
- [Keep the row cheap](#keep-the-row-cheap)
- [Prop stability](#prop-stability)
- [Data identity](#data-identity)
- [Measurement](#measurement)
- [Chat and scroll position](#chat-and-scroll-position)
- [Going deeper](#going-deeper)

## The shape

```tsx
import { LegendList } from "@legendapp/list/react-native";

const renderItem = ({ item }: { item: Post }) => <PostRow id={item.id} title={item.title} />;
const keyOf = (item: Post) => item.id;

export function Feed({ posts }: { posts: Post[] }) {
  return (
    <LegendList
      data={posts}
      renderItem={renderItem}
      keyExtractor={keyOf}
      recycleItems
      estimatedItemSize={80}
      style={styles.list}
    />
  );
}
```

`flex: 1` belongs on `style`. `contentContainerStyle` is for padding inside the scrolled content, and putting
the flex there gives you a list that measures as zero-height and renders nothing.

Use `data` + `renderItem`, or children mode. Mixing them is unsupported and the failure is silent.

## Keys

`keyExtractor` returns something that identifies the item itself — an id, a slug, a composite of fields that
cannot collide. Legend List hangs cached measurements and recycled row state off that key, so an index key
means a prepend re-points every cached size at the wrong item: rows show the wrong data and the scroll
position jumps.

## Recycling

`recycleItems` keeps a mounted row and hands it a different item instead of unmounting and remounting. It is
where most of the speed comes from on native, and it is the reason a row cannot keep item state in a plain
`useState`: the state survives the item change.

Anything in the row that belongs to _this_ item — an expanded flag, an uncontrolled input, a shared value, a
timer, a subscription, a video handle — needs `useRecyclingState` so it resets with the key, or an effect
keyed on the item id so it tears down when the item changes.

Turning `recycleItems` off makes those bugs go away by remounting every row, and it is the expensive answer.

The full audit, and what to do with each kind of row state:
[`lists/recycling.md`](recycling.md).

## Mixed row types

When rows have different layouts — a header, a message, a photo — give each item a `type` field and pass
`getItemType`. Types get separate recycling pools, so a header is never handed to a photo row, and the list
keeps a running average size **per type**, so an unmeasured photo is estimated from other photos rather than
from one average across all three shapes.

```tsx
type FeedItem = { id: string; type: "header"; title: string } | { id: string; type: "message"; text: string };
```

A `switch` on `item.type` inside `renderItem` narrows, so each branch gets a real component with real props.
Return the same string for the same shape every time; a type that varies per item gives every item its own
pool and recycling stops happening at all.

## Keep the row cheap

A scroll mounts and updates rows continuously, so a row is a function from props to JSX. No query, no
context read, no computation you could have done once in the parent.

Give it named primitive props — `id`, `name`, `isActive` — rather than the whole item. Primitives compare by
value, so a data refresh that rebuilds every object still skips the rows whose fields did not change.

Handlers stay inside the row, built from the id it already has. Passing `onPress={() => press(item.id)}`
from `renderItem` hands every row a new function every render, which is the one prop that defeats every
other optimisation here.

Images are the other half of a jerky feed. Render them with `TurboImage`, and give `resize` the width the row
actually draws at: a 4000px original decoded into a 100pt slot costs that memory on every visible row. Ask the
CDN for a thumbnail too, so the bytes match the pixels.

When the row needs a value that changes independently of the data — a selection, a favourite, a search term
being typed — the row subscribes to that value itself, narrowly:

```tsx
const isSelected = useValue(() => selectedId$.get() === id);
```

Read narrowly and the keystroke re-renders one row. Read the whole store and it re-renders every mounted row;
lift it to the parent and it re-renders the list.

## Prop stability

Every non-primitive prop — `renderItem`, `keyExtractor`, `getItemType`, `getFixedItemSize`, `itemsAreEqual`,
`ListHeaderComponent`, `ItemSeparatorComponent`, `viewabilityConfig` — keeps one identity for as long as its
meaning is unchanged: defined at module scope like the `renderItem` in [The shape](#the-shape), or memoised
where it has to close over something. A parent that re-renders with fresh callbacks makes the list redo work
it had already finished.

The trap is closing a list-level prop over volatile state — the current selection, the search text, which
row is expanded — to get that value into rows. That turns one keystroke into a whole-list update; let the
row read it instead. And never drop a real dependency to keep a prop stable: stale rows are worse than the
render you saved.

A new `renderItem` is not an update signal either. Mounted rows update from their item, their key,
`extraData`, or their own subscriptions, and nothing else.

## Data identity

Do not `map` or `filter` the data on the way into the list. New object references on every keystroke tell the
virtualizer that every item changed, and it re-renders all of them. Transform inside the row instead.

A new _array_ is fine as long as the objects inside it are the same ones — `toSorted` is safe, `.map(x => ({...x}))` is not.

`data` has to be a real array — ids you look up inside `renderItem` are fine, a lazy source or a paging
object is not, and no prop makes one work.

Four props control invalidation, and each answers a different question:

| Prop            | Use it when                                                                             |
| --------------- | --------------------------------------------------------------------------------------- |
| `dataKey`       | the dataset is logically a different list now, and its layout state should be discarded |
| `dataVersion`   | the same array was mutated in place and the list needs to be told                       |
| `itemsAreEqual` | a same-key replacement is genuinely unchanged and the row can stay on the cheap path    |
| `extraData`     | an outside value should make every mounted row re-evaluate                              |

`itemsAreEqual` must cover every field that affects rendering or layout; miss one and the row keeps showing
the old value with no error anywhere.

Changing a React `key` on the list is not an update signal. It remounts the whole subtree and throws away
every measurement. `dataKey` is the cheap version of the same intent.

After changing any of these, exercise the operations they govern — insert, prepend, reorder, delete, and a
full dataset swap — and check that each row shows its own data. Identity bugs are silent on a list you only
scroll.

## Measurement

`estimatedItemSize` is a first-render hint; the default is 100 and it only needs tuning when rows are
materially different from that or when a far-off `scrollToIndex` lands in the wrong place. Once a row has
been measured, the real size is used, and unmeasured rows fall back to the running average for their type.

`getFixedItemSize(item, index, type)` is for rows whose size along the scroll axis is genuinely fixed —
return `undefined` for anything dynamic, and make sure the number includes the wrapper's own spacing.

`drawDistance` is the last thing to tune, not the first. Enlarging the buffer hides blanking by mounting more
rows, which is the cost you were trying to avoid. Fix row cost and measurement first.

Diagnosing blanking, sizing a mixed list, and the chat props:
[`lists/measurement-and-scroll.md`](measurement-and-scroll.md).

## Chat and scroll position

Use the props rather than an inverted list or manual offset maths: `initialScrollAtEnd`,
`maintainScrollAtEnd`, `maintainVisibleContentPosition`, `alignItemsAtEnd`. `initialScrollAtEnd` overrides
any initial index or offset you also pass.

For "what is on screen", `onFirstVisibleItemChanged` when only the leading item matters, and
`getState().start/end/startBuffered/endBuffered` for a range. Both beat deriving it from scroll offset and a
guessed row height.

Imperative scroll methods are asynchronous. A target that looks wrong is usually a layout that was not ready
yet.

## Going deeper

Legend List moves quickly and the installed types are the truth. When they are not enough:

- Props reference — <https://legendapp.com/open-source/list/v3/api/>
- Overview — <https://legendapp.com/open-source/list/v3/overview/>
- Guides — <https://legendapp.com/open-source/list/v3/guides/>
- Everything in one file, for searching — <https://legendapp.com/open-source/list/v3/llms.txt>
- Changelog, when a behaviour changed under you — <https://github.com/LegendApp/legend-list/blob/main/CHANGELOG.md>
- Open issues, before concluding it is your bug — <https://github.com/LegendApp/legend-list/issues>
