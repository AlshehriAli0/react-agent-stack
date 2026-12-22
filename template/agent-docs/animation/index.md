# Animate a shared value on the UI thread, and animate transform or opacity

Showing or hiding something that needs no motion of its own? None of this applies.

**Open one of these too when it applies** — if nothing continuous drives the motion and the thing simply
appears, leaves or reflows, the second row is the whole answer:

| Also read                                                | When                                                                                                                   |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| [`animation/gestures.md`](gestures.md)                   | a drag, a swipe, a pinch, a pull, a sheet the user moves, or a gesture fighting with a scroll                          |
| [`animation/layout-animations.md`](layout-animations.md) | something appearing or disappearing, a row being added or removed, a list reordering, a stagger, or an expanding panel |

## Contents

- [The shape](#the-shape)
- [What to animate](#what-to-animate)
- [Choosing the motion](#choosing-the-motion)
- [Worklets](#worklets)
- [Deriving, reacting, and every frame](#deriving-reacting-and-every-frame)
- [Scroll](#scroll)
- [Measuring and colour](#measuring-and-colour)
- [Press feedback](#press-feedback)
- [Between screens](#between-screens)
- [Reduced motion](#reduced-motion)
- [Checking it](#checking-it)
- [Going deeper](#going-deeper)

## The shape

```tsx
const pressed = useSharedValue(0);

const animatedStyle = useAnimatedStyle(() => ({
  transform: [{ scale: interpolate(pressed.get(), [0, 1], [1, 0.96], Extrapolation.CLAMP) }],
}));

return <Animated.View style={[styles.card, animatedStyle]} />;
```

The shared value holds the state (`pressed`, `progress`, `isOpen`), and `useAnimatedStyle` derives the look
(`scale`, `opacity`, `translateY`): a second visual effect on a `pressed` value is one more `interpolate`,
while a second one on a `scale` value means starting over. Keep the static half in the stylesheet and pass an
array, because a constant in the `useAnimatedStyle` body is work redone every frame.

## What to animate

`transform` and `opacity` skip the layout pass, and a card that lifts animates `boxShadow`. The lint rule for
both reads `useAnimatedStyle` and `useAnimatedProps` only, so in a
[CSS transition](layout-animations.md#css-animations-and-transitions) they are yours to hold.

## Choosing the motion

`withSpring` takes **either** `{ duration, dampingRatio, clamp }` **or** `{ stiffness, damping }` (mixing
them is a type error); `mass`, `velocity` and `overshootClamping` belong to both. Reach for the first.
`duration` is _perceptual_: the spring keeps moving for roughly 1.5× that before it rests. The v4 defaults
are not the v3 numbers (`damping: 120`, `stiffness: 900`, `mass: 4`), so spread
`GentleSpringConfigWithDuration`, `SnappySpringConfigWithDuration` (clamped, never overshoots) or
`WigglySpringConfigWithDuration` instead of inventing your own. A spring that must not pass a boundary is
`withClamp({ min, max }, withSpring(to))`.

Start from `dampingRatio: 1, duration: 400` for moving or repositioning something, `0.8, 400` for a rotation,
and `0.8, 300` for a drawer or a sheet. Bounce is earned by momentum: a card the user flicked should
overshoot, while a menu that appeared on tap, or anything that merely faded in, gets `dampingRatio: 1`.

`withRepeat(anim, 0)` repeats forever until `cancelAnimation(sv)`, so call that in a cleanup or it keeps
driving frames after the component is gone. It leaves the value where it stopped; `set` it if it must end
somewhere specific.

Three rules decide the rest. **Respond on press, not on release**: a highlight on touch-up feels broken even
when it is fast. **Stay interruptible**: a spring re-targets from wherever the value currently is, which is
why springs beat curves for anything touchable, and input is never blocked during a transition. **Leave the
way you arrived**: a panel that slid in from the right dismisses to the right, and a popover grows out of its
trigger (`transformOrigin` on the button, not the centre). A haptic fires on the same frame as the thing it
marks, or it reads as two events.

## Worklets

**Every function on an animation path runs on the UI thread**, which keeps drawing while JavaScript is
blocked by a render, a request or a list measuring itself. One helper left on the JS runtime looks fine until
the app is busy, which is exactly when the animation is being watched.

Reanimated's own callbacks are already worklets: `useAnimatedStyle`, `useAnimatedScrollHandler`,
`useAnimatedReaction`, `useFrameCallback`, gesture callbacks, animation completion callbacks. A function you
wrote needs `"worklet"` as its first statement, and worklets are not hoisted, so one defined below its call
site is undefined there.

**What it captures.** Everything the worklet reads from the surrounding scope is copied to the UI runtime, so
a prop or a `useState` value read inside one is the value from the render that made that worklet. Pull
`theme.colors.accent` into a const rather than capturing `theme`, because the copy is the whole object, every
render.

**What it cannot.** The copy is not the original: reassigning a captured variable on either side leaves the
other on its old value, and each runtime has its own globals, so a module-level `let` mutated on the JS
thread is invisible on the UI thread. Anything that must reach React (a state setter, a navigation call, a
haptic) goes through `scheduleOnRN(fn, ...args)`. Shared values are the exception: the same object on both
threads, which is why state belongs in them.

**How a missing `"worklet"` shows up.** A plain function that a worklet captures is packed as a Remote
Function, so calling it from the UI thread throws `Tried to synchronously call a Remote Function`. That
message names the helper that still needs the directive. Add the directive: wrapping the call in
`scheduleOnRN` silences the error by moving the work back to the JS thread. What a thread hop costs:
[`performance/threads.md`](../performance/threads.md).

## Deriving, reacting, and every frame

`useDerivedValue` when the result is a _value_ (`useDerivedValue(() => 1 - progress.get())`, a read-only
shared value), including arithmetic two styles both need. `useAnimatedReaction` when the result is a _side
effect_ and nothing reads a return value:

```tsx
useAnimatedReaction(
  () => scrollY.get() > HEADER_HEIGHT,
  (isPast, wasPast) => {
    if (wasPast !== null && isPast !== wasPast) scheduleOnRN(setCollapsed, isPast);
  }
);
```

`wasPast` is `null` on the first call, so comparing without that check fires once at mount.

`useFrameCallback` is for motion with no target to animate towards: a physics step, an endless marquee.
Integrate against `frameInfo.timeSincePreviousFrame` (`null` on the first frame), because assuming 16ms runs
at double speed on a 120Hz screen. Pass `false` as the second argument to start paused and call the returned
`setActive(false)` when it is done: an active frame callback wakes the UI thread every frame whether or not
anything moved.

## Scroll

```tsx
const onScroll = useAnimatedScrollHandler({
  onScroll: e => {
    scrollY.set(e.contentOffset.y);
  },
});
```

On an `Animated.ScrollView` this writes the offset on the UI thread with no re-render.
`useScrollOffset(ref)` does the same in one line when the offset is all you need; two handlers on one scroll
view need `useComposedEventHandler([a, b])`, because a second `onScroll` replaces the first.

## Measuring and colour

`useAnimatedRef` plus `measure` gives position and size synchronously inside a worklet, which is how a popover
sizes itself to its trigger with no render:

```tsx
const layout = measure(triggerRef);
if (layout === null) return;
height.set(withSpring(layout.height));
```

`measure` returns `null` when the view is not laid out or the ref is not attached, so the null branch is
required rather than defensive, and it only runs on the UI thread — reaching for it in an event handler means
`scheduleOnUI` first. `scrollTo(ref, x, y, animated)` and `dispatchCommand(ref, name, args)` drive a native
component from the same place. When React needs the number instead, `onLayout` is the answer —
[`native-ui.md`](../native-ui.md#measuring-a-view).

Colour interpolates too:

```tsx
const [from, to] = [colors.surface, colors.accent];

const animatedStyle = useAnimatedStyle(() => ({
  backgroundColor: interpolateColor(progress.get(), [0, 1], [from, to]),
}));
```

A fourth argument of `"LAB"` interpolates perceptually and `"HSV"` travels round the wheel; the default
`"RGB"` dips through mud between two saturated hues. A colour that only changes with the theme needs no
animation code; `useAnimatedTheme` from `react-native-unistyles/reanimated` is for the rare worklet that must
read the theme live.

## Press feedback

Press feedback is `Pressable` from `@/components/ui/pressable` (Gesture Handler's `Touchable` underneath): it
runs opacity, scale and underlay natively, while React Native's `Pressable` sends `onPressIn` / `onPressOut`
through JavaScript and arrives late whenever the app is busy.
[`animation/gestures.md`](gestures.md#press-feedback) has the props and the custom-animation case.

## Between screens

A shared element transition needs two things on **both** screens: the same `sharedTransitionTag` on an
`Animated` component, and a `SharedTransitionBoundary` around the screen that knows whether it is focused.
A tag with no boundary does nothing, silently.

```tsx
import { useIsFocused } from "expo-router";
import Animated, { SharedTransitionBoundary } from "react-native-reanimated";

const isFocused = useIsFocused();

<SharedTransitionBoundary isActive={isFocused}>
  <Animated.View sharedTransitionTag={`photo-${id}`} />
</SharedTransitionBoundary>;
```

The version that always works: give both screens the same `TurboImage` source so the detail image is already
in the data cache and paints on the first frame, then animate the rest of the screen in around it.

## Reduced motion

`useReducedMotion()` reports the setting **as it was when the app launched** and does not re-render when it
changes. Honour it for anything decorative (an entrance, a parallax, a pulse) and keep the motion that
communicates state, like a progress bar. Every animation and layout preset also takes the setting directly:
`withTiming(1, { reduceMotion: ReduceMotion.System })`, `FadeIn.reduceMotion(ReduceMotion.System)`, and
`<ReducedMotionConfig mode={ReduceMotion.System}>` for a whole subtree. Reduced motion is not the absence of
feedback: replace the slide with a cross-fade, drop the overshoot, keep the opacity change.

## Checking it

Check on a device before deciding an animation is done, since simulator performance is not real performance;
`<PerformanceMonitor />` renders the live JS and UI frame rates over the app.

Reanimated's `toHaveAnimatedStyle` arrives through `setUpTests()` and needs `jest.advanceTimersByTime`; the
runner here is `bun test`, so neither exists. Test the arithmetic instead: a worklet is an ordinary function
when called from the JS runtime, so export the projection, the snap point or the clamp from its own module
and assert on its return value.

## Going deeper

- Reanimated docs — <https://docs.swmansion.com/react-native-reanimated/>
- `withSpring` config — <https://docs.swmansion.com/react-native-reanimated/docs/animations/withSpring>
- Worklet closures — <https://docs.swmansion.com/react-native-worklets/docs/fundamentals/closures>
- `useAnimatedReaction` — <https://docs.swmansion.com/react-native-reanimated/docs/advanced/useAnimatedReaction>
- `useFrameCallback` — <https://docs.swmansion.com/react-native-reanimated/docs/advanced/useFrameCallback>
- `measure` — <https://docs.swmansion.com/react-native-reanimated/docs/advanced/measure>
- `interpolateColor` — <https://docs.swmansion.com/react-native-reanimated/docs/utilities/interpolateColor>
- Shared element transitions — <https://docs.swmansion.com/react-native-reanimated/docs/shared-element-transitions/overview>
- `useReducedMotion` — <https://docs.swmansion.com/react-native-reanimated/docs/device/useReducedMotion>
- Which properties are animatable, per platform — <https://docs.swmansion.com/react-native-reanimated/docs/guides/supported-properties>
- Gesture Handler — <https://docs.swmansion.com/react-native-gesture-handler/docs/>
