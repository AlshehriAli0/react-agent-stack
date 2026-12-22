# Save the value on activate, add the translation on update

Every drag, pinch and rotate is the same three lines: snapshot the value when the gesture activates, add the
gesture's delta while it moves, decide what happens when it ends. Skipping the snapshot is why a second drag
jumps back to where the first one started. Nothing under a finger? You are in the wrong file.

This is Gesture Handler 3: one hook per gesture, configured with an object, handed to a `GestureDetector`.
The `Gesture.Pan()` builder chains are the version 2 API, still exported only for migration, and the linter
rejects them with the hook that replaces each one.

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

`e.translationX` is measured from where _this_ gesture began, not from zero. Assigning it directly works
perfectly the first time and jumps on the second, because the element is no longer at zero when the finger
lands. Adding it to the saved value is what keeps the thing glued to the point the user actually grabbed.

The callbacks come in two guaranteed pairs. `onBegin` fires the instant a finger touches, before the gesture is
recognised, and is always followed by `onFinalize`, cancelled or not. `onActivate` fires once recognised and is
always followed by `onDeactivate`. `onUpdate` runs on every movement in between. So: feedback that starts on
touch belongs in `onBegin` and is undone in `onFinalize`; anything that only makes sense for a recognised
gesture belongs in the activate pair. The end events carry `e.canceled`, true when the gesture did not finish,
so "did it succeed" is `!e.canceled`.

One gesture object goes to one `GestureDetector`. Two detectors cannot share it, and two gestures on one view
are composed first ([Composing gestures](#composing-gestures)).

## Callbacks run on the UI thread

Every callback is a worklet, so a drag keeps tracking at 60fps through a completely blocked JS thread. That
holds for callbacks written inline in the config: the Babel plugin turns those into worklets for you. A
callback declared somewhere else and passed in by name needs its own `"worklet"` directive, or it runs on
the JS thread and the drag stutters whenever React is busy.

Inside a callback you read and write shared values and nothing else. Calling a state setter, navigating or
touching a native module directly crashes, because none of those live on the UI thread; reach React with
`scheduleOnRN(fn, ...args)`, with `fn` defined outside the worklet. Do that from `onDeactivate` or
`onFinalize`, never from `onUpdate`: a cross-thread hop on every frame is the jank this whole setup exists to
avoid. A value React needs while the finger moves is a job for `useAnimatedReaction` with a threshold, not a
per-frame call. [`performance/threads.md`](../performance/threads.md) is the general version of this.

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

It also starts the feedback on touch-down without stealing the touch from a parent scroll, which is the
difference from React Native's `Pressable` inside a list: that one highlights the row the moment a scroll
starts. `underlayColor` and `androidRipple` cover the other two platform looks. Use the design system's own
pressable where one exists, since it already makes these choices.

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

`pressed` holds `0` or `1` and the style interpolates it, so adding a shadow or a colour later is one more
line rather than a second shared value.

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
`failOffsetX` / `failOffsetY` set when it gives up. These are what make a horizontal swipe on a row coexist
with a vertical scroll: fail the pan on vertical movement and the list keeps the gesture.
`activateAfterLongPress: ms` is the drag-to-reorder variant: the row only starts moving after a hold.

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

`e.scale` is relative to the start of the gesture, so it multiplies the saved value. Clamping on release
rather than during `onUpdate` gives the rubber-band feel: the user can over-zoom, and it springs back.

`e.focalX` / `e.focalY` are where the pinch is centred, which is what you need to zoom toward the fingers
rather than the middle of the image. Read them after activation, and capture the pivot once in `onActivate`
into a shared value: a focal point that moves every frame makes the image swim. Pinch, rotate and pan
together keep one transform, not three separate values each applied in their own order.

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

The completion callback is a worklet too, and its `finished` argument is false when the animation was
interrupted. Dismissing on an interrupted animation is how something disappears while the user is trying to
pull it back.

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
flick that has only travelled forty points snaps back, which reads as the app ignoring the gesture. Exported
from its own module, `project` is also the one piece of this worth a unit test.

Then hand the velocity to the animation that finishes the job, `withSpring(target, { velocity })` or
`withDecay`, so the motion continues at the speed the finger had instead of restarting from a standstill.

## Boundaries

`withDecay` continues at the finger's velocity, which is what makes a release feel like a throw:

```tsx
onDeactivate: e => {
  offset.set(withDecay({ velocity: e.velocityX, clamp: [-MAX, 0], rubberBandEffect: true }));
},
```

`clamp` is a `[min, max]` tuple and on its own stops the motion dead at the boundary. `rubberBandEffect: true`,
which the type requires `clamp` alongside and which takes an optional `rubberBandFactor` (default `0.6`), is
what gives the resistance and bounce back. A hard stop reads as frozen; the resistance reads as "there is
nothing more here".

## Composing gestures

Gestures on the same view are combined with a hook, and the result goes to the detector:

```tsx
const gesture = useSimultaneousGestures(pinch, pan);
```

`useSimultaneousGestures` runs both at once: pinch and pan on the same photo. `useCompetingGestures` takes
whichever recognises first: a tap or a long press. `useExclusiveGestures` prefers the first that can, falling
back: a double tap, else a single tap.

For a tap and a long press on the same element, `useExclusiveGestures(longPress, tap)`, so the tap does not
fire on the way to the long press. Pay that cost only where a double tap genuinely exists: disambiguation
delays every single tap on the element.

Gestures on _different_ views relate through their configs instead: `simultaneousWith`, `requireToFail` and
`block` each take another gesture object, or an array of them.

## Gestures inside a scroll view

A gesture on a row competes with the scroll. The scrollables Gesture Handler exports take the same relation
props as a gesture, `<ScrollView simultaneousWith={pan}>`, and a gesture can `block` or `requireToFail` the
scroll's own native gesture.

The simpler answer usually works: constrain the row's pan to one axis with `activeOffsetX` and
`failOffsetY`, and the scroll keeps everything vertical. A sheet or modal presented with `<Modal>` renders
outside the app's root view, so it needs its own `GestureHandlerRootView` or nothing inside it responds.

## Rows that move, text and SVG

In v3 `GestureDetector` is a real view, so moving it to another parent cancels its gesture. That breaks
exactly two things: rows a reorderable list re-parents while they are dragged, and gestures on a span of text
or an SVG shape, which cannot host a view. Both use `InterceptingGestureDetector` around the container and a
`VirtualGestureDetector` on each target, which attaches the gesture without a view of its own.

## The rest of the gestures

`useTapGesture`, `useLongPressGesture`, `useFlingGesture`, `useRotationGesture`, `useHoverGesture`,
`useManualGesture`, and `useNativeGesture` for wrapping a native scrollable. Every one takes `enabled`,
`hitSlop`, `shouldCancelWhenOutside` and `testID`; tap adds `numberOfTaps`, `maxDuration` and `maxDistance`,
which is the hysteresis that lets a finger wander a few points and still count as a tap. The force-touch
gesture has no v3 equivalent.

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
