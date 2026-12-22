# Derive during render, subscribe in the leaf, and let the compiler memoise

The React Compiler memoises this project and `bun verify` fails on any bailout, so `memo`, `useMemo` and
`useCallback` are the compiler's job. What it cannot fix is where a value is _read_.

Designing a component's shape rather than debugging one? That is [`components.md`](components.md).

## Contents

- [Effects](#effects)
- [Effects that do belong](#effects-that-do-belong)
- [State](#state)
- [Where a value is read](#where-a-value-is-read)
- [Going deeper](#going-deeper)

## Effects

**Reach for an effect last.** An effect synchronises React with something outside React — a subscription, a
timer, a native API, a measurement. It runs after the render that caused it, so the screen has already been
shown once with the old value. With no outside system involved, the work belongs somewhere else:

| You want to                           | Do this instead                                                 |
| ------------------------------------- | --------------------------------------------------------------- |
| compute a value from props or state   | compute it during render                                        |
| respond to a button, a submit, a drag | do it in the handler, where you know what happened              |
| reset state when a prop changes       | pass that prop as `key` to the component that owns the state    |
| tell a parent something changed       | call the parent's callback in the same handler that changed it  |
| give a parent the data a child loaded | load it in the parent and pass it down                          |
| run one write after another finishes  | compute both in one place, or run the command at the write site |

An effect that watches state to detect that an event happened also fires on a remount, a refetch or a
restored cache, which is how "added to cart" toasts appear on cold start.

## Effects that do belong

One concern each, a cleanup for every resource registered, and correct when React runs setup twice in
development.

An awaited result can land after the input that asked for it changed, so cleanup has to make the stale one a
no-op. Server data needs none of this — TanStack Query keys, cancels and dedupes already.

Work that happens once per launch goes at module scope, not in an effect with `[]`. That development
double-run fires it twice, and the second token refresh can invalidate what the first one just issued.

`useEffectEvent` holds the part of an effect that reads current values but must not restart it:

```tsx
const onForeground = useEffectEvent(() => {
  refetch(filters);
});

useEffect(() => {
  const subscription = AppState.addEventListener("change", state => {
    if (state === "active") onForeground();
  });
  return () => subscription.remove();
}, []);
```

A change to `filters` no longer tears down and re-adds the listener. That is the whole use: calling an effect
event during render throws, and passing one to a child is not a supported way to keep a callback stable.

For an OS value with no React binding — an accessibility setting, a native manager's notifications — use
`useSyncExternalStore` inside a hook in `src/hooks`, rather than `useState` plus `useEffect` in the component.

## State

Store what is _true_ and derive the rest during render. A `total` beside the `items` it sums is derived.
`pressed` is state; the `scale` you interpolate from it is not. `isExpanded` is state; the `height` is
`isExpanded ? 200 : 0`. This is the same rule for Reanimated shared values, and there it also decides whether
adding a second visual effect is one line or a rewrite.

Hold the id, not the object it points at:

```tsx
const [selectedId, setSelectedId] = useState<string | undefined>(undefined);
const selected = items.find(item => item.id === selectedId);
```

A stored object keeps pointing at the copy that existed when it was selected, so the next refetch leaves the
detail pane showing data the list no longer has. A panel over a list is the same case: read the value the
list reads, not a copy taken when it opened.

When the next value depends on the current one, use the updater form, `setCount(c => c + 1)`: a variable read
inside a callback is the one from when that callback was created.

For state that has a default coming from elsewhere, keep `undefined` as "the user has not chosen yet" and
fall back with `??`:

```tsx
const [chosen, setChosen] = useState<Theme | undefined>(undefined);
const theme = chosen ?? serverPreference;
```

Copying the prop into state instead freezes it at mount, and the component stops reflecting the server.

## Where a value is read

The compiler will not shrink a subscription. A value read at the top of a screen re-renders the screen no
matter how well memoised the children are, so the fix is to move the read down, not to wrap the tree.

- Read the narrowest thing: the boolean that decides the render, not the object it came from.
- Read it in the smallest component that shows it.
- Split a component when doing so isolates an update ([`structure.md`](structure.md#when-to-split)).
- A changing context value re-renders every consumer that reads it, `memo` or not. Split contexts that mix
  fast-changing and slow-changing values, or use a store with selectors.
- Let a wrapper take `children` when the wrapper's own updates should not rebuild that subtree. JSX passed
  in as `children` is created by the parent and survives the wrapper re-rendering.

## Going deeper

- Legend Doctor — <https://github.com/Genie-sa/legend-doctor>

Making an interaction measurably faster, including `useDeferredValue` and `useTransition`, is
[`performance/index.md`](performance/index.md); this doc is the correctness side of the same subject.

- You Might Not Need an Effect — <https://react.dev/learn/you-might-not-need-an-effect>
- Separating events from effects — <https://react.dev/learn/separating-events-from-effects>
- Choosing the state structure — <https://react.dev/learn/choosing-the-state-structure>
- Keeping components pure — <https://react.dev/learn/keeping-components-pure>
- `useSyncExternalStore` — <https://react.dev/reference/react/useSyncExternalStore>
- React Compiler, and what makes it bail out — <https://react.dev/learn/react-compiler>
