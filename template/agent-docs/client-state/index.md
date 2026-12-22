# One owner per value, and the smallest possible subscription

Client state is a Legend State observable in `src/stores/` holding the state fields, with the writes
collected in a sibling `actions` object, so the state's shape and everything that can change it each read at a
glance.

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

Type the observable with an interface: inference from the initial value widens `"system"` to `string`, and
then nothing catches a typo in a theme name.

A store holds state. Routing, file pickers and native calls stay in the screen that calls the action.

## Where a value should live

| The value is                                                                        | Put it in                         |
| ----------------------------------------------------------------------------------- | --------------------------------- |
| shared across screens, or read outside React                                        | an observable in `src/stores/`    |
| owned by one component tree, read field-by-field inside it, or written by a handler | `useObservable` in that component |
| one component's own transient UI state                                              | `useState`                        |

One owner per value: a value that needs to be an observable anywhere is an observable everywhere. A copy in
`useState` is a snapshot that stops updating while the store changes underneath it.

An observable passed down through React context costs nothing: the provider's value is one reference that
never changes, so a write re-renders no consumer. The consumers call `useValue` on the field they render.

## Reading in a component

`useValue` is the hook:

```tsx
const themeMode = useValue(settings$.themeMode);
```

For anything derived, pass a function and return the primitive that actually controls the render:

```tsx
const isSelected = useValue(() => selectedId$.get() === id);
```

That subscribes the row to a boolean. Subscribing it to `selectedId$` and comparing afterwards re-renders
every row on every selection change, and looks identical on screen until the list gets long. Call `useValue`
in the smallest component that renders the value.

## Tracking: get, peek, and shallow

`get()` subscribes **only inside a tracking context** — a `useValue` selector, `observe`, `useObserve`.
Anywhere else it is a plain read: correct in an event handler, while in a component body it means the
component never re-renders for that value. `peek()` never subscribes, anywhere.

`get(true)` tracks shape rather than contents: you re-render when a key is added or removed, not when a
value changes. `Object.keys`, `Object.values`, `Object.entries`, `.length`, `.size` and the array iteration
methods track the same way.

Merely touching a property — `settings$.themeMode` — subscribes to nothing. The subscription comes from the
tracked read at the end of it.

On an observable `Set` or `Map`, `size` tracks, while `has`, `entries` and the other collection methods run
straight through to the underlying collection and subscribe to nothing, so call `.get()` before them.

`batch()` wraps several writes that are one logical change, so the subscribers wake once instead of once per
field.

## Derived values

A value computed from other observables is itself an observable:

```ts
export const followsSystemTheme$ = observable(() => settings$.themeMode.get() === "system");
```

Declare it that way rather than as a plain function `() => …`, which has no node to subscribe to.
`useComputed(get, [prop])` is the same thing scoped to a component; the deps array is what refreshes a prop
the function closes over.

## Reacting to a change

Most of the time the answer is: do the work at the write site, in the action.

When a change genuinely has to drive something outside React — a native call, a cache invalidation, a
measurement reset — reach for one of four, and they are not interchangeable:

| Reaction           | Runs                                                                |
| ------------------ | ------------------------------------------------------------------- |
| `observe`          | outside React; returns a dispose function you have to call          |
| `useObserve`       | first pass during render, then on every change; disposes on unmount |
| `useObserveEffect` | first pass after mount, then on every change; disposes on unmount   |
| `when`/`whenReady` | once, when the condition becomes true, then stops watching          |

`useObserve` is the default. Switch to `useObserveEffect` when the first pass touches something that does not
exist until mount — a ref, a measured layout, a native view.

One concern per reaction. Register teardown for anything you subscribed as `e.onCleanup = () => …` on the
event the callback receives; a returned function is ignored.

## Persistence

`persist(store$, "key")` from `src/lib/storage.ts` writes the observable to MMKV. A persisted store is read
back in the shape it was written, so changing that shape is a migration:
[`client-state/persistence-and-sync.md`](persistence-and-sync.md).

## Going deeper

Much of what a model remembers about this API is v2. Check the installed types, then:

- Introduction and guides — <https://legendapp.com/open-source/state/v3/intro/introduction/>
- Observables: `get`, `peek`, `set`, computed — <https://legendapp.com/open-source/state/v3/usage/observable/>
- Tracking and reactivity — <https://legendapp.com/open-source/state/v3/usage/reactivity/>
- React hooks — <https://legendapp.com/open-source/state/v3/react/react-api/>
- Persistence and sync — <https://legendapp.com/open-source/state/v3/sync/persist-sync/>
- Everything in one file, for searching — <https://legendapp.com/open-source/state/v3/llms.txt>
