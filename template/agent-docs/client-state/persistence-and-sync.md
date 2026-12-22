# Persisted state is read back in whatever shape it was written

Once a store persists, its interface is a storage format: a field removed from the type, or one whose type
changed, is still on disk on every device that wrote it.

## Contents

- [How it is wired](#how-it-is-wired)
- [Waiting for the load](#waiting-for-the-load)
- [Changing the shape](#changing-the-shape)
- [What not to persist](#what-not-to-persist)
- [Remote sync](#remote-sync)
- [Going deeper](#going-deeper)

## How it is wired

One line per store, with `persist()` from `src/lib/storage.ts`:

```ts
export const settings$ = observable<SettingsState>(initialState());
persist(settings$, "settings");
```

The `name` is the storage key. Renaming it orphans the old data and the store silently starts empty, which
looks exactly like a user who cleared the app — so treat it as a migration, not a rename.

Put the complete default in the observable's initial value: a first launch and a corrupted read then behave
identically, and no consumer needs a fallback.

MMKV is synchronous and memory-mapped, so a small store has no loading state.

## Waiting for the load

`syncState(store$)` exposes the load status — `isPersistLoaded`, `isLoaded`, `error`, `lastSync` — and
`when` resolves once a condition is true:

```ts
await when(syncState(cache$).isPersistLoaded);
```

Use it when something must not run before the persisted value has arrived — restoring a session, deciding a
first route. For ordinary rendering it is unnecessary: the defaults are already correct.

## Changing the shape

Three changes, three different costs:

**Adding a field with a default** — free. Persisted data is merged over the defaults, so a device with old
data gets the new field's default.

**Removing a field** — the value stays on disk and is merged back in on every launch. Harmless unless the
name is later reused for something else, at which point old data becomes wrong data.

**Changing a field's type or meaning** — this is the one that breaks. The persisted value is the old type,
nothing validates it, and the app reads a string where the code now expects an object. Rename the key, or
normalise at the boundary with a transform:

```ts
syncObservable(settings$, {
  persist: {
    name: "settings",
    plugin: ObservablePersistMMKV,
    transform: { load: migrateSettings },
  },
});
```

`load` runs on the stored value before it is merged into the observable, so every consumer sees one shape
and the migration lives in one function instead of in every reader. `save` is its inverse, for when the
stored form should differ from the in-memory one. On a nested write `save` receives only the changed path —
`{ themeMode }`, not the whole state — and has to return a single path of the same depth, or nothing is
written.

`syncState(store$).resetPersistence()` deletes the stored table and its metadata. It is the escape hatch for
data too broken to migrate, and it silently discards whatever the user had, so it belongs behind a version
check rather than at module scope.

## What not to persist

Persist what the user would be annoyed to lose: preferences, a draft, a session, a dismissed banner.

Derived values, server data (the query cache already persists it) and short-lived UI state — a scroll
position, an open sheet, a form that is mid-validation — stay in memory. Restoring those puts the app in a
state the user did not leave it in.

Anything sensitive belongs in the keychain: MMKV is fast local storage, not secure storage.

## Remote sync

`synced({ get, set, ... })` turns an observable into something backed by a remote source, with retry,
`waitFor`, and transforms built in. It is part of the observable's definition and activates lazily on the
first `get()`, where `syncObservable` attaches to an observable that already exists and starts immediately.
`configureSynced` makes a reusable configuration so every synced observable shares one set of defaults.

Server data in this project is TanStack Query, which already has caching, invalidation, retry and
persistence. Legend State's sync is the right tool when the data is genuinely bidirectional and local-first —
a collaborative document, an offline-first record the user edits — and the wrong tool for a read endpoint
with a refresh button.

## Going deeper

- Persist and sync, including `syncObservable`, `synced`, `configureSynced` and the MMKV plugin —
  <https://legendapp.com/open-source/state/v3/sync/persist-sync/>
- A remote source with get/set — <https://legendapp.com/open-source/state/v3/sync/crud/>
- MMKV itself — <https://github.com/mrousavy/react-native-mmkv>
