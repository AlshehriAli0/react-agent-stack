# One owner per value, and the smallest possible subscription

Client state is a Legend State observable in `src/stores/`, holding the state fields, with the writes
collected in a sibling `actions` object. Components read it with `useValue`, and they read the narrowest
thing they can — the primitive that decides what renders, not the object it lives in.

If the value is server data, this is the wrong doc: see [`server-state/index.md`](../server-state/index.md).

**Open one of these too when it applies:**

| Also read                                                         | When                                                                                                                                       |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| [`client-state/reactive-components.md`](reactive-components.md)   | a screen re-rendering more than it should, a value that changes constantly, `Show`, `Memo`, `Computed`, `For`, or a `$`-prefixed component |
| [`client-state/persistence-and-sync.md`](persistence-and-sync.md) | saving state between launches, MMKV, a store whose shape is changing, or syncing with a server                                             |

## Contents

- [The store shape](#the-store-shape)
- [Where a value should live](#where-a-value-should-live)
- [Reading in a component](#reading-in-a-component)
- [Tracking: get, peek, and shallow](#tracking-get-peek-and-shallow)
- [Derived values](#derived-values)
- [Reacting to a change](#reacting-to-a-change)
- [Persistence](#persistence)
- [Going deeper](#going-deeper)

## The store shape

State and actions are separate, so a reader can see the whole shape of the state in one glance and the
whole set of things that can change it in another.

```ts
interface SettingsState {
  themeMode: ThemeMode;
  hapticsEnabled: boolean;
}

const initialState = (): SettingsState => ({ themeMode: "system", hapticsEnabled: true });

export const settings$ = observable<SettingsState>(initialState());

export const settingsActions = {
  setThemeMode: (mode: ThemeMode) => {
    settings$.themeMode.set(mode);
  },
  reset: () => {
    settings$.set(initialState());
  },
};
```

`initialState` is a function because Legend State writes into the object it was given: reset to a shared
constant and the "defaults" are whatever was last set.

Type the observable with an interface rather than letting it infer from the initial value. Inference widens
`"system"` to `string`, and then nothing catches a typo in a theme name.

Actions are plain functions that write. They do not subscribe to anything, because a write is not a read —
`set` outside a tracking context creates no subscription, so calling an action never re-renders the caller.

Keep app-specific work — routing, file pickers, native calls — out of the store. A store holds state; the
screen that has the router calls the router.

## Where a value should live

| The value is                                                                        | Put it in                         |
| ----------------------------------------------------------------------------------- | --------------------------------- |
| shared across screens, or read outside React                                        | an observable in `src/stores/`    |
| owned by one component tree, read field-by-field inside it, or written by a handler | `useObservable` in that component |
| one component's own transient UI state                                              | `useState`                        |

The failure worth avoiding is two owners for the same value. Copying an observable into `useState` gives you
a snapshot that stops updating, and the store keeps changing underneath it. If a value needs to be an
observable anywhere, it is an observable everywhere, and the React state goes away.

Passing an observable down through React context works and costs nothing: the provider's value is one
reference that never changes, so a write re-renders no consumer. The consumers call `useValue` on the field
they render.

## Reading in a component

`useValue` is the hook — `use$` and `useSelector` are deprecated v3 aliases and a restricted import.

```tsx
const themeMode = useValue(settings$.themeMode);
```

For anything derived, pass a function and return the primitive that actually controls the render:

```tsx
const isSelected = useValue(() => selectedId$.get() === id);
```

That subscribes the row to a boolean. Subscribing it to `selectedId$` and comparing afterwards re-renders
every row on every selection change, and looks identical on screen until the list gets long.

Returning a fresh object or array from a selector re-renders on every store change, because the identity is
new each time. Return primitives unless the new identity is the signal you want.

Subscribe in the smallest component that renders the value. A `useValue` at the top of a screen re-renders
the screen; the same call inside the one leaf that shows it re-renders the leaf.

`observer` wraps a component so that bare `.get()` calls in its body track. Keep one that already exists, but
do not add one: outside `observer`, a render-time `.get()` subscribes to nothing and the component simply
stops updating, with no error to find. `useValue` cannot fail that way.

## Tracking: get, peek, and shallow

`get()` subscribes **only inside a tracking context** — a `useValue` selector, `observe`, `useObserve`. The
same `get()` in an event handler is just a read, and that is the correct thing to use there.

`peek()` never subscribes. Use it in handlers, async work, and anything imperative, so an incidental read
does not quietly widen what re-renders.

`get(true)` tracks shape rather than contents: you re-render when a key is added or removed, not when a
value changes. `Object.keys`, `Object.values`, `Object.entries`, `.length`, `.size` and the array iteration
methods track the same way.

Merely touching a property — `settings$.themeMode` — subscribes to nothing. The subscription comes from the
tracked read at the end of it.

On an observable `Set` or `Map`, only `get`, `peek` and `size` track; `has`, `entries` and the rest run
straight through to the underlying collection and return a plain value. So `ids$.has(id)` in a selector
subscribes to nothing and the selector never re-runs. Either read `ids$.get().has(id)` and accept that every
consumer wakes on any change, or model per-item flags as a record and read one key — `flags$[id]?.get()`.

`batch()` wraps several writes that are one logical change, so the subscribers wake once instead of once per
field.

## Derived values

A value computed from other observables is itself an observable:

```ts
export const followsSystemTheme$ = observable(() => settings$.themeMode.get() === "system");
```

A plain function `() => settings$.themeMode.get() === "system"` looks equivalent and is not: it has no node,
so nothing can subscribe to it, and calling it inside a component subscribes that component to
`settings$.themeMode` instead of to the boolean.

`useComputed` is the same thing scoped to a component, for a derived value that closes over a prop.

## Reacting to a change

Most of the time the answer is: do the work at the write site, in the action, not in a reaction.

When a change genuinely has to drive something outside React — a native call, a cache invalidation, a
measurement reset — reach for one of four, and they are not interchangeable:

| Reaction           | Runs                                                                |
| ------------------ | ------------------------------------------------------------------- |
| `observe`          | outside React; returns a dispose function you have to call          |
| `useObserve`       | first pass during render, then on every change; disposes on unmount |
| `useObserveEffect` | first pass after mount, then on every change; disposes on unmount   |
| `when`/`whenReady` | once, when the condition becomes true, then stops watching          |

`useObserve` is the default and what `use-theme-sync.ts` uses. Switch to `useObserveEffect` when the first
pass touches something that does not exist until mount — a ref, a measured layout, a native view.

One concern per reaction, and return a cleanup for anything you registered.

## Persistence

`persist(store$, "key")` in `src/lib/storage.ts` wires the observable to MMKV. Put the complete defaults in
the observable's initial value so a first launch and a corrupted read behave the same way.

A store that has already been persisted once is read back on the next launch in whatever shape it had then,
so changing a field's type is a migration rather than an edit to the interface. Details, and what is safe to
change:
[`client-state/persistence-and-sync.md`](persistence-and-sync.md).

## Going deeper

v3 is a large API and much of what a model remembers is v2. Check the installed types, then:

- Introduction and guides — <https://legendapp.com/open-source/state/v3/intro/introduction/>
- Observables: `get`, `peek`, `set`, computed — <https://legendapp.com/open-source/state/v3/usage/observable/>
- Tracking and reactivity — <https://legendapp.com/open-source/state/v3/usage/reactivity/>
- React hooks — <https://legendapp.com/open-source/state/v3/react/react-api/>
- Persistence and sync — <https://legendapp.com/open-source/state/v3/sync/persist-sync/>
- Everything in one file, for searching — <https://legendapp.com/open-source/state/v3/llms.txt>
