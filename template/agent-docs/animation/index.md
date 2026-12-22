# Animate a shared value on the UI thread, and animate transform or opacity

Motion is Reanimated 4 with `react-native-worklets`: a shared value holds the _state_,
`useAnimatedStyle` derives the _look_, and both run on the UI thread, which is how an animation holds 60fps
while JavaScript is busy. Showing or hiding something that needs no motion of its own? None of this applies.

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
- [Mount, unmount, layout, and gestures](#mount-unmount-layout-and-gestures)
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

Use `.get()` and `.set()`; a lint rule explains why `.value` is not an option. The shared value holds the
state (`pressed`, `progress`, `isOpen`), not the look (`scale`, `opacity`, `translateY`) — a second visual
effect on a `pressed` value is one more `interpolate`, a second one on a `scale` value means starting over.
Keep the static half in the stylesheet and pass an array, because the `useAnimatedStyle` body re-runs every
frame and a constant in there is work done sixty times a second. `useAnimatedProps` is the same hook for a
non-style prop.

## What to animate

`transform` and `opacity` are handled by the GPU with no layout pass, and a lint rule keeps layout properties
out of `useAnimatedStyle`. What that rule cannot reach is the rest: a card that lifts animates `boxShadow`,
which works on both platforms, rather than `shadowOffset` / `shadowOpacity` / `shadowRadius` (iOS-only) or
`elevation` (Android-only), and a CSS transition names its own property with nothing watching —
[`animation/layout-animations.md`](layout-animations.md#css-animations-and-transitions).

## Choosing the motion

| You want                               | Use                                          |
| -------------------------------------- | -------------------------------------------- |
| a fixed, predictable transition        | `withTiming(to, { duration, easing })`       |
| something that feels physical          | `withSpring(to, { duration, dampingRatio })` |
| momentum after a fling                 | `withDecay({ velocity, clamp })`             |
| several steps in order                 | `withSequence(a, b, ...)`                    |
| a delayed start                        | `withDelay(ms, anim)`                        |
| a loop or a pulse                      | `withRepeat(anim, 0, true)`                  |
| a spring that must not pass a boundary | `withClamp({ min, max }, withSpring(to))`    |

`withSpring` takes **either** `{ duration, dampingRatio, clamp }` **or** `{ stiffness, damping }` — a
mutually exclusive union in the type, so mixing them is a type error, while `mass`, `velocity` and
`overshootClamping` belong to both. Reach for the first. `dampingRatio: 1` settles with no overshoot, below 1
bounces, and `duration` is _perceptual_ — the spring keeps moving for roughly 1.5× that before it rests. The
v3 numbers are not the v4 defaults, which are `damping: 120`, `stiffness: 900`, `mass: 4`; spread
`GentleSpringConfigWithDuration`, `SnappySpringConfigWithDuration` (clamped, never overshoots) or
`WigglySpringConfigWithDuration` instead of inventing your own.

Start from `dampingRatio: 1, duration: 400` for moving or repositioning something, `0.8, 400` for a rotation,
and `0.8, 300` for a drawer or a sheet; anything that merely faded in gets `dampingRatio: 1` and no bounce at
all. Bounce is earned by momentum — a card the user flicked should overshoot, a menu that appeared on tap
should not.

`withRepeat(anim, 0)` repeats forever, and `cancelAnimation(sv)` in a cleanup is what stops it — otherwise it
keeps driving frames after the component is gone. It leaves the value where it stopped, so a value that must
end somewhere specific needs a `set` after it.

Three rules decide the rest. **Respond on press, not on release**, because a button that highlights on touch-up
feels broken even when it is fast. **Stay interruptible**: a spring animates from wherever the value currently
is, so re-targeting mid-motion is continuous instead of a jump, which is why springs beat curves for anything
touchable and why input is never blocked during a transition. **Leave the way you arrived** — a panel that slid
in from the right dismisses to the right, and a popover grows out of its trigger, `transformOrigin` on the
button rather than the centre. A haptic fires on the same frame as the thing it marks, or it reads as two
events.

## Worklets

**Every function on an animation path runs on the UI thread, and one that does not is the defect.** The UI
thread keeps drawing while JavaScript is blocked by a render, a request or a list measuring itself, and that
gap is the entire reason motion is written this way. One helper left behind on the JS runtime hands all of it
back, and it will look fine until the moment the app is busy — which is exactly when the animation is being
watched.

A worklet runs on the UI thread. Reanimated's own callbacks already are ones — `useAnimatedStyle`,
`useAnimatedScrollHandler`, `useAnimatedReaction`, `useFrameCallback`, gesture callbacks, animation
completion callbacks. A function you wrote needs `"worklet"` as its first statement, and worklets are not
hoisted, so one defined below its call site is undefined there.

**What it captures.** Everything the worklet reads from the surrounding scope is copied to the UI runtime, so
a prop or a `useState` value read inside one is the value from the render that made that worklet. Pull
`theme.colors.accent` into a const rather than capturing `theme`, because the copy is the whole object, every
render.

**What it cannot.** The copy is not the original: reassigning a captured variable on either side leaves the
other on its old value, and each runtime has its own globals, so a module-level `let` mutated on the JS thread
is invisible on the UI thread. Anything that must reach React — a state setter, a navigation call, a haptic —
goes through `scheduleOnRN(fn, ...args)`, and `fn` has to be defined outside the worklet; one declared inside
cannot be sent. `scheduleOnUI` goes the other way, and a lint rule redirects the v3 spellings. Shared values
are the exception to all of it: the same object on both threads, which is why state belongs in them rather
than in a captured variable.

**How a missing `"worklet"` shows up.** A plain function that a worklet captures is packed as a Remote
Function, so calling it from the UI thread throws `Tried to synchronously call a Remote Function` instead of
quietly running somewhere slower. Read that message as the runtime naming the helper that still needs the
directive — the fix is the directive, never `scheduleOnRN` wrapped around it to make the error go away, which
buys silence by moving the work back to the thread you were avoiding.

## Deriving, reacting, and every frame

`useDerivedValue` when the result is a _value_: `useDerivedValue(() => 1 - progress.get())` returns a
read-only shared value that tracks its inputs automatically, and it is the right hook for arithmetic two
styles both need. `useAnimatedReaction` when the result is a _side effect_ and nothing reads a return value;
writing a derivation as a reaction leaves you two shared values to keep in sync instead of one. The reaction
receives the previous value, which is what makes a threshold fire once rather than every frame:

```tsx
useAnimatedReaction(
  () => scrollY.get() > HEADER_HEIGHT,
  (isPast, wasPast) => {
    if (wasPast !== null && isPast !== wasPast) scheduleOnRN(setCollapsed, isPast);
  }
);
```

`wasPast` is `null` on the first call, so comparing without that check fires once at mount.

`useFrameCallback` is for motion with no target to animate towards — a physics step, an endless marquee.
Integrate against `frameInfo.timeSincePreviousFrame`, because assuming 16ms runs at double speed on a 120Hz
screen, and that field is `null` on the first frame. Pass `false` as the second argument to start paused and
call the returned `setActive(false)` when it is done: an active frame callback wakes the UI thread sixty times
a second whether or not anything moved.

## Scroll

```tsx
const onScroll = useAnimatedScrollHandler({
  onScroll: e => {
    scrollY.set(e.contentOffset.y);
  },
});
```

On an `Animated.ScrollView` this writes the offset on the UI thread with no re-render, and a lint rule catches
the `useState` version. `useScrollOffset(ref)` does the same in one line when the offset is all you need; two
handlers on one scroll view need `useComposedEventHandler([a, b])`, because a second `onScroll` replaces the
first.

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

Colour interpolates too, as long as the endpoints leave the theme before the worklet:

```tsx
const [from, to] = [colors.surface, colors.accent];

const animatedStyle = useAnimatedStyle(() => ({
  backgroundColor: interpolateColor(progress.get(), [0, 1], [from, to]),
}));
```

The input range takes as many stops as the output range has colours, so `[0, 0.5, 1]` against three colours is
a gradient over time. A fourth argument of `"LAB"` interpolates perceptually and `"HSV"` travels round the
wheel; the default `"RGB"` dips through mud between two saturated hues. A colour that only changes with the
theme needs no animation code at all, and `useAnimatedTheme` from `react-native-unistyles/reanimated` is for
the rare worklet that must read the theme live.

## Mount, unmount, layout, and gestures

`entering`, `exiting` and `layout` are props on an `Animated.*` component, need no shared value, and are
cheaper to write than the equivalent one — [`animation/layout-animations.md`](layout-animations.md).

Press feedback is `Pressable` from `@/components/ui/pressable`, Gesture Handler's `Touchable` underneath. It
runs opacity, scale and underlay natively without touching the JS thread, while React Native's `Pressable` sends `onPressIn` / `onPressOut` through JavaScript
and arrives late whenever the app is doing anything. A gesture hook and `GestureDetector` take over the moment
something has to follow the finger. The root needs `GestureHandlerRootView`, which `src/app/_layout.tsx`
already has. Pan, pinch, swipe-to-dismiss, momentum and composition: [`animation/gestures.md`](gestures.md).
What may run inside a worklet, and what a thread hop costs: [`performance/threads.md`](../performance/threads.md).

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
changes. Honour it for anything decorative — an entrance, a parallax, a pulse — and keep the motion that
communicates state, like a progress bar. Every animation and layout preset also takes the setting directly:
`withTiming(1, { reduceMotion: ReduceMotion.System })`, `FadeIn.reduceMotion(ReduceMotion.System)`, and
`<ReducedMotionConfig mode={ReduceMotion.System}>` for a whole subtree. Reduced motion is not the absence of
feedback: replace the slide with a cross-fade, drop the overshoot, keep the opacity change.

## Checking it

Simulator performance is not real performance — check on a device before deciding an animation is done, and
`<PerformanceMonitor />` renders the live JS and UI frame rates over the app.

Reanimated ships `toHaveAnimatedStyle`, but it arrives through `setUpTests()` and needs
`jest.advanceTimersByTime`; the runner here is `bun test`, so neither exists. Test the arithmetic instead — a
worklet is an ordinary function when called from the JS runtime, so export the projection, the snap point or
the clamp from its own module and assert on its return value. That is the part that has bugs.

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
