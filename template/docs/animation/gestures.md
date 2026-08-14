# Save the value on start, add the translation on update

Every drag, pinch and rotate is the same three lines: snapshot the value when the gesture begins, add the
gesture's delta while it moves, decide what happens when it ends. Skipping the snapshot is why a second drag
jumps back to where the first one started. Nothing under a finger? You are in the wrong file.

All of it runs on the UI thread, so it keeps tracking at 60fps through a completely blocked JS thread.

## Contents

- [The pattern](#the-pattern)
- [Press feedback](#press-feedback)
- [Pan](#pan)
- [Pinch and rotate](#pinch-and-rotate)
- [Ending a gesture](#ending-a-gesture)
- [Boundaries](#boundaries)
- [Composing gestures](#composing-gestures)
- [Gestures inside a scroll view](#gestures-inside-a-scroll-view)
- [The rest of the gestures](#the-rest-of-the-gestures)
- [Going deeper](#going-deeper)

## The pattern

```tsx
const offset = useSharedValue(0);
const start = useSharedValue(0);

const pan = Gesture.Pan()
  .onStart(() => {
    start.set(offset.get());
  })
  .onUpdate(e => {
    offset.set(start.get() + e.translationX);
  })
  .onEnd(() => {
    offset.set(withSpring(0));
  });
```

`e.translationX` is measured from where _this_ gesture began, not from zero. Assigning it directly works
perfectly the first time and jumps on the second, because the element is no longer at zero when the finger
lands. Adding it to the saved value is what keeps the thing glued to the point the user actually grabbed.

The callbacks are worklets: they read and write shared values, and they reach React only through
`scheduleOnRN`. `onBegin` fires the instant a finger touches, before the gesture is recognised — that is
where press feedback belongs. `onStart` fires once recognised, `onUpdate` on every movement, `onEnd` on
release, and `onFinalize` always, including on cancellation, so anything that must be undone belongs there
rather than in `onEnd`. Both take a second `success` argument, false when the gesture was cancelled.

## Press feedback

A tap that changes how something looks is a gesture, not a `Pressable`:

```tsx
const pressed = useSharedValue(0);

const tap = Gesture.Tap()
  .onBegin(() => {
    pressed.set(withTiming(1, { duration: 80 }));
  })
  .onFinalize(() => {
    pressed.set(withTiming(0, { duration: 120 }));
  })
  .onEnd(() => {
    scheduleOnRN(onPress);
  });
```

`onBegin` is the whole point: the scale starts on touch-down, before Gesture Handler has decided this is a
tap and not the start of a scroll. The release lives in `onFinalize` so the button also returns to rest when
the finger slides off or a parent scroll steals the gesture. `pressed` holds `0` or `1` and the style
interpolates it, so adding a shadow or a colour later is one more line rather than a second shared value.

## Pan

Two axes, two saved values:

```tsx
const pan = Gesture.Pan()
  .onStart(() => {
    startX.set(x.get());
    startY.set(y.get());
  })
  .onUpdate(e => {
    x.set(startX.get() + e.translationX);
    y.set(startY.get() + e.translationY);
  });
```

Two shared values and two springs rather than one on the diagonal distance: a single spring desynchronises
the moment the axes have different velocities.

`.onChange` hands you `changeX` / `changeY`, the delta since the previous frame, which is what you want when
the value is being accumulated by something else as well.

`activeOffsetX` / `activeOffsetY` set how far a finger must move before the pan takes over, and
`failOffsetX` / `failOffsetY` set when it gives up. These are what make a horizontal swipe on a row coexist
with a vertical scroll: fail the pan on vertical movement and the list keeps the gesture.
`.activateAfterLongPress(ms)` is the drag-to-reorder variant — the row only starts moving after a hold.

## Pinch and rotate

Same shape, multiplicative rather than additive:

```tsx
const pinch = Gesture.Pinch()
  .onStart(() => {
    savedScale.set(scale.get());
  })
  .onUpdate(e => {
    scale.set(savedScale.get() * e.scale);
  })
  .onEnd(() => {
    if (scale.get() < 1) scale.set(withSpring(1));
  });
```

`e.scale` is relative to the start of the gesture, so it multiplies the saved value. Clamping on `onEnd`
rather than during `onUpdate` gives the rubber-band feel — the user can over-zoom, and it springs back.

`e.focalX` / `e.focalY` are where the pinch is centred, which is what you need to zoom toward the fingers
rather than the middle of the image.

## Ending a gesture

Decide on velocity as well as distance. Velocities are in points per second, so a short fast flick clears a
threshold a long slow drag never reaches:

```tsx
.onEnd(e => {
  const shouldDismiss = Math.abs(translateX.get()) > THRESHOLD || Math.abs(e.velocityX) > 800;

  if (shouldDismiss) {
    const direction = translateX.get() > 0 ? 1 : -1;
    translateX.set(withTiming(direction * SCREEN_WIDTH, { duration: 200 }, finished => {
      if (finished) scheduleOnRN(onDismiss);
    }));
    return;
  }

  translateX.set(withSpring(0));
})
```

The completion callback is a worklet too, and its `finished` argument is false when the animation was
interrupted — dismissing on an interrupted animation is how something disappears while the user is trying to
pull it back. The function handed to `scheduleOnRN` has to be defined outside the worklet; one declared
inside cannot be sent across.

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

Then hand the velocity to the animation that finishes the job — `withSpring(target, { velocity })` or
`withDecay` — so the motion continues at the speed the finger had instead of restarting from a standstill.

## Boundaries

`withDecay` continues at the finger's velocity, which is what makes a release feel like a throw:

```tsx
.onEnd(e => {
  offset.set(withDecay({ velocity: e.velocityX, clamp: [-MAX, 0], rubberBandEffect: true }));
})
```

`clamp` is a `[min, max]` tuple and on its own stops the motion dead at the boundary. `rubberBandEffect: true`
— which the type requires `clamp` alongside, and which takes an optional `rubberBandFactor`, default `0.6` —
is what gives the resistance and bounce back. A hard stop reads as frozen; the resistance reads as "there is
nothing more here".

## Composing gestures

```tsx
const gesture = Gesture.Simultaneous(pinch, pan);
```

`Simultaneous` runs both at once — pinch and pan on the same photo. `Race` takes whichever recognises first
— a tap or a long press. `Exclusive` prefers the first that can, falling back — a double tap, else a single
tap.

For a tap and a long press on the same element, `Exclusive(longPress, tap)`, so the tap does not fire on the
way to the long press. Pay that cost only where a double tap genuinely exists: disambiguation delays every
single tap on the element.

## Gestures inside a scroll view

A gesture on a row competes with the scroll. `blocksExternalGesture` and `simultaneousWithExternalGesture`,
given a ref to the scrollable, say which wins; `requireExternalGestureToFail` is the same relation reversed.

The simpler answer usually works: constrain the row's pan to one axis with `activeOffsetX` and
`failOffsetY`, and the scroll keeps everything vertical.

## The rest of the gestures

`Gesture.Tap()`, `LongPress()`, `Fling()`, `Rotation()`, `Hover()`, `Manual()`, and `Native()` for wrapping a
native scrollable. Every one takes `.enabled(bool)`, `.hitSlop(n)`, `.shouldCancelWhenOutside(bool)` and
`.withRef(ref)`; `Tap` adds `.numberOfTaps()`, `.maxDuration()` and `.maxDistance()`, which is the hysteresis
that lets a finger wander a few points and still count as a tap. `Gesture.ForceTouch()` is deprecated in
2.32 and slated for removal.

## Going deeper

- Gesture Handler — <https://docs.swmansion.com/react-native-gesture-handler/docs/>
- Pan gesture properties — <https://docs.swmansion.com/react-native-gesture-handler/docs/gestures/use-pan-gesture>
- Tap gesture properties — <https://docs.swmansion.com/react-native-gesture-handler/docs/gestures/use-tap-gesture>
- Composing gestures — <https://docs.swmansion.com/react-native-gesture-handler/docs/composition/overview>
- `withDecay` — <https://docs.swmansion.com/react-native-reanimated/docs/animations/withDecay>
- `scheduleOnRN` — <https://docs.swmansion.com/react-native-worklets/docs/threading/scheduleOnRN>
