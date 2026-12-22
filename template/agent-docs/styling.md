# Every style value comes from the theme, and every conditional is a function

Styles are `StyleSheet.create(theme => ...)` from `react-native-unistyles`, and every number and colour in
them is a token from `unistyles.ts`. **Stop reading if you are only arranging components that already
exist** — this file starts mattering at your first `style`. A stylesheet is a function of the theme, so it
re-runs in C++ when the theme changes with no re-render, which is why a palette swap is one file and why
dark mode needs no wiring.

## Contents

- [Tokens](#tokens)
- [Conditional styles](#conditional-styles)
- [Variants](#variants)
- [Breakpoints](#breakpoints)
- [The runtime](#the-runtime)
- [Spacing and surfaces](#spacing-and-surfaces)
- [Theme values outside the style prop](#theme-values-outside-the-style-prop)
- [Third-party components](#third-party-components)
- [Dark mode](#dark-mode)
- [Right-to-left](#right-to-left)
- [Text](#text)
- [Going deeper](#going-deeper)

## Tokens

`unistyles.ts` holds `space`, `radius`, `curve`, `text` and `colors`. A style that wants a value the theme
does not have is a reason to add the token, not to write the number — including a genuine one-off, because
a bare number is the thing that gets copied to the next screen and then cannot be found again. Every token
object there is `as const`, so hovering `theme.space.md` shows `12` rather than `number`; inside
`StyleSheet.create` the same cast breaks variants, and the linter enforces both directions.

## Conditional styles

A style that depends on a value is a function in the stylesheet, not a ternary in the `style` prop:

```tsx
const styles = StyleSheet.create(theme => ({
  chip: (active: boolean) => ({
    backgroundColor: active ? theme.colors.accent : theme.colors.surface,
    borderColor: active ? theme.colors.accent : theme.colors.border,
  }),
}));

<Pressable style={styles.chip(isActive)} />;
```

Arguments cross into C++, so they have to be serializable — a boolean, a number, a string, not a component or
a callback. Composing two _unconditional_ styles with an array is fine, and it is also how a Reanimated style
is combined: `[styles.card, animatedStyle]`.

## Variants

Variants are for a fixed set of named appearances that a component exposes as props:

```tsx
const styles = StyleSheet.create(theme => ({
  button: {
    paddingHorizontal: theme.space.lg,
    variants: {
      size: { sm: { paddingVertical: theme.space.xs }, lg: { paddingVertical: theme.space.md } },
      tone: {
        accent: { backgroundColor: theme.colors.accent },
        surface: { backgroundColor: theme.colors.surface },
      },
    },
    compoundVariants: [{ size: "lg", tone: "accent", styles: { borderWidth: 2 } }],
  },
}));
```

`const variantStyles = styles.useVariants({ size, tone })` returns the styles with those variants applied; read
from what it returns, because `styles` itself ignores variants, defaults included.
`UnistylesVariants<typeof styles>` extracts `{ size?: "sm" | "lg"; tone?: ... }` so the component's props and
its stylesheet cannot drift apart. A branch keyed `true`/`false` makes a boolean variant, and a branch named
`default` is what applies when the prop is undefined. In a list row use a dynamic function instead: every row
that calls `useVariants` carries its own variant state, and a thousand rows is a thousand copies.

## Breakpoints

Breakpoints (`xs` through `xl`, defined in `unistyles.ts`) take an object per property —
`padding: { xs: theme.space.md, lg: theme.space.xl }` — and `xs: 0` has to exist, because it is the base
every other breakpoint cascades from. For a property that itself takes an object, the breakpoints go one
level deeper: `transform: [{ translateX: { xs: 0, lg: 40 } }]`.
`portrait` and `landscape` type-check as breakpoint keys and are dead here: the parser only falls back to
them when a project has registered no breakpoints of its own, and this one registers five. Branch on
`rt.isPortrait` instead. For a range that does not line up with a named breakpoint, `mq.only.width(320, 768)`
and `mq.width(768).and.height(500)` produce one-off keys; `mq.width(768)` alone is not one, because the
symbol only exists after `.and.height(...)`, so width-only is `mq.only.width(768)`.

## The runtime

A second argument gives the stylesheet device state, still with no re-render:

```ts
const styles = StyleSheet.create((theme, rt) => ({
  screen: { paddingTop: rt.insets.top, paddingBottom: rt.insets.bottom },
  composer: (gap: number) => ({ paddingBottom: rt.insets.ime + gap }),
}));
```

`rt` carries `insets` (including `ime`, the keyboard height), `screen`, `isPortrait`, `isLandscape`,
`fontScale`, `pixelRatio`, `contentSizeCategory`, `rtl`, `breakpoint`, and `statusBar` and `navigationBar` as
`{ width, height }` sizes only — hiding a bar is `UnistylesRuntime.statusBar.setHidden(true)`, an action
rather than a style. Because `rt` updates in C++, `rt.insets.ime` moves a composer with the keyboard with no
state update and no animation code.

Anything a stylesheet reads at its top level or in a plain style object recomputes **every** style in it when
that value changes. A value that changes every frame, `ime` above all, is read inside a dynamic function —
`style={styles.composer(0)}` — so only the views that call it are recomputed.

Outside a stylesheet the same values are on `UnistylesRuntime` — `insets`, `screen`, `isPortrait`,
`fontScale`, `breakpoint`. It is an object rather than a hook, so it reads the value now and does not
subscribe, which makes it the right one for a measurement, an event handler or a one-off calculation. Reach
for `useUnistyles()` only when the component genuinely has to re-render as the value changes.

This is why the linter rejects `useSafeAreaInsets`, `useWindowDimensions` and `Dimensions`: the first two
re-render on every inset or rotation change, including each time the keyboard moves, and `Dimensions.get` is
a snapshot that is wrong after a rotation. All three are `rt` in a stylesheet or `UnistylesRuntime` outside
one.

## Spacing and surfaces

`gap` on the parent for space _between_ children, `padding` for space _inside_ a container. Splitting it that
way means one place decides the rhythm, instead of the same visual gap being padding here and margin there,
and the linter rejects margin for the same reason. A shadow is a `boxShadow` string, which both platforms
read and a designer can paste out of Figma. A gradient is `backgroundImage`, which takes a CSS
gradient string, so a themed one is a template literal:
`` `linear-gradient(to bottom, ${theme.colors.surface}, ${theme.colors.background})` ``. `linear-gradient`
and `radial-gradient` are the supported forms, and neither costs a view or a dependency.

## Theme values outside the style prop

Inside `StyleSheet.create` the theme is an argument. Outside it — an icon `color`, a `tintColor`, a string
you are interpolating — call `useUnistyles()` in the component that needs it. It returns `{ theme, rt }`,
subscribes to both, and re-renders, which is why it is the exception and not the default. Do not pass `theme`
down as a prop: it couples the child to the parent for a value the child can read directly, and it re-renders
the parent on every theme change.

## Third-party components

`metro.config.js` resolves every `react-native` import to Unistyles' own components, including imports
inside `node_modules`, and those are what the C++ side keeps updated. So a library that passes your `style`
straight through to a React Native view recolours with the theme on its own. Two things it does not reach,
and both render with the theme that was current when they mounted and then **keep that colour through an
appearance change**, with nothing warning:

- a library's own primitives, the ones it does not build from React Native's;
- `contentContainerStyle` on a library's scroll container. Measured on `KeyboardAwareScrollView`: after a
  switch to light, the content background stayed on the dark theme's colour.

The one that catches people is a screen background on a third-party scroll container —
`KeyboardAwareScrollView`, a bottom sheet, a pager. Everything inside is a real `View` and `Text`, so the
whole screen recolours and the background alone stays behind, which reads as a Unistyles bug and is not one.
A background belongs on a `View` wrapping the scroll view rather than in its `contentContainerStyle`: the
`View` is rewritten, it costs no wrapper component, and a page's colour should not be a property of its
scrolled content anyway.

`withUnistyles` is the fix, and it is also how a _prop_ gets a theme value — an icon's `color`, a
`placeholderTextColor` — which Unistyles never does by itself:

```tsx
const ThemedInput = withUnistyles(TextInput, theme => ({
  placeholderTextColor: theme.colors.textMuted,
  selectionColor: theme.colors.accent,
}));
```

The mapper takes the theme and the mini runtime as a second argument, and returns props, not styles: `style`
and `contentContainerStyle` are excluded from its return type because the wrapper already processes them.
Mapped props are defaults a caller can override, refs are forwarded, and one call site that needs different
values passes `uniProps`.
The mapper is optional: `withUnistyles(...)` with no second argument still subscribes to the theme,
which is all a component needs when the only themed thing about it is the `style` it is handed. That is what
`components/ui/text.tsx` does around the unified `Text` from `react-native-plain-text`. The package chooses
native plain text or RN text for nesting/children; the wrapper sets `deopt` for unsupported props and decoration styles.

Wrap third-party components only — React Native and `Animated.*` components are already handled, and
wrapping one adds a level of nesting everywhere it is used and fixes nothing.

## Dark mode

`StyleSheet.configure` sets `adaptiveThemes: true`, so the app follows the system appearance with no code.
Setting `initialTheme` as well is a type error, not an override. Anything a user can override goes through
`settings$.themeMode` and `use-theme-sync.ts`, which calls `UnistylesRuntime.setAdaptiveThemes(false)` before
`setTheme()` — in that order, because setting a theme while adaptive themes are on is ignored. The hook also
passes the choice to `Appearance.setColorScheme`, which is what the keyboard, alerts and menus follow, and the
root `Stack` sets `statusBarStyle` from `rt.themeName`; a nested navigator with its own value overrides it.
`UnistylesRuntime` also reads back `themeName`, `colorScheme`, `breakpoint`, `orientation` and
`contentSizeCategory`, and `setRootViewBackgroundColor` fixes the flash of the wrong colour behind a
transition.

`<ScopedTheme name="dark">` forces a theme for one subtree — a media viewer that is dark in both appearances.
`invertedAdaptive` and `reset` are the other two forms and exactly one of the three may be set. It applies at
mount, so a row rendered into a list later needs its own wrapper. Both themes must have identical shape: a
colour present in `light` and missing from `dark` is a type error at every use site, which is the point,
because the alternative is a blank screen in one appearance only.

## Right-to-left

`start` / `end`, `paddingStart`, and `textAlign` flip automatically. `flexDirection: "row"` does not reliably
flip, so branch it: `flexDirection: I18nManager.isRTL ? "row-reverse" : "row"`.
`translateX` needs manual negation, and a chevron needs `scaleX: I18nManager.isRTL ? -1 : 1`. Email and phone
inputs stay `writingDirection: "ltr"` in every locale. `I18nManager.isRTL` is fixed for the life of the
process — the app restarts when the language changes — so reading it directly in a stylesheet is safe, and
`rt.rtl` is the same value if you are already taking `rt`.

## Text

Type comes from `theme.text.<variant>` through the `Text` primitive, which also picks the fast native path
when the props allow it. Build hierarchy from weight and colour before reaching for a new size: three sizes
on one screen read as three unrelated things, where one size in two weights reads as one thing with emphasis.
Tracking is size-specific — large display text wants slightly negative `letterSpacing` because letters read
too far apart as they grow, body text wants none, so one value across the scale is wrong somewhere. Leading
moves the other way, tight on a heading and looser on a paragraph, which is why `theme.text` pairs a
`lineHeight` with every `fontSize` rather than leaving it to the platform default.

The system text size is an accessibility setting, and a layout that only works at the default is broken for
the people who changed it. `Text` caps growth at `maxFontSizeMultiplier={1.35}` so a heading cannot swallow a
screen; everything else has to stay free to grow, so a text container takes `minHeight` and padding, not a
fixed `height`. `rt.fontScale` and `rt.contentSizeCategory` read the setting in the stylesheet with no
re-render — use them to change a layout, because a row that becomes a column past a threshold survives the
largest setting where a smaller font only moves the clipping somewhere else. `StyleSheet.absoluteFill` and
`hairlineWidth` come off the Unistyles `StyleSheet` already; wrapping them in a `create` call adds nothing.

## Going deeper

The API surface is larger than this doc and moves between versions; the installed types settle any argument.

- Unistyles v3 — <https://www.unistyl.es/v3/start/introduction>
- Variants — <https://www.unistyl.es/v3/references/variants>
- Breakpoints and media queries — <https://www.unistyl.es/v3/references/media-queries>
- `UnistylesRuntime` — <https://www.unistyl.es/v3/references/unistyles-runtime>
- The mini runtime in a stylesheet — <https://www.unistyl.es/v3/references/mini-runtime>
- Third-party components (`withUnistyles`) — <https://www.unistyl.es/v3/references/with-unistyles>
- `ScopedTheme` — <https://www.unistyl.es/v3/references/scoped-theme>
- React Native style props — <https://reactnative.dev/docs/view-style-props>
- Typography — <https://developer.apple.com/design/human-interface-guidelines/typography>
