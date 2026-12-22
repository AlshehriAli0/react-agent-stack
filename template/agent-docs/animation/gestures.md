# Save the value on activate, add the translation on update

Every drag, pinch and rotate snapshots the value on activate, applies the gesture's delta while it moves and
decides what happens at the end. Nothing under a finger? You are in the wrong file.

This is Gesture Handler 3: one hook per gesture, configured with an object, handed to a `GestureDetector`.

## Contents

- [The pattern](#the-pattern)
- [Callbacks run on the UI thread](#callbacks-run-on-the-ui-thread)
- [Press feedback](#press-feedback)
- [Pan](#pan)
- [Pinch and rotate](#pinch-and-rotate)
- [Ending a gesture](#ending-a-gesture)
- [Boundaries](#boundaries)
- [Composing gestures](#composing-gestures)
- [Gestures inside a scroll view](#gestures-inside-a-scroll-view)
- [Rows that move, text and SVG](#rows-that-move-text-and-svg)
- [The rest of the gestures](#the-rest-of-the-gestures)
- [Going deeper](#going-deeper)

## The pattern

```tsx
const offset = useSharedValue(0);
const start = useSharedValue(0);

const pan = usePanGesture({
  onActivate: () => {
    start.set(offset.get());
  },
  onUpdate: e => {
    offset.set(start.get() + e.translationX);
  },
  onDeactivate: () => {
    offset.set(withSpring(0));
  },
});

return (
  <GestureDetector gesture={pan}>
    <Animated.View style={animatedStyle} />
  </GestureDetector>
);
```

`e.translationX` is measured from where _this_ gesture began. Assigning it directly works the first time and
jumps on the second, because the element is no longer at zero when the finger lands; adding it to the saved
value keeps the thing glued to the point the user grabbed.

The callbacks come in two guaranteed pairs. `onBegin` fires the instant a finger touches, before the gesture
is recognised, and is always followed by `onFinalize`, cancelled or not. `onActivate` fires once recognised
and is always followed by `onDeactivate`. `onUpdate` runs on every movement in between. So feedback that
starts on touch belongs in `onBegin` and is undone in `onFinalize`; anything that only makes sense for a
recognised gesture belongs in the activate pair. The end events carry `e.canceled`, true when the gesture did
not finish, so "did it succeed" is `!e.canceled`.

A gesture object goes to one `GestureDetector`; two gestures on one view are composed first
([Composing gestures](#composing-gestures)).

## Callbacks run on the UI thread

Callbacks written inline in the config are turned into worklets by the Babel plugin. A callback declared
elsewhere and passed in by name needs its own `"worklet"` directive, or it runs on the JS thread and the drag
stutters whenever React is busy.

Inside a callback, read and write shared values. Calling a state setter, navigating or touching a native
module directly crashes; reach React with `scheduleOnRN(fn, ...args)` from `onDeactivate` or `onFinalize`,
not from `onUpdate`. [`performance/threads.md`](../performance/threads.md) covers values React needs while the
finger moves.

Configuration that changes, such as `enabled` or an offset, can be a shared value instead of a prop. Changing
it then costs no re-render, and the gesture reads the new value from the next touch.

## Press feedback

A plain tap with a pressed state is `Pressable` from `@/components/ui/pressable`, not a gesture. It runs the
feedback natively, with no worklet and no shared value:

```tsx
<Pressable onPress={onSave} activeOpacity={0.6} activeScale={0.97} animationDuration={{ in: 0, out: 150 }}>
  <Text>Save</Text>
</Pressable>
```

It also starts the feedback on touch-down without stealing the touch from a parent scroll, where React
Native's `Pressable` in a list highlights the row the moment a scroll starts. `underlayColor` and
`androidRipple` cover the other two platform looks.

Reach for a tap gesture only when the feedback is an animation `Touchable` cannot express. Then it is the same
pair as above, with the release in `onFinalize` so the element returns to rest when the finger slides off or
a parent scroll takes over:

```tsx
const pressed = useSharedValue(0);

const tap = useTapGesture({
  onBegin: () => {
    pressed.set(withTiming(1, { duration: 80 }));
  },
  onFinalize: e => {
    pressed.set(withTiming(0, { duration: 120 }));
    if (!e.canceled) scheduleOnRN(onPress);
  },
});
```

## Pan

Two axes, two saved values:

```tsx
const pan = usePanGesture({
  onActivate: () => {
    startX.set(x.get());
    startY.set(y.get());
  },
  onUpdate: e => {
    x.set(startX.get() + e.translationX);
    y.set(startY.get() + e.translationY);
  },
});
```

Two shared values and two springs rather than one on the diagonal distance: a single spring desynchronises
the moment the axes have different velocities.

The update event also carries `changeX` / `changeY`, the delta since the previous frame, which is what you
want when the value is being accumulated by something else as well.

`activeOffsetX` / `activeOffsetY` set how far a finger must move before the pan takes over, and
`failOffsetX` / `failOffsetY` set when it gives up. `activateAfterLongPress: ms` is the drag-to-reorder
variant: the row only starts moving after a hold.

## Pinch and rotate

Same shape, multiplicative rather than additive:

```tsx
const pinch = usePinchGesture({
  onActivate: () => {
    savedScale.set(scale.get());
  },
  onUpdate: e => {
    scale.set(savedScale.get() * e.scale);
  },
  onDeactivate: () => {
    if (scale.get() < 1) scale.set(withSpring(1));
  },
});
```

Clamping on release rather than during `onUpdate` gives the rubber-band feel: the user can over-zoom, and it
springs back.

`e.focalX` / `e.focalY` are where the pinch is centred, which is what you need to zoom toward the fingers
rather than the middle of the image. Read them after activation, and capture the pivot once in `onActivate`
into a shared value: a focal point that moves every frame makes the image swim. Pinch, rotate and pan
together compose into one transform.

## Ending a gesture

Decide on velocity as well as distance. Velocities are in points per second, so a short fast flick clears a
threshold a long slow drag never reaches:

```tsx
onDeactivate: e => {
  const shouldDismiss = Math.abs(translateX.get()) > THRESHOLD || Math.abs(e.velocityX) > 800;

  if (shouldDismiss) {
    const direction = translateX.get() > 0 ? 1 : -1;
    translateX.set(withTiming(direction * SCREEN_WIDTH, { duration: 200 }, finished => {
      if (finished) scheduleOnRN(onDismiss);
    }));
    return;
  }

  translateX.set(withSpring(0));
},
```

For snap points, do not pick the one nearest the release point. Project where the flick was going first, the
way scroll deceleration does, then snap to the target nearest _that_:

```tsx
function project(velocity: number) {
  "worklet";
  return (velocity / 1000) * (DECELERATION / (1 - DECELERATION));
}

const landing = translateY.get() + project(e.velocityY);
```

`DECELERATION` of `0.998` is the normal scroll feel and `0.99` is snappier. Without the projection a fast
flick that has only travelled forty points snaps back, which reads as the app ignoring the gesture.

Then hand the velocity to the animation that finishes the job, `withSpring(target, { velocity })` or
`withDecay`, so the motion continues at the finger's speed.

## Boundaries

`withDecay` makes a release feel like a throw:

```tsx
onDeactivate: e => {
  offset.set(withDecay({ velocity: e.velocityX, clamp: [-MAX, 0], rubberBandEffect: true }));
},
```

`clamp` is a `[min, max]` tuple and on its own stops the motion dead at the boundary.
`rubberBandEffect: true`, which requires `clamp` and takes an optional `rubberBandFactor` (default `0.6`),
adds the resistance and bounce back that say "there is nothing more here" instead of reading as frozen.

## Composing gestures

Gestures on the same view are combined with a hook, and the result goes to the detector:

```tsx
const gesture = useSimultaneousGestures(pinch, pan);
```

`useSimultaneousGestures` runs both at once: pinch and pan on the same photo. `useCompetingGestures` takes
whichever recognises first: a tap or a long press. `useExclusiveGestures` prefers the first that can, falling
back: a double tap, else a single tap.

For a tap and a long press on the same element, `useExclusiveGestures(longPress, tap)`, so the tap does not
fire on the way to the long press. Add a double tap only where one genuinely exists: disambiguation delays
every single tap on the element.

Gestures on _different_ views relate through their configs instead: `simultaneousWith`, `requireToFail` and
`block` each take another gesture object, or an array of them.

## Gestures inside a scroll view

A gesture on a row competes with the scroll. The scrollables Gesture Handler exports take the same relation
props as a gesture, `<ScrollView simultaneousWith={pan}>`, and a gesture can `block` or `requireToFail` the
scroll's own native gesture.

The simpler answer usually works: constrain the row's pan to one axis with `activeOffsetX` and `failOffsetY`,
so the pan fails on vertical movement and the scroll keeps it.

## Rows that move, text and SVG

In v3 `GestureDetector` is a real view, so moving it to another parent cancels its gesture. That breaks
exactly two things: rows a reorderable list re-parents while they are dragged, and gestures on a span of text
or an SVG shape, which cannot host a view. Both use `InterceptingGestureDetector` around the container and a
`VirtualGestureDetector` on each target, which attaches the gesture without a view of its own.

## The rest of the gestures

`useTapGesture`, `useLongPressGesture`, `useFlingGesture`, `useRotationGesture`, `useHoverGesture`,
`useManualGesture`, and `useNativeGesture` for wrapping a native scrollable.

## Going deeper

- Gesture Handler — <https://docs.swmansion.com/react-native-gesture-handler/docs/>
- Upgrading to 3 — <https://docs.swmansion.com/react-native-gesture-handler/docs/guides/upgrading-to-3>
- Callbacks and events — <https://docs.swmansion.com/react-native-gesture-handler/docs/fundamentals/callbacks-events>
- Reanimated interactions — <https://docs.swmansion.com/react-native-gesture-handler/docs/fundamentals/reanimated-interactions>
- Pan gesture properties — <https://docs.swmansion.com/react-native-gesture-handler/docs/gestures/use-pan-gesture>
- Composing gestures — <https://docs.swmansion.com/react-native-gesture-handler/docs/composition/overview>
- `Touchable` — <https://docs.swmansion.com/react-native-gesture-handler/docs/components/touchable>
- `withDecay` — <https://docs.swmansion.com/react-native-reanimated/docs/animations/withDecay>
- `scheduleOnRN` — <https://docs.swmansion.com/react-native-worklets/docs/threading/scheduleOnRN>
