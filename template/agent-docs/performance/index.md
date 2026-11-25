# Measure, change one thing, measure again

No optimisation goes in without a number before it and a number after it. Not because measuring is virtuous
— because most guesses about what is slow are wrong, and an unmeasured change is a permanent complexity cost
paid for an unknown benefit. If the number did not move, revert it.

Stop when an attempt stops helping. There is no target frame rate to chase.

**Open one of these too when it applies:**

| Also read                                                  | When                                                                                                     |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| [`performance/profiling.md`](profiling.md)                 | you need an actual number: frames, re-renders, commit times, time-to-interactive, or a native trace      |
| [`performance/startup-and-size.md`](startup-and-size.md)   | a slow launch, bundle size, app size, an asset, a new dependency, or a Play Store upload rejection       |
| [`performance/lazy-loading.md`](lazy-loading.md)           | lazy loading, code splitting, `React.lazy`, deferring a screen or a tab, or everything running at launch |
| [`performance/memory-and-native.md`](memory-and-native.md) | memory growing, a crash after long use, a leak, a native module blocking a thread, or a native view bug  |

## Contents

- [The loop](#the-loop)
- [Which thread is the problem](#which-thread-is-the-problem)
- [Triage](#triage)
- [Move the work off the thread that is late](#move-the-work-off-the-thread-that-is-late)
- [Re-renders](#re-renders)
- [Text input](#text-input)
- [Expensive work during interaction](#expensive-work-during-interaction)
- [What is not evidence](#what-is-not-evidence)
- [Going deeper](#going-deeper)

## The loop

1. **Measure.** The specific interaction that feels wrong, not the app in general.
2. **Change one thing.** The targeted fix for what the measurement showed.
3. **Measure the same interaction again.**
4. **Keep it if the number moved. Revert it if it did not,** and try the next hypothesis.

Measure a **release build on a real device**. A debug build on a simulator is a different program: no Hermes
bytecode precompilation, no minification, dev-only warnings on every render, and a machine with twenty times
the CPU of the phone this will run on. Conclusions drawn there do not transfer.

## Which thread is the problem

Three places work happens, and the fix differs for each:

- **The JS thread** runs your React code. Blocked JS means late responses to touches, late state updates, and
  a list rendering blank rows while scrolling.
- **The UI thread** runs layout, native view creation, prop updates, and Reanimated worklets. Blocked UI means
  the frame itself is late — animation stutters even when JavaScript is idle.
- **A native module's own queue.** An asynchronous native method usually runs off both of the above. A
  synchronous one runs on the thread that called it and holds it for the whole call.

The Perf Monitor shows the first two frame rates separately, and that split is usually the whole diagnosis.
Animation janking while JS is fine means the work is on the UI thread. JS collapsing while UI holds means you
are rendering too much. Both looking healthy while the app still stutters means the next measurement is a
native trace, not a React profile.

## Triage

| Symptom                                     | Start with                                                                                                    |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| scrolling stutters, rows go blank           | the row's render cost, then [`lists/measurement-and-scroll.md`](../lists/measurement-and-scroll.md)           |
| an animation drops frames                   | is it a worklet, and is it animating `transform`/`opacity` — [`../animation/index.md`](../animation/index.md) |
| a gesture or scroll handler janks           | work on the UI thread, or a hop every frame — [`performance/threads.md`](threads.md)                          |
| typing lags                                 | [text input](#text-input) below                                                                               |
| the screen re-renders on every keystroke    | where the value is read — [`../react.md`](../react.md)                                                        |
| the app takes a long time to open           | [`performance/startup-and-size.md`](startup-and-size.md)                                                      |
| memory climbs as you navigate               | [`performance/memory-and-native.md`](memory-and-native.md)                                                    |
| a freeze with no JavaScript to explain it   | a synchronous native call — [`performance/memory-and-native.md`](memory-and-native.md)                        |
| it misbehaves only in a release build       | [`performance/profiling.md`](profiling.md), and suspect R8 stripping before suspecting your code              |
| everything is slightly slow on an old phone | measure before believing any of the above                                                                     |

## Move the work off the thread that is late

Most real fixes move work rather than making it faster:

| The work                       | Where it belongs                                  | What that buys                                                             |
| ------------------------------ | ------------------------------------------------- | -------------------------------------------------------------------------- |
| animating a value              | a shared value driven by a worklet                | it keeps running at full frame rate through a completely blocked JS thread |
| disk, network, camera, crypto  | the asynchronous form of the native API           | the JS thread runs while it works instead of waiting for the return        |
| decoding an image              | `TurboImage` with `resize` set to the drawn width | the decode happens natively at the size you asked for, not the source's    |
| a big transform behind a value | `useDeferredValue`, below                         | the input keeps responding while the expensive part lags one render behind |

## Re-renders

The React Compiler already handles memoisation, and `bun verify` fails on a bailout, so "add `memo`" is
almost never the answer. What the compiler cannot fix is _where a value is read_: a subscription at the top
of a screen re-renders the screen no matter how well memoised its children are.

So the fix is structural — move the read into the leaf that uses it, narrow the selector to the primitive
that decides the render, split a context that mixes fast-changing and slow-changing values. All of that is
[`../react.md`](../react.md).

Profile before doing any of it. A component rendering twenty times per second and costing 0.1ms is not the
problem, and a component rendering twice while costing 80ms is.

## Text input

A controlled `TextInput` round-trips every keystroke through JavaScript. On the New Architecture that is
mostly fine, but uncontrolled is faster and it is the right default:

```tsx
<TextInput defaultValue={initial} onChangeText={setText} />
```

Keep the controlled form when React genuinely owns the value every keystroke — masking a phone number,
enforcing a limit, validating as you type. Otherwise let the native view own the text and read it on change.
Clearing an uncontrolled input is `ref.current?.clear()` — writing state to clear it puts you back where you
started.

## Expensive work during interaction

When one value drives both an input and something expensive, `useDeferredValue` keeps the input responsive
and lets the expensive part lag behind:

```tsx
const deferredQuery = useDeferredValue(query);
```

`query !== deferredQuery` tells you the expensive part is stale, which is enough to dim it or show a
spinner.

`useTransition` does the same for a batch of updates you want marked low-priority, and gives you `isPending`.

Neither makes the work faster. They change what happens first, which is the part a user feels.

## What is not evidence

How deep the component tree is. How many components there are. How many times something renders, without how
long each render took. How the app feels on a simulator. Any of these can point at something real, and none
of them establishes it.

## Going deeper

- Callstack's optimisation guide, the source of most of this — <https://www.callstack.com/ebooks/the-ultimate-guide-to-react-native-optimization>
- React Native performance overview — <https://reactnative.dev/docs/performance>
- Concurrent React — <https://react.dev/reference/react/useDeferredValue>
