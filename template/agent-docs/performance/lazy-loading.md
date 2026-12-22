# Screens here are already lazy. Layouts and native tabs are not.

expo-router hands a leaf route to the navigator as a thunk, so its module runs the first time you navigate to
it, not at launch. **Every `_layout.tsx` in the `app/` tree** and **every screen of a `NativeTabs`** get no
such treatment, and between them they are the whole startup cost. So the lever is a thin layout and a cheap
tab.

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

Discovering a route never evaluates it: `require.context` compiles to a map of enumerable getters and
expo-router only reads its keys. Each route becomes a node whose `loadRoute()` thunk is the `require` that
runs the module. Two of its call sites reach production:

- **Every `_layout.tsx`, unconditionally**, because resolving a layout has to read
  `export const unstable_settings` to work out the anchor. Nothing you write changes this, whether or not you
  export it: a layout for a route group nobody visits still runs on every cold start. Measured on a 22-file
  route tree in a production configuration: **5 of 5 layouts evaluated, 0 of 16 leaf routes.**
- **A leaf route, on first render.** Routes reach the navigator as `getComponent={() => …}` rather than
  `component={…}`, and that thunk is only called when the scene actually renders.

**expo-router vendors its own fork of React Navigation, and `@react-navigation/*` is not installed.** Import
from `expo-router/js-tabs`, `expo-router/drawer` or `expo-router/react-navigation`.

## The startup you are watching is probably dev-only

In development expo-router calls `loadRoute()` on every route, to warn you about one with no default export,
so under `expo start` every screen's module really does run at launch. That walk is behind
`process.env.NODE_ENV === 'development'` and is dead code in a release bundle. Dev also compiles lazily from
source, while a release build runs bytecode compiled ahead of time. So a dev startup number counts work and
parse cost that do not exist in production: measure a release build.

## Keep layouts thin

Every layout runs anyway, so a layout is the most expensive file in the project per line: it declares screens
and options, and imports only what declaring them needs. What quietly lands in one:

- A provider stack that imports the thing it provides, rather than the screens importing it.
- A barrel: `export * from "./heavy"` pulls the whole re-export graph for one name —
  [barrels](startup-and-size.md#barrels).
- Icons, illustrations, an animation or chart library, imported for a header.
- A store, an analytics client, or an i18n catalogue registered at module scope.

Moving a heavy import out of a layout and into the screen that uses it is the highest-value change available
here. Pushing it into a _deeper_ layout defers nothing, because every layout is evaluated.

## Native tabs all load at once

`NativeTabs` renders every tab when the navigator mounts, so every tab's module and its whole subtree evaluate
at launch. This is **not configurable**: the native tab bar needs each screen present to run its transitions.
For a tabbed app on this stack it is the largest startup cost there is, bigger than the layout one.

Defer inside a tab only when that tab is genuinely expensive; on a cheap one it is complexity with a flicker
attached. Expo's guidance gives two ways:

```tsx
const isFocused = useIsFocused();
if (!isFocused) return <ScreenSkeleton />;
```

That unmounts on every tab switch, so scroll position and form state go with it. To pay once instead:

```tsx
const [hasFocused, setHasFocused] = useState(false);
useFocusEffect(useCallback(() => setHasFocused(true), []));
```

Render the expensive content only once `hasFocused` is true, and it stays mounted afterwards.

The other navigators:

| Navigator                         | Unvisited screen's module                                                |
| --------------------------------- | ------------------------------------------------------------------------ |
| `Stack` (native stack)            | evaluated only if the route is in the initial state — normally just one  |
| `Tabs` (JS bottom tabs), `Drawer` | never evaluated; `lazy` defaults to `true`                               |
| `NativeTabs`                      | **always evaluated, every tab**                                          |
| `TopTabs` (material top tabs)     | **always evaluated** — `lazy` defaults to `false` to keep swiping smooth |

The native stack has no `lazy` option because it renders whatever is in its state. That is one route on a
normal launch, but an `unstable_settings` anchor or a deep link that restores a multi-entry stack evaluates
every route in it. For a slow first tap on JS tabs or the drawer, make the screen cheaper: `lazy: false`
trades a launch you measured for a tap you guessed at.

## Do not lazy-load a screen

The screen is already deferred, so `React.lazy` around it only adds a wait. Expensify measured it on their
Search tab: cold navigation went from 1324ms to 1699ms, **22% worse**, and they reverted it. Their lazy
`EmojiPicker`, Onfido and Firebase attempts all made startup worse too. The wait comes from React:

- **The fallback is held for up to 300ms.** React reveals suspended content at most once every 300ms, even
  when the module resolves synchronously, which on native it always does, so the screen animates in and sits
  blank. Not configurable in React 19.
- **`enableFreeze(true)` is on in the root layout.** Freezing throws a thenable that never resolves, so every
  screen already sits inside a suspended Suspense boundary, and a real boundary inside a frozen subtree is a
  known infinite-render-loop case, reported twice against `react-freeze` and still open.

**Deferring work moves it to a moment the user is waiting on you**, and a screen the user always opens is the
worst place to move it. Callstack's time-to-interactive guidance says to _preload_ expensive screens. React
and Metro maintainers do call dynamic `import()` and `React.lazy` "the safe and idiomatic way to defer loading
modules during initialization", and in general they are right; here the 300ms hold, the frozen tree and how
little Hermes leaves to win rule it out.

## Deferring one heavy thing

First check whether you already have it. Inline requires are on, so a **named** import referenced only inside
a function is already deferred — turning an `export default` into a named export can be the entire fix. The
consequences of that transform are under [inline requires](startup-and-size.md#inline-requires).

When that is not enough, and a subtree is genuinely expensive and usually never mounted — a QR scanner, a
media editor, a chart library behind a tab nobody taps, a debug panel — defer it with a **synchronous
`require` at first use**. It is the shape React Native's own docs give, and with no Suspense in it none of the
`React.lazy` problems apply:

```tsx
import type * as ScannerModule from "@/components/scanner";

let scanner: typeof ScannerModule | undefined;

const openScanner = () => {
  scanner ??= require("@/components/scanner");
  setScanning(true);
};
```

The `require` is not typed, so annotate what you assign it to; the type-only import is erased and loads
nothing. The module must be side-effect free at import, because you are changing when its top level runs: a
polyfill, locale or native handler it registers is deferred with it.

The payoff: Expensify's context menu was invisible on load, but its import chain reached a 17,000-line utility
module, and module loading is recursive. Deferring it moved their P90 from 4755ms to 3976ms.

## Freezing and prefetching are not lazy loading

Neither helps a cold start.

**`freezeOnBlur` and `enableFreeze()`** stop an unfocused screen from re-rendering while keeping it mounted,
with its state and native views. They allow one full render before freezing, so they cannot remove mount cost.
They are for re-render churn on screens the user has already visited, which is why the template turns freezing
on.

**`<Link prefetch>` and `router.prefetch()`** render the target screen off-screen so the next navigation is
instant: they mount the target and run its effects. `<Link prefetch>` fires from a layout effect during the
first commit, so on a launch screen it moves the target's evaluation _onto_ startup. Use it in response to
something the user did. A prefetched screen also cannot use the imperative `router` API or `setOptions` until
it is actually navigated to.

## There is no second bundle

Native has no bundle splitting. `expo export`, and the `export:embed` step that Xcode and EAS Build run,
disable chunk splitting for native outright; chunking exists for web, and async routes are web-only in
production. RAM bundles were removed in React Native 0.75 and were never compatible with Hermes. Real native
chunks need a different bundler, which means giving up `expo export`, expo-router and EAS Update.

Hermes removes most of the motivation anyway: bytecode is memory-mapped, so code that never executes is never
paged in, and there is **no parse cost to defer**. Anything claiming lazy loading saves parse time on native
is describing the pre-Hermes engine.

Solve size by shipping less. Solve startup by evaluating less.

## Proving it moved

The number that responds to this work is **bundle evaluation time** — how long the JavaScript takes to run
before the first render, not how large it is:

```ts
performance.rnStartupTiming; // executeJavaScriptBundleEntryPointStart / …End
```

Expo Atlas is how you find the layout import you did not know about, but it shows what shipped, never what
evaluated. Everything else is [`profiling.md`](profiling.md).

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
