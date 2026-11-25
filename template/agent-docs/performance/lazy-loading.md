# Screens here are already lazy. Layouts and native tabs are not.

expo-router hands a leaf route to the navigator as a thunk, so its module runs the first time you navigate to
it, not at launch. Two things do not get that treatment, and between them they are the whole startup cost:
**every `_layout.tsx` in the `app/` tree**, and **every screen of a `NativeTabs`**.

So the lever is a thin layout and a cheap tab, not a lazy screen. `React.lazy` around a screen buys nothing
here, and it courts a reported infinite render loop: `enableFreeze(true)` in the root layout already puts every
screen inside a Suspense boundary that never resolves.

If the slow thing happens after the app is already open, this is the wrong file — go back to
[`index.md`](index.md).

## Contents

- [What actually runs when the app opens](#what-actually-runs-when-the-app-opens)
- [The startup you are watching is probably dev-only](#the-startup-you-are-watching-is-probably-dev-only)
- [Keep layouts thin](#keep-layouts-thin)
- [Native tabs all load at once](#native-tabs-all-load-at-once)
- [Do not lazy-load a screen](#do-not-lazy-load-a-screen)
- [Deferring one heavy thing](#deferring-one-heavy-thing)
- [Freezing and prefetching are not lazy loading](#freezing-and-prefetching-are-not-lazy-loading)
- [There is no second bundle](#there-is-no-second-bundle)
- [Proving it moved](#proving-it-moved)
- [Going deeper](#going-deeper)

## What actually runs when the app opens

Finding your routes is free. `require.context` compiles to a map of enumerable getters and expo-router only
reads its keys, so discovering a route never evaluates it. Each route becomes a node carrying a `loadRoute()`
thunk, and `loadRoute()` is the `require` that runs the module.

Two of its call sites reach production:

- **Every `_layout.tsx`, unconditionally.** Resolving a layout calls `loadRoute()` with no guard at all,
  because it has to read `export const unstable_settings` to work out the anchor. A layout for a route group
  nobody visits still runs its module top level on every cold start. Measured on a 22-file route tree in a
  production configuration: **5 of 5 layouts evaluated, 0 of 16 leaf routes.**
- **A leaf route, on first render.** Routes reach the navigator as `getComponent={() => …}` rather than
  `component={…}`, and that thunk is only called when the scene actually renders.

Nothing you write changes the first one. `unstable_settings` is not the cause — the load happens whether or not
you export one, and reading it is only the reason the load exists.

One version note that catches everyone: **expo-router 57 vendors its own fork of React Navigation, and
`@react-navigation/*` is not installed.** Import from `expo-router/js-tabs`, `expo-router/drawer`,
`expo-router/react-navigation`. This moved in expo-router 56, so a remembered import path is wrong here.

## The startup you are watching is probably dev-only

In development expo-router walks the resolved route tree and calls `loadRoute()` on every route, to warn you
about one with no default export. So in `expo start`, every screen's module really does run at launch. That
walk is behind `process.env.NODE_ENV === 'development'` and is dead code in a release bundle. Expo say so
themselves, on the issue that produced the current behaviour: "we're trying to pre-validate the exports **only**
in development, so this issue doesn't apply to production."

Which makes a dev measurement of startup worse than no measurement, for two independent reasons: it evaluates
routes release never touches, **and** Hermes compiles lazily from source in dev while a release build runs
bytecode compiled ahead of time. A dev number carries a parse cost that does not exist in production, on top of
work that does not exist in production. Adding a screen makes `expo start` slower and does nothing to your
users.

Measure a release build on a device. Always.

## Keep layouts thin

Since every layout runs anyway, a layout is the most expensive file in the project per line, and the fix is
structural rather than clever: a layout declares screens and options, and imports nothing it does not need in
order to declare them.

What quietly lands in one:

- A provider stack that imports the thing it provides, rather than the screens importing it.
- A barrel. `export * from "./heavy"` enumerates the module at top level, so importing one name pulls the whole
  re-export graph — see [`startup-and-size.md`](startup-and-size.md#barrels).
- Icons, illustrations, an animation library, a chart library, imported for a header.
- A store, an analytics client, or an i18n catalogue registered at module scope.

Moving a heavy import out of a layout and into the screen that uses it is the highest-value change available
here, and it needs no new API.

Moving it into a _deeper_ layout is not the same thing and does not work: every layout is evaluated, so pushing
an import from `app/_layout.tsx` down into `app/(tabs)/settings/_layout.tsx` defers nothing.

## Native tabs all load at once

`NativeTabs` renders every tab when the navigator mounts, so every tab's module and its whole subtree evaluate
at launch. This is deliberate and **not configurable** — the native tab bar needs each screen present to run
its transitions. For a tabbed app on this stack, that is the largest startup cost there is, and it is bigger
than the layout one.

The two ways to defer inside a tab, both from Expo's own guidance:

```tsx
const isFocused = useIsFocused();
if (!isFocused) return <ScreenSkeleton />;
```

That unmounts on every tab switch, so scroll position and form state go with it. When you want to pay once:

```tsx
const [hasFocused, setHasFocused] = useState(false);
useFocusEffect(useCallback(() => setHasFocused(true), []));
```

Render the expensive content only once `hasFocused` is true, and it stays mounted afterwards.

Reach for either only for a tab that is genuinely expensive. Applied to a cheap tab it is complexity with a
flicker attached.

The other navigators, for completeness:

| Navigator                         | Unvisited screen's module                                                |
| --------------------------------- | ------------------------------------------------------------------------ |
| `Stack` (native stack)            | evaluated only if the route is in the initial state — normally just one  |
| `Tabs` (JS bottom tabs), `Drawer` | never evaluated; `lazy` defaults to `true`                               |
| `NativeTabs`                      | **always evaluated, every tab**                                          |
| `TopTabs` (material top tabs)     | **always evaluated** — `lazy` defaults to `false` to keep swiping smooth |

The native stack has no `lazy` option because it renders whatever is in its state. That is one route on a
normal launch, but an `unstable_settings` anchor or a deep link that restores a multi-entry stack evaluates
every route in it, at launch.

Do not set `lazy: false` on the JS tabs or the drawer to fix a slow first tap. That trades a launch you
measured for a tap you guessed at, and the honest fix for a slow first tap is a cheaper screen.

## Do not lazy-load a screen

Three reasons, and the first is specific to this template.

**`enableFreeze(true)` is on in the root layout.** Freezing is implemented by throwing a thenable that never
resolves, so every screen already lives inside a permanently-suspended Suspense boundary. Nesting a real
Suspense boundary inside a frozen subtree is a known infinite-render-loop case, reported twice against
`react-freeze` and still open. `React.lazy` is a Suspense boundary.

**React holds the fallback for up to 300ms.** React reveals suspended content at most once every 300ms, and
that throttle fires even when the module resolves synchronously — which on native it always does, because
there is nothing to fetch. So the user watches the screen animate in and sit blank for roughly a third of a
second, for a module that was already loaded. Not configurable in React 19.

**The screen was already deferred**, so all `React.lazy` adds is that wait. Expensify measured it on their
Search tab: cold navigation went from 1324ms to 1699ms, **22% worse**. They reverted it and left the reason in
the code as a comment. Their lazy `EmojiPicker`, Onfido and Firebase attempts all made startup worse too.

The rule of thumb that survives all of it: **deferring work does not remove it, it moves it to a moment the
user is waiting on you.** A screen the user always opens is the worst place to move work to. Callstack's
current time-to-interactive guidance goes the other way and says to _preload_ expensive screens.

To be fair to the other side: React and Metro maintainers do call dynamic `import()` and `React.lazy` "the safe
and idiomatic way to defer loading modules during initialization", and they are right that it is more legible
than a blanket bundler transform. The case against it here is not that it is unsafe in general — it is the
300ms hold, the frozen-tree interaction, and that Hermes leaves very little to win.

## Deferring one heavy thing

First check whether you already get it. Inline requires are on in this project, so a **named** import
referenced only inside a function is deferred already — renaming an `export default` can be the entire fix, and
it is cheaper than anything that follows. The three consequences of that transform are
[`startup-and-size.md`](startup-and-size.md#inline-requires).

When that is not enough, and a subtree is genuinely expensive and usually never mounted — a QR scanner, a media
editor, a chart library behind a tab nobody taps, a debug panel — defer it with a **synchronous `require` at
first use**. This is the shape React Native's own docs give, and because there is no Suspense in it, none of the
three problems with `React.lazy` apply:

```tsx
let Scanner: ComponentType<ScannerProps> | null = null;

const openScanner = () => {
  Scanner ??= require("@/components/scanner").default;
  setScanning(true);
};
```

Expensify's context menu is the worked example of the payoff: invisible on load, but its import chain reached a
17,000-line utility module, and every module in that chain evaluated at startup because module loading is
recursive. Deferring it moved their P90 from 4755ms to 3976ms.

Two things this asks of you. The `require` is not typed, so annotate what you assign it to. And the module must
be genuinely side-effect free at import, because you are changing when its top level runs — if it registers a
polyfill, a locale, or a native handler, deferring it moves that registration too.

## Freezing and prefetching are not lazy loading

Both come up in this conversation and neither helps a cold start.

**`freezeOnBlur` and `enableFreeze()`** stop an unfocused screen from re-rendering while keeping it mounted,
with its state and native views. The implementation deliberately allows one full render before it freezes, so
it cannot remove mount cost — and a screen that never rendered at launch had no cost to remove. Freezing is for
re-render churn on screens the user has already visited, which is why the template turns it on.

**`<Link prefetch>` and `router.prefetch()`** render the target screen off-screen so the next navigation is
instant, which is eager by construction: it mounts the target and runs its effects. `<Link prefetch>` fires from
a layout effect during the first commit, so putting one on a launch screen moves that screen's evaluation _onto_
startup. Use it in response to something the user did. A prefetched screen also cannot use the imperative
`router` API or `setOptions` until it is actually navigated to.

## There is no second bundle

Splitting the bundle is not an option on native, and reaching for it is the most common wrong turn here.
`expo export` and the `export:embed` step that Xcode and EAS Build run both disable chunk splitting for native
outright — chunking exists for web. Async routes would change that and are web-only in production. RAM bundles
are gone, removed in React Native 0.75 and never compatible with Hermes. Real native chunks need a different
bundler, which means replacing Metro and giving up `expo export`, expo-router and EAS Update.

Hermes removes most of the motivation anyway: a release build ships bytecode that is memory-mapped, so bytecode
that never executes is never paged in, and there is **no parse cost to defer**. Hermes' own tech lead puts it
plainly — there is no parsing, because everything is already compiled. Anything claiming lazy loading saves parse
time on native is describing the pre-Hermes engine.

Solve size by shipping less. Solve startup by evaluating less.

## Proving it moved

The number that responds to this work is **bundle evaluation time** — how long the JavaScript takes to run
before the first render, not how large it is:

```ts
performance.rnStartupTiming; // executeJavaScriptBundleEntryPointStart / …End
```

To see _which_ modules evaluated rather than how long they took, ask Metro's registry, which this project
patches so it is available in release builds too:

```ts
const evaluated = [...global.__r.getModules()].filter(([, m]) => m.isInitialized).length;
```

Read it at first render, again after navigating, and the difference is what you actually deferred. This is not a
documented Expo technique, so treat it as a probe rather than a number to report.

Expo Atlas is worth opening for the import graph — it is how you find the layout import you did not know about —
but it shows what shipped, never what evaluated. Everything else is [`profiling.md`](profiling.md).

## Going deeper

- Optimizing JavaScript loading — <https://reactnative.dev/docs/optimizing-javascript-loading>
- Native tabs, and their lazy-loading section — <https://docs.expo.dev/router/advanced/native-tabs/>
- Metro's module API and `import()` — <https://metrobundler.dev/docs/module-api/>
- `React.lazy` and `Suspense` throttling — <https://react.dev/reference/react/Suspense>
- Async routes, and why they are web-only in production — <https://docs.expo.dev/router/web/async-routes/>
- Tree shaking and inline requires — <https://docs.expo.dev/guides/tree-shaking/>
- Startup metrics and their targets — <https://docs.expo.dev/eas/observe/reference/metrics/>
- Prefetching a route — <https://docs.expo.dev/router/basics/navigation/>
- Hermes — <https://reactnative.dev/docs/hermes>
