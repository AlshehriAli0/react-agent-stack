# Everything imported at startup runs at startup

Time-to-interactive is mostly bundle load plus whatever your modules do while being evaluated, so bundle size
and startup are one problem measured two ways. Almost all of the win is one dependency not added and one
screen not imported eagerly. Code splitting and `React.lazy` are [`lazy-loading.md`](lazy-loading.md).

If the slow thing happens after the app is already open, this is the wrong file — go back to
[`index.md`](index.md).

## Contents

- [Measuring the bundle](#measuring-the-bundle)
- [What Hermes already does](#what-hermes-already-does)
- [Module scope](#module-scope)
- [Inline requires](#inline-requires)
- [Barrels](#barrels)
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

Or run `EXPO_ATLAS=1 npx expo start` and open Expo Atlas for the module graph and what each dependency
contributes. Atlas is the more accurate of the two here; source-map-explorer loses some attribution to Metro's
source maps. Look for shapes rather than the total: one dependency far larger than expected, a locale data
file, an icon set shipped whole, a library included twice at two versions.

## What Hermes already does

Release builds ship Hermes bytecode, so there is no parse step at launch. On Android the JS bundle is stored
uncompressed by default, which lets Hermes memory-map it and page in only the bytecode that runs.
`enableBundleCompression` in `expo-build-properties` reverses that, trading a smaller install for a slower
launch because the whole bundle is decompressed before Hermes sees any of it. Leave it off.

None of that removes **evaluation**: every module reachable from the entry point still runs its top level on
every cold start. A smaller bundle helps download size, a smaller _startup path_ helps launch time, and they
are different levers.

## Module scope

The top level of a module runs when it is first imported, which for a module reachable from the entry point is
before the first frame. Hoisting something cheap, such as an `Intl.NumberFormat`, is fine. Compute lazily, on
first use, whatever is expensive and not needed every launch: a network call, a large table, a storage read, a
`new` that opens a resource.

Imports count too. A leaf route's module is deferred until you navigate to it, but a layout's is not
([`lazy-loading.md`](lazy-loading.md)). An import that eagerly touches a native module is the worst case,
because it also defeats that Turbo Module's lazy initialisation.

## Inline requires

Metro can rewrite a top-level `require` down to its first use, turning a module's top level from startup work
into first-use work. It is behind the largest published startup wins in React Native (Bluesky 14s to 9s on
mid-range Android, Shopify 17% off launch). Expo disables it by default and `metro.config.js` turns it on with
`getTransformOptions`: keep that line, and fix an import-order bug at the import. It has three consequences.

**A named import is deferred. A default import is not**: it compiles to an interop call at module scope.

```ts
import Screen from "./screen"; // eager, always
import { Screen } from "./screen"; // deferred to first use
```

Also eager regardless: a side-effect import, a decorator, and any value computed at module top level. So
`export default` on a heavy component is a small startup cost.

**Side-effect order is not guaranteed, and the guard against that is off.** Expo's advice is to run this only
with tree shaking, so a module with side effects stays where it was; tree shaking is behind two unstable flags
that both default to off. So a module whose whole job is a registration — a polyfill, a locale, an analytics
client, a native handler — can run later than whatever needed it, or never, if nothing references its
bindings. Import those for the side effect and they are left alone:

```ts
import "./register-thing";
```

**Keep native access inside a function.** Under Bundle Mode the same module graph is also evaluated on worklet
runtimes, where `TurboModuleRegistry` and `Platform` are not available, so reading either at the top level of
a module crashes at startup or quietly computes the wrong value.

## Barrels

Metro has no reliable tree shaking, so every module a barrel re-exports **ships** whether you use it or not.
Whether it also **runs** at startup depends on the re-export form, and the two read almost identically:

```ts
export { usePosts } from "./use-posts"; // deferred to first use
export * from "./use-posts"; // evaluated at startup
```

`export *` enumerates the module at top level and `export { default } from` needs an interop call there, so
both are eager. A named re-export lands inside a getter and is not.

Keep this project's barrels: each is a feature's `index.ts` re-exporting five files that are used together
anyway, and it keeps `import { usePosts } from "@/api/posts"` stable while the files behind it move. The cost
appears at scale — a barrel re-exporting forty components, or a third-party package whose root entry pulls its
whole surface. For those, import the deep path the library documents:

```ts
import { format } from "date-fns/format";
```

A Metro require-cycle warning, or hot reload that stops working reliably, means a barrel is part of a cycle.

## Polyfills

Hermes implements a good part of `Intl` natively — `Collator`, `getCanonicalLocales`, `supportedValuesOf`, and
partial `DateTimeFormat` and `NumberFormat`. It does not implement `Locale`, `PluralRules`,
`RelativeTimeFormat`, `DisplayNames`, `ListFormat`, or `Segmenter`. Partial support is per method, not per
constructor: `NumberFormat` existing does not mean `formatToParts` does.

A full formatjs polyfill set is over 400KB, most of it locale data. Ship only the polyfills for what the app
actually calls and Hermes lacks, with only the locales you support.

## Before adding a dependency

Check its size and what it drags in — <https://bundlephobia.com> or `npx bundle-phobia-cli <name>`. Those
measure JavaScript only; a native library's real cost shows up in the IPA or AAB. Then ask two questions:

**Does the platform already answer this?** For crypto, date formatting, media, navigation, secure storage or
haptics, the native implementation is smaller _and_ off the JS thread.

**Is it native?** Then it changes the fingerprint and needs a new build — [`../ship.md`](../ship.md).

## Images and assets

Bundled images ship in the binary at every resolution you provide; one full-screen photo at 3x is several
megabytes. On Android the AAB carries every `drawable-*` bucket and the Play Store delivers one. iOS ships
every `@2x` and `@3x` variant to every device unless the assets are routed into an asset catalog, which means
editing a native build phase this project does not keep. So on iOS, ship one asset at the size it is drawn, in
a modern format, and let anything large come from the network
([`../native-ui.md`](../native-ui.md#images)).

Download size is not bundle size: the binary also carries native code for every architecture and every native
dependency's libraries. Both stores report the real per-device figures once a build is uploaded.

## Android release builds

R8 minification and resource shrinking are on in `app.config.ts`. They run only for release builds, so a debug
APK's size says nothing. R8 cannot see a class reached only by reflection, so the failure is a crash that
exists only in the release build, naming a class you did not write. Add a keep rule through the same plugin:

```ts
["expo-build-properties", { android: { extraProguardRules: "-keep class com.example.Reflected { *; }" } }];
```

Add one rule at a time, for the class in the crash: a broad `-keep` on a whole package gives back the size R8
saved.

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
