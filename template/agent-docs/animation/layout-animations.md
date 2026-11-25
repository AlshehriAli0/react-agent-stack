# Declare what entering and leaving look like; do not orchestrate it

A component that fades in on mount needs one prop — no shared value, no effect, no state — and the same is
true for a row leaving a list and for a card that moves because the card above it was deleted. Driving the
motion yourself with a gesture or a scroll? [`animation/index.md`](index.md) is the file, not this one.

Reach for these when the motion is driven by something _appearing_, _disappearing_, or _moving_.

## Contents

- [Entering and exiting](#entering-and-exiting)
- [Modifiers](#modifiers)
- [Layout transitions](#layout-transitions)
- [Lists](#lists)
- [Keyframes](#keyframes)
- [Writing your own](#writing-your-own)
- [CSS animations and transitions](#css-animations-and-transitions)
- [When they do not fire](#when-they-do-not-fire)
- [Going deeper](#going-deeper)

## Entering and exiting

```tsx
<Animated.View entering={FadeIn} exiting={FadeOut}>
  <Card />
</Animated.View>
```

The presets cover almost everything. Four of them are whole names — `FadeIn`/`FadeOut`, `ZoomIn`/`ZoomOut`,
`BounceIn`/`BounceOut`, `PinwheelIn`/`PinwheelOut` — and the rest carry a direction in the name, because in
4.5 there is no bare `RotateIn`, `RollIn`, `StretchIn` or `LightSpeedIn` to import:

| Family     | What exists                                                                             |
| ---------- | --------------------------------------------------------------------------------------- |
| slide      | `SlideInLeft` / `Right` / `Up` / `Down` and the `SlideOut` pairs                        |
| fade       | `FadeIn` plus `FadeInUp` / `Down` / `Left` / `Right`, same for `FadeOut`                |
| zoom       | `ZoomIn` plus `ZoomInUp` / `Down` / `Left` / `Right` / `Rotate` / `EasyUp` / `EasyDown` |
| flip       | `FlipInEasyX` / `EasyY`, `FlipInXUp` / `XDown` / `YLeft` / `YRight`, same for `FlipOut` |
| stretch    | `StretchInX` / `StretchInY`, `StretchOutX` / `StretchOutY`                              |
| roll       | `RollInLeft` / `RollInRight`, `RollOutLeft` / `RollOutRight`                            |
| rotate     | `RotateInDownLeft` / `DownRight` / `UpLeft` / `UpRight`, same four for `RotateOut`      |
| lightspeed | `LightSpeedInLeft` / `InRight`, `LightSpeedOutLeft` / `OutRight`                        |

Pick the pair that mirrors: `SlideInRight` leaves with `SlideOutRight`, so the thing goes back where it came
from. A panel that enters from the side and exits downwards reads as two unrelated events.

`exiting` is the one you cannot build by hand without keeping the component mounted yourself. React removes
the element; Reanimated holds the native view long enough to animate it out and then drops it.

## Modifiers

Chain them:

```tsx
entering={FadeIn.duration(300).delay(80)}
entering={SlideInDown.springify().dampingRatio(0.8)}
```

`.duration(ms)`, `.delay(ms)`, `.easing(fn)`, `.springify(duration?)`, `.dampingRatio(n)`, `.damping(n)`,
`.stiffness(n)`, `.mass(n)`, `.overshootClamping(n)`, `.energyThreshold(n)`, `.rotate(deg)`,
`.reduceMotion(...)`, `.withCallback(finished => {})`.

`.springify()` converts a preset from a timing curve to a spring, which is what you want for anything the
user caused. `.duration()` on a spring becomes its perceived settle time rather than a hard stop, and
`.easing()` is ignored once `.springify()` is on. `.dampingRatio(n)` is the one to reach for — it matches the
`withSpring` config the rest of the app uses, so a preset and a hand-written spring can be tuned to the same
number.

`.reduceMotion(ReduceMotion.System)` makes the preset honour the accessibility setting.

`.randomDelay()` still works but is deprecated in 4.5; write `.delay(Math.random() * 200)` instead.

## Layout transitions

When a component's position or size changes because something else changed — a sibling removed, a list
filtered, text expanded — `layout` animates the difference:

```tsx
<Animated.View layout={LinearTransition.springify().dampingRatio(0.9)} />
```

`LinearTransition` moves and resizes together, and it is the only transition that takes spring modifiers —
the other five extend the base builder, which has `.duration`, `.delay`, `.withCallback` and `.reduceMotion`
and nothing else, so `CurvedTransition.springify()` is a type error rather than a slower spring.

`CurvedTransition` animates the axes on separate curves, with `.easingX()` / `.easingY()` / `.easingWidth()`
/ `.easingHeight()`, which reads better for a card moving diagonally. `SequencedTransition` moves then
resizes, and `.reverse()` swaps that order. `JumpingTransition` arcs the element up and over rather than
sliding it. `FadingTransition` crossfades between the two positions, which is the safe choice when the
content itself changed too. `EntryExitTransition.entering(X).exiting(Y)` runs an exit and an entrance instead
of interpolating.

This is the prop that makes a filtered list feel like the rows moved rather than like the screen was
replaced.

## Lists

Entering animations on rows inside a virtualized list fire whenever a row mounts — which, with recycling on,
is not the same as when the item is new. The result is rows animating in as the user scrolls back up.

Either accept that as the effect you wanted, or put the animation on something that mounts once: the list's
header, an empty state, a section that genuinely appears.

`layout` on a row is safer and usually the better effect: it animates reordering and removal, and it does
nothing while scrolling. `AnimatedLegendList` from `@legendapp/list/reanimated` takes
`itemLayoutAnimation={LinearTransition.duration(280)}` and applies it to every row container for you; the
same component's `sharedValues={{ scrollOffset }}` hands you the offset without a scroll handler.

For an ordered cascade on a small mounted set, pass an increasing `.delay(index * 40)` — bounded, because a
delay of 40 × 200 is a row that appears eight seconds later. For an unordered shimmer, a random delay over a
fixed window reads better and cannot run long.

## Keyframes

For an entrance a preset plus modifiers cannot express:

```tsx
const dropIn = new Keyframe({
  0: { opacity: 0, transform: [{ translateY: -40 }] },
  60: { opacity: 1, transform: [{ translateY: 8 }], easing: Easing.out(Easing.quad) },
  100: { transform: [{ translateY: 0 }] },
}).duration(400);
```

Keys are percentages of the duration. `0` is required and can be spelled `from`; `100` is optional and can be
spelled `to`, but you cannot pass both spellings of the same edge. Every property the animation touches has
to appear in keyframe `0`, or it throws when the animation is built. Each step's `easing` applies
to the segment leading into it, which is why the `0` frame is the one keyframe that rejects an `easing` key
— nothing leads into it.

## Writing your own

When the animation has to depend on where the element actually landed, `entering` and `exiting` also take a
worklet that returns `initialValues` and `animations`:

```tsx
function riseFromBelow(values: EntryAnimationsValues) {
  "worklet";
  return {
    initialValues: { opacity: 0, transform: [{ translateY: values.targetHeight }] },
    animations: { opacity: withTiming(1), transform: [{ translateY: withSpring(0) }] },
  };
}
```

An entering worklet receives `targetOriginX/Y`, `targetWidth`, `targetHeight`, `targetGlobalOriginX/Y`,
`targetBorderRadius`, `windowWidth` and `windowHeight`; an exiting one gets the same seven names with
`current`. A third key, `callback: finished => {}`, fires when it lands. A `layout` worklet gets both sets
and animates `originX`, `originY`, `width` and `height` directly.

## CSS animations and transitions

Reanimated v4 also accepts CSS-shaped animation properties directly in a style:

```tsx
<Animated.View
  style={{
    width: expanded ? 200 : 100,
    transitionProperty: "width",
    transitionDuration: "300ms",
  }}
/>
```

The value changes on a normal React render, and the transition animates it. This is the shortest way to
animate something driven by state rather than by a gesture. It also animates whatever property you name,
including layout properties, at a layout pass per frame — and because nothing here goes through
`useAnimatedStyle`, the [GPU-properties rule](index.md#what-to-animate) is on you rather than on the linter.
Name `transform` and `opacity` here for the same reason you name them there.

`animationName` with `from`/`to` or percentage keys, plus `animationDuration`, `animationIterationCount:
"infinite"` and `animationDirection: "alternate"`, covers looping and pulsing declaratively. A delayed
animation needs `animationFillMode: "backwards"`, or the element sits in its _final_ state during the delay
and then jumps back to the start — which is exactly wrong for a stagger.

## When they do not fire

**Exiting does not run** if the parent unmounted at the same time — there is no view left to animate. Keep
the parent mounted, or animate the parent instead.

**Entering runs on the first paint of a screen**, which usually looks like the whole screen flickering in
under a navigator that has already mounted it. `<LayoutAnimationConfig skipEntering>` around the subtree
suppresses that first pass and lets every later mount animate normally; `skipExiting` does the same for a
subtree being torn down.

**Nothing runs on a plain `View`.** These are props on `Animated.*` components only, and there is no error
if you put them elsewhere.

**Layout does not animate a change to `position: absolute` offsets** the way it animates flex layout. Animate
a transform instead.

## Going deeper

- Entering and exiting animations — <https://docs.swmansion.com/react-native-reanimated/docs/layout-animations/entering-exiting-animations>
- Layout transitions — <https://docs.swmansion.com/react-native-reanimated/docs/layout-animations/layout-transitions>
- List layout animations — <https://docs.swmansion.com/react-native-reanimated/docs/layout-animations/list-layout-animations>
- Custom animations — <https://docs.swmansion.com/react-native-reanimated/docs/layout-animations/custom-animations>
- Keyframes — <https://docs.swmansion.com/react-native-reanimated/docs/layout-animations/keyframe-animations>
- `LayoutAnimationConfig` — <https://docs.swmansion.com/react-native-reanimated/docs/layout-animations/layout-animation-config>
- CSS animations — <https://docs.swmansion.com/react-native-reanimated/docs/css-animations/overview>
- CSS transitions — <https://docs.swmansion.com/react-native-reanimated/docs/css-transitions/transition-property>
