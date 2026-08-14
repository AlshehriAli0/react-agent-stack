# Use the platform's own control before building one

An app feels native because it uses the system's navigation, menus, sheets and controls, not because someone
rebuilt them well. Each of those already has accessibility, keyboard handling, dynamic type, right-to-left
and the platform gestures, and a JavaScript reimplementation starts with none of it. **Stop reading if what
you are building has no platform equivalent** — only [Images](#images) and
[Measuring a view](#measuring-a-view) still apply to you.

## Contents

- [Navigation](#navigation)
- [Native controls](#native-controls)
- [Materials](#materials)
- [Sheets and modals](#sheets-and-modals)
- [Menus](#menus)
- [Images](#images)
- [Icons](#icons)
- [Safe areas and edge to edge](#safe-areas-and-edge-to-edge)
- [The keyboard](#the-keyboard)
- [Measuring a view](#measuring-a-view)
- [Fonts](#fonts)
- [Going deeper](#going-deeper)

## Navigation

`expo-router`, file-based, in `src/app/`. `Stack` is already the native stack — `UINavigationController` on
iOS, a Fragment on Android — so the transitions and the back-swipe are the system's. Configure the header
through `Stack.Screen` options rather than replacing it:

```tsx
<Stack.Screen
  options={{
    title: "Profile",
    headerLargeTitleEnabled: true,
    headerSearchBarOptions: { placeholder: "Search" },
  }}
/>
```

`headerLargeTitleEnabled` is the current name and `headerLargeTitle` is the deprecated one. A custom `header`
component gives up large titles, the search bar, the blur behind scrolled content, and the safe-area
handling, and those are most of what makes an iOS screen look like an iOS screen.

For tabs, `NativeTabs` from `expo-router/unstable-native-tabs`. It gets the real tab bar, scroll-to-top on a
second tap, and — on iOS — automatic content insets on the first `ScrollView` in each tab, so content clears
the translucent bar without a magic number; `disableAutomaticContentInsets` on `NativeTabs.Trigger` opts one
screen out when it manages its own. `Label`, `Icon` and `Badge` exist only under `NativeTabs.Trigger`, and
`Icon` needs both `sf` and `md` to render on both platforms. Name a tab for what is in it: "Library" and
"Progress" tell the user where they will land, "Home" and "More" describe nothing, and predictability is most
of what wayfinding is.

## Native controls

`@expo/ui` wraps real platform views — SwiftUI on iOS, Jetpack Compose on Android — and is where a picker,
switch, slider or date picker comes from. The bare `@expo/ui` specifier is the cross-platform set;
`@expo/ui/swift-ui` and `@expo/ui/jetpack-compose` are the per-platform sets with their own `modifiers`
subpaths. **Every tree from any of them has to be wrapped in `Host`.**

```tsx
<Host matchContents>
  <Picker selectedValue={sort} onValueChange={setSort}>
    <Picker.Item label="Recent" value="recent" />
    <Picker.Item label="Name" value="name" />
  </Picker>
</Host>
```

`matchContents` makes the host adopt the platform content's measured size in the React Native tree, and it is
read once at mount. Without it and without an explicit size the host lays out at zero and nothing appears. A
React Native child inside a platform tree goes in an `RNHostView`. The per-platform components take different
props — the SwiftUI picker is `selection` and `onSelectionChange` — so read the installed types when you drop
to a platform set. The tradeoff is worth naming: a native control looks right and behaves right, and it does
not take your theme tokens. Style around it, not through it; `seedColor` on `Host` is the one seam, tinting
a whole subtree from a single colour.

## Materials

`expo-glass-effect` provides the system material for chrome that sits over content and lets it show through:
`GlassView` with `glassEffectStyle` of `"regular"`, `"clear"` or `"none"`, and `GlassContainer` when several
glass elements should merge as they approach each other. The native module is Apple-only, so
`isLiquidGlassAvailable()` is false on Android and on older iOS and the fallback branch is required rather
than defensive. Weight carries hierarchy — heavier material separates structural regions, lighter material
draws attention to a control — and a light translucent surface stacked on another light one loses its text.
Where floating chrome meets content, fade the edge rather than drawing a hairline divider.

## Sheets and modals

The native form sheet first:
`<Stack.Screen options={{ presentation: "formSheet", sheetAllowedDetents: [0.5, 1] }} />`.
`sheetAllowedDetents` is either an ascending array of fractions or the string `"fitToContents"`, which sizes
the sheet to what is in it; Android reads at most three entries. React Native's `Modal` with
`presentationStyle="formSheet"` covers something outside the navigator, and `Alert.alert` covers a yes/no
question that needs no layout. All of them get swipe-to-dismiss, keyboard avoidance, and the correct
behaviour when a call banner appears. A modal that blocks pairs with a dimming scrim; a panel that runs
alongside the task uses translucency and offset instead, so the flow underneath stays readable. A JavaScript
bottom-sheet library is a last resort, for a sheet the platform genuinely cannot express.

## Menus

`ContextMenu` from `@expo/ui/swift-ui` for long-press — with `ContextMenu.Trigger`, `.Items` and an optional
`.Preview` — and `Menu` for a dropdown, with the Jetpack Compose equivalents on Android. Building one out of
an absolutely positioned `View` gives you something that does not dismiss on outside tap, does not read to a
screen reader, does not respect the safe area, and does not look like the OS.

## Images

A remote image is `TurboImage`, the default export of `react-native-turbo-image`. React Native's `Image` is
for a local `require`d asset and nothing else: it has no disk cache and no decode sizing, so a `uri` on it
re-downloads at full resolution on every cold start.

```tsx
import TurboImage from "react-native-turbo-image";

<TurboImage
  source={{ uri: user.avatarUrl }}
  resize={40}
  cachePolicy="dataCache"
  resizeMode="cover"
  indicator={{ color: "#FAFAFA", style: "medium" }}
  onFailure={onFailure}
  style={styles.avatar}
/>;
```

**`resize` is the width in points the image is actually drawn at, and choosing it is the part no rule can
check.** A small card thumbnail is `resize={20}`, a 40pt avatar is `resize={40}`, a larger avatar is
`resize={70}` or `resize={85}`, and a width the layout computes is `resize={decodeWidth}`. Too high and you
pay the full decode anyway; too low and the image is visibly soft. The linter demands `resize` and
`cachePolicy="dataCache"` on every `TurboImage` and explains each, so those two are handled and the number is
yours. `resizeMode` defaults to `"contain"`, so an avatar or a cover photo has to say `resizeMode="cover"` or
it letterboxes inside its own frame, `onFailure` carries the error, and bumping a `key` remounts the view,
which is how a failed load is retried. A `placeholder` takes exactly one of `blurhash`, `thumbhash` or
`memoryCacheKey` — passing two throws, and so does `showPlaceholderOnFailure` with no placeholder at all.

Prefetching a screen's images while the previous screen is still up removes the placeholder flash:
`TurboImage.prefetch(urls.map(uri => ({ uri })), "dataCache")`. It takes `Source` objects rather than URL
strings, and its second argument defaults to `"urlCache"` — a different cache from the one the components
read, so a prefetch that omits `"dataCache"` warms nothing.

Clearing both caches on sign-out and on an account switch is mandatory —
`await Promise.all([TurboImage.clearMemoryCache(), TurboImage.clearDiskCache()])`. The cache is keyed by URL,
so without that the next account on the device is served the previous user's avatars and photos out of a warm
cache. It is a privacy bug, not a slow screen.

## Icons

`SymbolView` from `expo-symbols` renders SF Symbols on iOS and Material symbols elsewhere, matching the
system weight and scale automatically. There are thousands, so check there before adding an icon font or an
SVG. A plain string `name` is an SF Symbol and renders nothing off iOS; the form that works on both is
`name={{ ios: "gear", android: "settings" }}`, and `fallback` renders whatever you pass when neither platform
has a symbol. Without one of those two, an Android build shows a gap where every icon was.

## Safe areas and edge to edge

`react-native-edge-to-edge` is installed, so content goes under the system bars and the app looks like a
modern Android app rather than one with grey letterboxes. On a scrolling screen,
`contentInsetAdjustmentBehavior="automatic"` lets the platform apply the insets — content scrolls behind the
status bar, the bar stays legible, and the inset updates itself when the keyboard or a toolbar appears. For a
fixed element, `rt.insets` inside the stylesheet is the version with no re-render
([`styling.md`](styling.md#the-runtime)), and `UnistylesRuntime.insets` reads the current value in a
component body without subscribing to it. The linter rejects `useSafeAreaInsets` for the difference: it is a
hook, so it re-renders the component every time an inset moves, and the keyboard moves one.
Spacing at the top or bottom of a scroll view that _changes_ — a toolbar appearing, a keyboard — belongs in
`contentInset` with a matching `scrollIndicatorInsets`, because that adjusts the scroll bounds instead of
relaying out the content.

## The keyboard

Native form sheets and native headers handle the keyboard themselves. Everything else — which component
moves out of its way, and why the one built into React Native is not among them — is
[`keyboard.md`](keyboard.md). Reanimated's `useAnimatedKeyboard` is deprecated in v4; a shared value driven
by a scroll or gesture is still fine, a `useState` per frame is not.

## Measuring a view

`onLayout` is the answer, and it keeps working when the view changes — `e.nativeEvent.layout` carries the
size. For a non-primitive measurement, compare inside the updater and return the previous object when nothing
changed, or every layout pass re-renders:
`setSize(prev => (prev?.width === width && prev?.height === height ? prev : { width, height }))`.
If the initial size is needed before paint, read `ref.current.getBoundingClientRect()` in `useLayoutEffect`
and keep `onLayout` for updates. When only an animation needs the number, `measure` on the UI thread avoids
the render entirely — [`animation/index.md`](animation/index.md#layout-and-colour).

## Fonts

Prefer the system font until a custom face has a reason: it already ships optical sizing, tracking tables and
every weight the platform draws its own controls with. A custom one is registered through the `expo-font`
config plugin in `app.config.ts` so it is embedded in the binary and available at the first frame — a config
change, so it needs a rebuild with `bun prebuild:ios` then `bun ios`.

## Going deeper

- Expo SDK index, one page per module — <https://docs.expo.dev/versions/latest/>
- `@expo/ui` — <https://docs.expo.dev/versions/latest/sdk/ui/>
- Expo Router — <https://docs.expo.dev/router/introduction/>
- Native tabs — <https://docs.expo.dev/router/advanced/native-tabs/>
- Native stack options, the full list — <https://reactnavigation.org/docs/native-stack-navigator>
- `TurboImage` props, methods and cache policies — <https://github.com/duguyihou/react-native-turbo-image>
- `expo-symbols` — <https://docs.expo.dev/versions/latest/sdk/symbols/>
- `expo-glass-effect` — <https://docs.expo.dev/versions/latest/sdk/glass-effect/>
- SF Symbols, to find a symbol name — <https://developer.apple.com/sf-symbols/>
- Apple Human Interface Guidelines — <https://developer.apple.com/design/human-interface-guidelines>
- Material Design 3 — <https://m3.material.io/>
