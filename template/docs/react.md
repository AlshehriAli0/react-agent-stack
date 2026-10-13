# Derive during render, subscribe in the leaf, and let the compiler memoise

The React Compiler runs on this project and `bun verify` fails on a bailout, so `memo`, `useMemo` and
`useCallback` are the compiler's job; the linter rejects one you add by hand unless a `why:` comment names
which of the two exceptions it is — something rendered per row in a list, or a cost you measured. What the
compiler cannot fix is where a value is _read_, and that is what this doc is about.

Designing a component's shape rather than debugging one? That is [`components.md`](components.md).

## Contents

- [Effects](#effects)
- [Effects that do belong](#effects-that-do-belong)
- [State](#state)
- [Where a value is read](#where-a-value-is-read)
- [The compiler](#the-compiler)
- [Going deeper](#going-deeper)

## Effects

**Reach for an effect last, and expect not to need one.** An effect synchronises React with something
outside React — a subscription, a timer, a native API, a measurement — and that is the whole of what it is
for. If no outside system is involved the work belongs somewhere else, and the table says where.

The reason to be strict about it is that an effect runs _after_ the render that caused it, so the screen has
already been shown once with the old value. Everything in the left column below is therefore not just a
longer way to write the right column: it is a frame of wrong output, a second render, and a dependency array
that will be wrong later.

| You want to                           | Do this instead                                                 |
| ------------------------------------- | --------------------------------------------------------------- |
| compute a value from props or state   | compute it during render                                        |
| respond to a button, a submit, a drag | do it in the handler, where you know what happened              |
| reset state when a prop changes       | pass that prop as `key` to the component that owns the state    |
| tell a parent something changed       | call the parent's callback in the same handler that changed it  |
| run one write after another finishes  | compute both in one place, or run the command at the write site |

Run `bun legend:doctor` before and after state/effect edits. `bun verify` blocks only proven `change` findings;
`candidate` findings require reading the source named in the report. React Doctor remains available as `bun doctor`.

An effect that watches state to detect that an event happened fires again for reasons that are not the
event — a remount, a refetch, a restored cache — which is why "added to cart" toasts appear on cold start.

Data flows down. A child that loads something and hands it up through an `onLoaded` callback in an effect
renders the tree twice per load and puts the value's source a level below its owner. Load it in the parent
and pass it down.

## Effects that do belong

One concern each, a cleanup for every resource registered, and correct when React runs setup twice in
development.

An awaited result can land after the input that asked for it changed, so cleanup has to make the stale one
a no-op:

```tsx
useEffect(() => {
  let cancelled = false;
  void measureRemote(nodeId).then(next => {
    if (!cancelled) setSize(next);
  });
  return () => {
    cancelled = true;
  };
}, [nodeId]);
```

Without the flag, the response for the previous `nodeId` overwrites the current one whenever it resolves
second. Server data needs none of this — TanStack Query keys, cancels and dedupes already.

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

`filters` changing no longer tears down and re-adds the listener. That is the whole use: calling an effect
event during render throws, and passing one to a child is not a supported way to keep a callback stable.

For an OS value with no React binding — an accessibility setting, a native manager's notifications —
`useSyncExternalStore` inside a hook in `src/hooks`, rather than `useState` plus `useEffect` in the
component. Subscription, snapshot and consistency during a concurrent render live in one place, and every
caller shares it.

## State

Store the minimum, derive the rest. A `total` next to the `items` it sums is two things that can disagree.

State should hold what is _true_, not what should be _displayed_. `pressed` is state; the `scale` you
interpolate from it is not. `isExpanded` is state; the `height` is `isExpanded ? 200 : 0`. This is the same
rule for Reanimated shared values, and there it also decides whether adding a second visual effect is one
line or a rewrite.

Hold the id, not the object it points at:

```tsx
const [selectedId, setSelectedId] = useState<string | undefined>(undefined);
const selected = items.find(item => item.id === selectedId);
```

A stored object keeps pointing at the copy that existed when it was selected, so the next refetch leaves
the detail pane showing data the list no longer has. The id survives the list changing underneath it.

Two surfaces showing one fact is the same problem. A panel over a list has to read the value the list
reads, not a copy taken when it opened, or the two disagree until it closes.

When the next value depends on the current one, use the updater form — `setCount(c => c + 1)`. Reading the
variable inside a callback reads whatever it was when that callback was created.

For state that has a default coming from elsewhere, keep `undefined` as "the user has not chosen yet" and
fall back with `??`:

```tsx
const [chosen, setChosen] = useState<Theme | undefined>(undefined);
const theme = chosen ?? serverPreference;
```

Copying the prop into state instead freezes it at mount, and the component stops reflecting the server.

Write a new value only when it is new. `setItems([...items])` to nudge a list gives every consumer a new
array identity, so the whole list re-renders to display exactly what it displayed before.

Scroll position is never state — the linter rejects it. A shared value if it drives an animation, a ref if
nothing renders from it.

## Where a value is read

The compiler will not shrink a subscription. A value read at the top of a screen re-renders the screen no
matter how well memoised the children are, so the fix is always to move the read down, not to wrap the tree.

- Read the narrowest thing: the boolean that decides the render, not the object it came from.
- Read it in the smallest component that shows it.
- Split a component when doing so isolates an update. A parent that re-renders for a reason its expensive
  child does not care about is a parent that should have been two components.
- A changing context value re-renders every consumer that reads it, `memo` or not. Split contexts by how
  often they change, or use a store with selectors.
- Let a wrapper take `children` when the wrapper's own updates should not rebuild that subtree. JSX passed
  in as `children` is created by the parent and survives the wrapper re-rendering.

A component type declared inside another component is a new type on every render, so React remounts its
whole subtree and loses its state; the linter catches it.

A long dependency array on a callback that travels down the tree is a design signal rather than a
formatting problem: it says the callback closes over more than it needs. Shorten it with the updater form,
by reading the value at the event site instead of capturing it, or by moving the state to whoever owns it.
A ref is the last resort and only for a value the callback reads when it fires — a ref read during render
returns what it held at the last commit, so anything that renders stays a prop or a subscription.

## The compiler

`bun verify` runs `react-compiler-marker` and fails on any bailout, so a component the compiler cannot
handle is a build failure, not a silent slow path.

The report names the component and the reason, and the reason is nearly always mutating a value after it
has been rendered or returned, mutating props or a hook argument, reading a ref during render, or a syntax
shape the compiler has not implemented. Fix the component. The `"use no memo"` directive removes it from
the compiler instead, which clears the report, passes the gate, and leaves that component the only
unoptimised one in the file.

Destructure what you call. `router.push(...)` makes the compiler key its cache on the whole `router`
object, so everything cached beside it recomputes when any part of `router` changes; `const { push } =
useRouter()` keys it on `push`. That is granularity rather than a bailout — it will not fail the gate, and
it is the difference between memoisation that holds and memoisation that never hits.

Reanimated shared values need `.get()` and `.set()`, never `.value`, which reads as a mutation during
render. The linter catches that one.

## Going deeper

- Legend Doctor — <https://github.com/Genie-sa/legend-doctor>

Designing the component's shape — variants, slots, providers, what should be a prop at all — is
[`components.md`](components.md). Making an interaction measurably faster, including `useDeferredValue` and
`useTransition`, is [`performance/index.md`](performance/index.md); this doc is the correctness side of the
same subject.

- You Might Not Need an Effect — <https://react.dev/learn/you-might-not-need-an-effect>
- Separating events from effects — <https://react.dev/learn/separating-events-from-effects>
- Choosing the state structure — <https://react.dev/learn/choosing-the-state-structure>
- Keeping components pure — <https://react.dev/learn/keeping-components-pure>
- `useSyncExternalStore` — <https://react.dev/reference/react/useSyncExternalStore>
- React Compiler, and what makes it bail out — <https://react.dev/learn/react-compiler>
