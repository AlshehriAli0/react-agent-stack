# Blank rows are a row-cost problem before they are a drawDistance problem

A list that flashes empty space while scrolling is rendering rows slower than the user scrolls past them.
Three things cause that, in this order: the row is expensive, the size estimates are wrong so the wrong rows
are being rendered, or the buffer is genuinely too small. Enlarging the buffer first hides the symptom by
mounting more of the thing that was already too slow.

## Contents

- [Diagnosing blanking](#diagnosing-blanking)
- [Size estimates](#size-estimates)
- [Fixed sizes](#fixed-sizes)
- [drawDistance](#drawdistance)
- [Layout](#layout)
- [Chat and anchoring](#chat-and-anchoring)
- [Reading what is visible](#reading-what-is-visible)
- [Scrolling programmatically](#scrolling-programmatically)
- [Caches](#caches)
- [Going deeper](#going-deeper)

## Diagnosing blanking

Separate the three causes before changing anything:

**Row cost.** Profile one row's render. A row doing a query, reading three contexts, or computing something
per render is the answer, and no list prop fixes it. See [`index.md`](index.md) on keeping the row
cheap.

**Measurement.** If estimates are far off, the list computes the wrong content offset and renders rows that
are not where the user is looking. The symptom is blanking that gets worse the further you scroll, and a
scrollbar that jumps.

**Buffer.** Only after the first two are sound.

## Size estimates

`estimatedItemSize` is a first-render hint, and a single number. The default is 100, and it only needs
setting when rows are materially different from that — a 300pt photo card, a 44pt settings row.

There is no per-type estimate prop in v3. `getItemType` is what makes a mixed list estimate well: the list
keeps a running average of measured sizes for each type and uses that type's average for rows it has not
measured yet, falling back to `estimatedItemSize` only until the first row of that type is measured. If a
mixed list estimates badly, the missing prop is `getItemType`, not a size callback.

Estimates only matter before a row has been measured. Once it has, the real size is used and cached. So a
bad estimate shows up on first render and on a jump to a far index, not during ordinary scrolling.

`estimatedListSize` does the same for the viewport, and matters when the list renders before layout has
settled. `estimatedHeaderSize` matters when a tall `ListHeaderComponent` pushes the first rows off screen:
without it, the first frame mounts a screenful of rows the header is covering.

## Fixed sizes

`getFixedItemSize` tells the list a row's size along the scroll axis without measuring it, which removes a
measurement pass:

```tsx
getFixedItemSize={(_item, _index, type) => (type === "divider" ? 1 : undefined)}
```

Return `undefined` for anything dynamic. A wrong fixed size is worse than no fixed size — the list trusts it
and never measures, so the rows overlap or leave gaps and nothing ever corrects it.

The number must include the row's own wrapper spacing, whatever separators contribute, and any padding on
the row itself.

## drawDistance

How far beyond the viewport to keep rows mounted. Larger means less blanking on a fast scroll and more
mounted work and memory all the time.

The default is 250. Tune it after row cost and measurement, and change it in one direction with a
measurement either side. If a larger buffer is the only thing that helps, the row is too expensive and the
buffer is paying for it every frame.

The other answer to an expensive row is `experimental_adaptiveRender`, which flips a list-level signal while
the user is flinging. The row reads it with `useAdaptiveRender` and returns a lighter tree — no image
decode, no shadow, no chart — then the full one when scrolling slows. It buys the same frames a larger
buffer does without keeping the cost mounted the whole time.

## Layout

`flex: 1` goes on `style`. `contentContainerStyle` is for padding inside the scrolled content.

Putting the flex on `contentContainerStyle` gives a list that measures as zero height and renders nothing —
a blank screen with no error, and one of the most common first-time failures.

Padding at the bottom for a floating button or tab bar goes on `contentContainerStyle`, so the last row can
scroll clear of it.

## Chat and anchoring

Four separate contracts, and conflating them is what produces a chat that jumps:

| Prop                             | What it does                                                     |
| -------------------------------- | ---------------------------------------------------------------- |
| `initialScrollAtEnd`             | starts at the bottom; overrides any initial index or offset      |
| `maintainScrollAtEnd`            | follows new messages when already at the bottom                  |
| `maintainVisibleContentPosition` | keeps the visible rows still when content is inserted above      |
| `alignItemsAtEnd`                | pins content to the bottom while it is shorter than the viewport |

`maintainVisibleContentPosition` has size stabilisation on by default and data-change anchoring off; passing
`true` enables both. `maintainScrollAtEnd` also takes `{ on: { dataChange, footerLayout, itemLayout } }` when
only some of those should re-pin — a typing indicator appearing in the footer is `footerLayout`.

`anchoredEndSpace` is **not** a prop on `LegendList` from `@legendapp/list/react-native` in v3.3.3; the type
omits it and passing it fails typecheck. It exists on `KeyboardAwareLegendList` from
`@legendapp/list/keyboard` and on `AnimatedLegendList` from `@legendapp/list/reanimated`. For a chat with a
composer, that keyboard entrypoint is the intended path — it also brings `useKeyboardChatComposerInset` and
`useKeyboardScrollToEnd`. Otherwise reserve the space with bottom padding on `contentContainerStyle`.

An inverted list is not needed for any of this, and inverting brings its own problems with gestures,
accessibility ordering and shadows.

## Reading what is visible

`onFirstVisibleItemChanged` when only the leading item matters — a sticky date header, a "you are here"
indicator.

`getState().start / end / startBuffered / endBuffered` for a range. This is the reliable answer for
mixed-size lists, where deriving an index from scroll offset and an assumed row height is arithmetic on a
number that does not exist.

Viewability callbacks cover the general case, and they fire often enough that whatever they call should be
cheap.

## Scrolling programmatically

`scrollToIndex`, `scrollToOffset` and friends are asynchronous. A target that lands in the wrong place is
usually a layout that had not happened yet — the list cannot scroll to a row whose position it has not
computed.

Scrolling to a far index in a list with dynamic sizes relies on the estimate for everything unmeasured, so
that is the one case where `estimatedItemSize` accuracy is visible to the user.

## Caches

`clearCaches({ mode: "sizes" })` drops measurements. `full` also drops key, index and position caches.

Prove they are stale before clearing. Clearing caches makes a symptom disappear by re-measuring everything,
which also hides the identity bug that was the real cause — usually a `keyExtractor` returning something
unstable.

When one row's content changes size outside a normal layout pass, `setItemSize(key, size)` on the ref
corrects that one measurement instead of throwing away every other row's.

## Going deeper

- Props and hooks reference — <https://legendapp.com/open-source/list/v3/api/>
- Performance guide — <https://legendapp.com/open-source/list/v3/performance/>
- Keyboard and animated lists — <https://legendapp.com/open-source/list/v3/react-native/keyboard-and-animated/>
- Everything in one file, for searching — <https://legendapp.com/open-source/list/v3/llms.txt>
- Changelog, when a behaviour changed under you — <https://github.com/LegendApp/legend-list/blob/main/CHANGELOG.md>
