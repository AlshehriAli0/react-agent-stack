# Re-render a fragment, not the component around it

`useValue` re-renders the component that calls it. When the value changes often and the component around it
is expensive, the fix is to make the _fragment_ the subscriber instead — a small component that owns the
subscription so the parent never re-runs.

This is an optimisation. Reach for it when a measured re-render is a problem, not by default: every reactive
boundary is one more component and one more subscription.

## Contents

- [Memo and Computed](#memo-and-computed)
- [Show and Switch](#show-and-switch)
- [For](#for)
- [Reactive props](#reactive-props)
- [Choosing](#choosing)
- [Going deeper](#going-deeper)

## Memo and Computed

`Memo` renders a fragment that re-renders on its own and **never** with its parent:

```tsx
<Memo>
  {() => {
    const count = count$.get();
    return <Text>{count}</Text>;
  }}
</Memo>
```

The parent renders once. The text updates on every change to `count$`. Inside the function, `get()` is in a
tracking context, so it subscribes. Read into a local first, as above: the linter rejects a `get()` written
inside JSX braces, `Memo` or not.

`Computed` is the same idea for a fragment that also depends on something from the parent's render — a prop,
a local variable. It re-renders when the observable changes _or_ when the parent does.

The rule of thumb: if the fragment closes over nothing from the parent, `Memo`. If it does, `Computed`.

## Show and Switch

`Show` is conditional rendering that does not re-render the parent:

```tsx
<Show if={isOpen$}>{() => <Panel />}</Show>
```

`if` takes an observable or a selector function. `else` takes the fallback, and `ifReady` waits for a value
that is still loading. Children may be a function or plain JSX; the function form is what defers the work.

The value over `{isOpen && <Panel />}` is only that the parent stays put — a screen with six independently
toggling sections re-renders once at mount rather than six times.

`Switch` is the same for more than two branches. Its children are an object keyed by the value, not JSX:

```tsx
<Switch value={settings$.themeMode}>
  {{ system: () => <SystemRow />, light: () => <LightRow />, dark: () => <DarkRow /> }}
</Switch>
```

`null`, `undefined` and `default` are valid keys, so a missing branch is a rendering decision rather than a
blank screen.

## For

`For` renders an observable array, and its point is that changing one item re-renders one row rather than
the list:

```tsx
<For each={todos$} item={TodoRow} />
```

The `item` component receives the element's own observable as an `item$` prop, plus `id`. Anything else it
needs comes from `itemProps`, which `For` passes through unchanged.

`optimized` reuses view nodes when items move, which is faster and changes the identity a row sees — verify
that a row with local state, a ref, or an animation survives it before turning it on.

`For` mounts every item. It is for a collection with a known small maximum — a settings list, a set of
filters, a handful of chips. Anything that scrolls is `LegendList`, and then the row subscribes to what it
needs with `useValue` instead. See [`../lists/index.md`](../lists/index.md).

## Reactive props

`@legendapp/state/react-native` exports `$View`, `$Text`, `$TextInput`, `$Pressable`, `$Image`, `$Switch`,
`$ScrollView` and a few more. Each takes the normal props plus a `$`-prefixed version of any of them, which
accepts an observable or a selector and updates that one prop without re-rendering the owner:

```tsx
<$View $style={() => ({ opacity: isDimmed$.get() ? 0.4 : 1 })} />
```

Reach for one when a heavy component has one cheap, frequently-changing prop. If the whole component is
cheap, `useValue` in the component is simpler and there is nothing to gain.

## Choosing

| The thing that changes                               | Use                                     |
| ---------------------------------------------------- | --------------------------------------- |
| a value rendered in an otherwise static screen       | `Memo`                                  |
| the same, but it also reads a prop or local variable | `Computed`                              |
| whether a section is shown                           | `Show`                                  |
| which of several sections is shown                   | `Switch`                                |
| a small, fully-mounted collection                    | `For`                                   |
| a scrolling collection                               | `LegendList` with `useValue` in the row |
| one prop of an expensive component                   | `$View`, `$Text`, and the rest          |
| everything in a small component                      | `useValue`, and stop here               |

The last row is the default. Start there and move up only when a profile shows the parent re-rendering for a
reason it does not care about.

## Going deeper

- Reactive components — <https://legendapp.com/open-source/state/v3/react/fine-grained-reactivity/>
- React API reference — <https://legendapp.com/open-source/state/v3/react/react-api/>
- Everything in one file, for searching — <https://legendapp.com/open-source/state/v3/llms.txt>
