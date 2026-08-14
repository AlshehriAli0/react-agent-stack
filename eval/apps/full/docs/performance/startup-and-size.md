# Everything imported at startup runs at startup

Time-to-interactive is mostly bundle load plus whatever your modules do while being evaluated. Both scale
with how much JavaScript ships and how much of it runs before the first screen, which makes bundle size and
startup the same problem measured two ways.

Almost all of the win is one dependency not added and one screen not imported eagerly. If the slow thing
happens after the app is already open, this is the wrong file — go back to [`index.md`](index.md).

## Contents

- [Measuring the bundle](#measuring-the-bundle)
- [What Hermes already does](#what-hermes-already-does)
- [Module scope](#module-scope)
- [Inline requires](#inline-requires)
- [Barrels](#barrels)
- [Platform-specific code](#platform-specific-code)
- [Splitting the bundle](#splitting-the-bundle)
- [Polyfills](#polyfills)
- [Before adding a dependency](#before-adding-a-dependency)
- [Images and assets](#images-and-assets)
- [Android release builds](#android-release-builds)
- [16 KB page alignment](#16-kb-page-alignment)
- [Going deeper](#going-deeper)

## Measuring the bundle

```
npx expo export --platform ios --source-maps
npx source-map-explorer <the bundle> --no-border-checks
```

Or interactively, `EXPO_ATLAS=1 npx expo start` and open Expo Atlas, which shows the module graph and what
each dependency contributes. Atlas is the more accurate of the two here; source-map-explorer loses some
attribution to Metro's source maps.

Record the number before you change anything: "the bundle got smaller" is not a result, "2.1MB to 1.6MB" is.
Then look for shapes rather than the total — one dependency far larger than expected, a locale data file, an
icon set shipped whole, a library included twice at two versions.

## What Hermes already does

Release builds ship Hermes bytecode, not JavaScript, so there is no parse step at launch. On Android the JS
bundle is stored uncompressed by default, which lets Hermes memory-map it and page in only the bytecode that
actually runs. `expo-build-properties` exposes `enableBundleCompression` to reverse that: it trades a smaller
install for a slower launch, because the whole bundle must be decompressed before Hermes sees any of it.
Leave it off.

What none of that removes is **evaluation**. Every module reachable from the entry point still runs its top
level on every cold start, bytecode or not. That is why a smaller bundle helps download size, and a smaller
_startup path_ helps launch time, and they are not the same lever.

## Module scope

Anything at the top level of a module runs when that module is first imported, and for a module reachable
from the entry point, that is before the first frame:

```ts
const formatter = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
```

That one is fine — hoisting a formatter is the right call, and it is cheap once. What is not fine is a
network call, a large computed table, a storage read, or a `new` on something that opens a resource.

If it is expensive and not every launch needs it, compute it lazily on first use.

The same logic applies to imports themselves. A leaf route's module is deferred until you navigate to it, but
a layout's is not, so anything a layout imports is evaluated at startup whether or not the user goes there —
[`lazy-loading.md`](lazy-loading.md) is the whole story. An import that eagerly touches a native module is the
worst case, because it also defeats the lazy initialisation of that Turbo Module.

## Inline requires

Metro can rewrite a top-level `require` down to its first use, which turns a module's top level from startup
work into first-use work. It is the transform behind the largest published startup wins in React Native:
Bluesky went 14s to 9s on mid-range Android, Shopify reported 17% off launch. Expo disables it by default.
**Bundle Mode turns it back on and you do not get a say** — `getBundleModeMetroConfig` in `metro.config.js`
overrides `getTransformOptions` to force `inlineRequires: true`, because compiling worklets in the bundler
needs it.

So you already have the win, and you already have its three consequences.

**A named export gets deferred. A default export does not.** A default import compiles to an interop call at
module scope and stays eager:

```ts
import Screen from "./screen"; // eager, always
import { Screen } from "./screen"; // deferred to first use
```

Also eager regardless: a side-effect import, a decorator, and any value computed at module top level. So
`export default` on a heavy component is a small startup cost.

**Side-effect order is not guaranteed, and the guard against that is off.** Expo's advice is to run this only
with tree shaking, so a module with side effects stays where it was; tree shaking is behind two unstable flags
that both default to off. Expo have had to exempt their own packages from the transform for exactly this
reason. So a module whose whole job is a registration — a polyfill, a locale, an analytics client, a native
handler — can run later than whatever needed it, or never, if nothing references its bindings. Import those
for the side effect and they are left alone:

```ts
import "./register-thing";
```

**Module scope must not touch a native module.** Under Bundle Mode the same module graph is also evaluated on
worklet runtimes, where `TurboModuleRegistry` and `Platform` are not available, so reading either at the top
level of a module crashes at startup or quietly computes the wrong value. Keep native access inside a
function.

## Barrels

Metro has no reliable tree shaking, so every module a barrel re-exports **ships** whether you use it or not.
Whether it also **runs** at startup depends on which re-export form the barrel used, and the two read almost
identically:

```ts
export { usePosts } from "./use-posts"; // deferred to first use
export * from "./use-posts"; // evaluated at startup
```

`export *` enumerates the module at top level and `export { default } from` needs an interop call there, so
both are eager. A named re-export lands inside a getter and is not. Size and startup are separate levers here,
and the barrel form only moves the second one.

That does **not** make barrels wrong here. The barrels in this project are small and local — a feature's
`index.ts` re-exporting five files that are used together anyway — and evaluating all five is what would
have happened regardless. Keep them; they are what makes `import { usePosts } from "@/api/posts"` stable
while the files behind it move.

The cost appears at scale: a barrel re-exporting forty components, or a third-party package whose root
entry pulls its whole surface. For those, import the deep path the library documents:

```ts
import format from "date-fns/format";
```

Two other symptoms point at a barrel: a Metro require-cycle warning, and hot reload that stops working
reliably. Both mean a barrel is part of a cycle.

## Platform-specific code

Metro strips the branch that cannot run, but only when it can see the check statically:

```ts
import { Platform } from "react-native";

if (Platform.OS === "ios") {
}
```

Import `Platform` directly from `react-native` for that to work. `import * as RN from "react-native"` and
then `RN.Platform.OS` reads identically and ships both branches to both platforms, because the optimiser
cannot follow the namespace.

## Splitting the bundle

There is no bundle splitting on native, and `React.lazy` around a screen buys nothing here because the screen
is already deferred. Both are [`lazy-loading.md`](lazy-loading.md). Solve size by shipping less, not by
shipping it in pieces.

## Polyfills

Hermes implements a good part of `Intl` natively — `Collator`, `getCanonicalLocales`, `supportedValuesOf`,
and partial `DateTimeFormat` and `NumberFormat`. It does not implement `Locale`, `PluralRules`,
`RelativeTimeFormat`, `DisplayNames`, `ListFormat`, or `Segmenter`.

A full formatjs polyfill set is over 400KB, most of it locale data. Check what the app actually calls, and
ship only the polyfills for the APIs Hermes is missing, with only the locales you support. Partial support
is per-method, not per-constructor: `NumberFormat` existing does not mean `formatToParts` does.

## Before adding a dependency

Check its size and what it drags in — <https://bundlephobia.com> or `npx bundle-phobia-cli <name>`. A 78KB
gzipped UI kit with twelve transitive dependencies is real money against a startup budget measured in
hundreds of milliseconds. Those tools measure JavaScript only; a native library's real cost shows up in the
IPA or AAB, not in the bundle.

Then ask three questions:

**Does the stack already answer this?** A second animation library, a second state library, or a second HTTP
client is cost with no upside.

**Does the platform already answer this?** Crypto, date formatting, media, navigation, secure storage,
haptics — the native implementation is smaller _and_ off the JS thread. A JavaScript reimplementation is
bundle weight and JS-thread time.

**Is it native?** A native dependency cannot ship as an update, changes the fingerprint, and forces a
rebuild. See [`../ship.md`](../ship.md).

## Images and assets

Bundled images ship in the binary at every resolution you provide. A photo used as a background at 3x is
several megabytes of app size for one screen.

Android splits by density automatically: the AAB carries every `drawable-*` bucket and the Play Store
delivers one. iOS does not — every `@2x` and `@3x` variant ships to every device unless the assets are
routed into an asset catalog, and configuring that means editing a native build phase, which this project
does not keep. So on iOS, ship one asset at the size it is actually drawn, in a modern format, and let
anything large come from the network.

Anything from the network goes through `TurboImage` at the size it will be drawn — see
[`../native-ui.md`](../native-ui.md).

Download size is not bundle size: the binary also carries native code for every architecture and every
native dependency's own libraries. Both stores report the real per-device figures once a build is uploaded,
and that is the number that decides whether someone with a full phone installs it.

## Android release builds

R8 minification and resource shrinking are already enabled in `app.config.ts`. They strip unused Java and
Kotlin code and unreferenced resources, and they only run for release builds, so a debug APK's size says
nothing.

R8 cannot see a class reached only by reflection, so the failure mode is a crash that exists only in the
release build, naming a class you did not write. The fix is a keep rule, added through the same plugin:

```ts
["expo-build-properties", { android: { extraProguardRules: "-keep class com.example.Reflected { *; }" } }];
```

Add rules one at a time and only for the class in the crash. A broad `-keep` on a whole package gives back
the size you enabled R8 for.

`minSdkVersion` is 26. Raising the floor drops support for older devices; lowering it costs compatibility
shims in every dependency.

## 16 KB page alignment

Google Play requires native libraries to be 16 KB page aligned. React Native's own binaries are; a
third-party native dependency that has not been rebuilt for it fails at **upload**, not at build time —
which means the discovery happens on release day.

Check before building a shipping feature on top of a new native dependency:

```
zipalign -c -P 16 -v 4 app-release.apk
```

Only 64-bit ABIs matter. A misaligned library has to be rebuilt by whoever publishes it; repackaging does
not fix it.

## Going deeper

- Analyzing bundles with Expo Atlas — <https://docs.expo.dev/guides/analyzing-bundles/>
- Hermes — <https://reactnative.dev/docs/hermes>
- `expo-build-properties` — <https://docs.expo.dev/versions/latest/sdk/build-properties/>
- Tree shaking in Expo — <https://docs.expo.dev/guides/tree-shaking/>
- Reducing Android app size — <https://developer.android.com/topic/performance/reduce-apk-size>
- 16 KB page sizes — <https://developer.android.com/guide/practices/page-sizes>
