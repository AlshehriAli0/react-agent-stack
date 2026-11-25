# Keep the UI thread free and cross threads rarely

React renders on the JS thread. Animations, gesture callbacks and scroll handlers run as worklets on the UI
thread, which is also the thread that draws every frame. Two rules follow, and almost every worklet
performance bug breaks one of them: **work on the UI thread delays the frame**, and **every hop between
threads costs a copy**.

## Contents

- [What runs where](#what-runs-where)
- [Crossing threads](#crossing-threads)
- [Reuse the same worklet](#reuse-the-same-worklet)
- [Send values, not objects](#send-values-not-objects)
- [Ask for a result without blocking](#ask-for-a-result-without-blocking)
- [Repeating work belongs on its own runtime](#repeating-work-belongs-on-its-own-runtime)
- [Worker runtimes](#worker-runtimes)
- [Going deeper](#going-deeper)

## What runs where

| Runs on the UI thread                                                           | Runs on the JS thread                               |
| ------------------------------------------------------------------------------- | --------------------------------------------------- |
| `useAnimatedStyle`, `useDerivedValue`, `useAnimatedReaction`, gesture callbacks | component bodies, effects, event handlers, fetches  |
| `useAnimatedScrollHandler`, animation completion callbacks                      | state setters, navigation, most native module calls |
| anything marked `"worklet"` and scheduled with `scheduleOnUI`                   | everything else                                     |

The UI runtime's event loop is driven by rendering itself: a timer or `requestAnimationFrame` callback there
blocks the next native frame until it returns, and timers on it fire at most once a frame. A worklet that
takes 20ms costs a dropped frame however fast the JS thread is. Keep UI-thread work to reading and writing
shared values and the arithmetic between them; sorting, parsing and formatting happen on the JS thread or a
worker, and the UI thread gets the result.

## Crossing threads

A hop is `scheduleOnRN` (UI to JS), `scheduleOnUI` (JS to UI) or a shared value read from the other side. Each
one serialises its arguments and queues a job. That is cheap once and ruinous sixty times a second, so the
rule is: **cross on events, never per frame**.

- From a gesture or scroll handler, reach React in `onDeactivate`, `onFinalize` or `onMomentumEnd`, not in
  `onUpdate` or `onScroll`.
- When React must follow a value that changes every frame, `useAnimatedReaction` with a threshold sends
  only the changes that matter: a section index, not a scroll offset.
- A function handed to `scheduleOnRN` is defined outside the worklet. Pass it the result as an argument;
  passing a state setter into a worker gives that runtime a reference it cannot call, and the call crashes.

## Reuse the same worklet

The library caches the serialised copy of a worklet by function identity, and the target runtime keeps the
function it built from it. A new function object every call or every render is serialised and rebuilt every
time, and a large closure makes that cost visible.

```ts
// a new worklet per press: serialised and rebuilt each time
onPress={() => scheduleOnUI(value => { "worklet"; console.log(value); }, value)}

// defined once at module scope: serialised once
function logValue(value: number) {
  "worklet";
  console.log(value);
}
onPress={() => scheduleOnUI(logValue, value)}
```

Two consequences. Pass values as **arguments** rather than capturing them, because a worklet whose closure
changes has to be rebuilt. And do not write a **wrapper worklet** whose only job is to call another one,
`scheduleOnUI(() => { "worklet"; foo(a, b); })`: it is a new function with a new closure on every call.
`scheduleOnUI(foo, a, b)` is the same call without the wrapper. The linter rejects an inline function passed to
any of the scheduling calls for this reason.

## Send values, not objects

Reading `obj.prop` inside a worklet copies **all** of `obj`, nested values included, and in a dev build
freezes the original so a later write to it throws `Tried to modify key of an object which has been
converted to a serializable`. Read the property on the JS side and pass it:

```ts
scheduleOnUI(applyWidth, layout.width); // copies one number, not layout and everything it holds
```

The same applies to a closure that captures a store, a query result or `props`: the worklet carries the whole
object across even if it reads one field.

## Ask for a result without blocking

| Call           | Returns                   | Blocks the caller |
| -------------- | ------------------------- | ----------------- |
| `scheduleOnUI` | nothing                   | no                |
| `runOnUIAsync` | a `Promise` of the result | no                |
| `runOnUISync`  | the result                | **yes**           |

`runOnUISync` stops the JS thread until the UI thread answers, and the UI thread may be mid-frame. Use
`await runOnUIAsync(measure)` when you need a value back, and keep the sync form for the rare case where the
answer must exist in the same synchronous step; the linter flags the sync forms so that choice is explicit. Returned values must be serialisable. The worker variants,
`runOnRuntimeAsync` and `runOnRuntimeSync`, follow the same rule.

## Repeating work belongs on its own runtime

A `setInterval` on the JS thread that schedules work elsewhere waits for the JS thread on every tick and then
sends a new job. Start the timer on the runtime that does the work instead, and stop it there:

```ts
scheduleOnRuntime(worker, () => {
  "worklet";
  const id = setInterval(tick, 100);
  // clearInterval(id) on this runtime when the work is done
});
```

Worker runtimes do not align their timers to the display, so an interval shorter than a frame can fire
several times in one.

## Worker runtimes

`createWorkletRuntime` starts a JS runtime and, by default, a thread for it. Create it once, at module scope
or at startup, and keep the reference; creating one inside a component or a frequently called function
starts and tears down a runtime each time, which is why the linter rejects it inside a component or hook. The exception is deliberate: a fresh runtime because you need one
with no prior state. Leave its options at their defaults (event loop on, locking on); disabling locking is
for code that can prove every access to the runtime is thread-safe.

## Going deeper

- Worklets good practices — <https://docs.swmansion.com/react-native-worklets/docs/guides/good-practices/>
- Running on the UI runtime — <https://docs.swmansion.com/react-native-worklets/docs/guides/running-on-the-ui-runtime/>
- Returning results — <https://docs.swmansion.com/react-native-worklets/docs/tutorials/returning-results/>
- Event loop on worklet runtimes — <https://docs.swmansion.com/react-native-worklets/docs/tutorials/using-event-loop/>
- `createWorkletRuntime` — <https://docs.swmansion.com/react-native-worklets/docs/threading/createWorkletRuntime/>
- `scheduleOnRN` — <https://docs.swmansion.com/react-native-worklets/docs/threading/scheduleOnRN>
