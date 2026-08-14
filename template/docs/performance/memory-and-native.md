# Every registration needs a cleanup that actually runs

Memory that grows every time the user navigates between two screens is almost always a subscription, timer
or handle that was created on mount and never released. It is the most common leak in a React Native app and
the easiest to fix once found.

If nothing in the code subscribes, opens, schedules or holds a handle, none of this applies.

## Contents

- [Cleanups](#cleanups)
- [Recycled list rows](#recycled-list-rows)
- [Finding a leak](#finding-a-leak)
- [Reading a heap snapshot](#reading-a-heap-snapshot)
- [Images](#images)
- [Native memory](#native-memory)
- [Ownership in native code](#ownership-in-native-code)
- [View flattening](#view-flattening)
- [Native module threads](#native-module-threads)
- [Going deeper](#going-deeper)

## Cleanups

```tsx
useEffect(() => {
  const sub = emitter.addListener("event", handler);
  return () => sub.remove();
}, []);
```

Everything that gets created needs the matching teardown: `addListener` → `remove`, `setInterval` →
`clearInterval`, `setTimeout` → `clearTimeout`, an `AbortController` → `abort`, a socket → `close`, a media
player → `release`.

Two shapes hide leaks:

**A cleanup that closes over a stale value.** The cleanup runs with the values from the render that created
it, which is correct — but if the thing to release is held in a variable that has since been reassigned, the
cleanup releases the wrong one. Hold it in the effect's own scope, as above, not in an outer `let`.

**An effect that re-runs more than you think.** Every re-run creates a new registration, and the cleanup only
releases the previous one if it is written. A missing cleanup on an effect with dependencies leaks once per
dependency change rather than once per mount, which is how a listener count reaches the hundreds.

A module-level array or map that only ever gets appended to is the other quiet one. Nothing about it looks
like a leak; it just never shrinks.

## Recycled list rows

A recycled row does not unmount, so a `useEffect` with an empty dependency array runs once for the _view_,
not once per item. The subscription opened for the first item is still open when the row is showing the
fortieth.

`useRecyclingEffect` is what tears down on item change. See [`../lists/recycling.md`](../lists/recycling.md).

## Finding a leak

The Memory tab in React Native DevTools records an allocation timeline. Allocations appear as blue bars and
turn grey when collected; blue that stays blue is a suspect.

The method:

1. Start recording.
2. Perform the suspected flow several times — navigate in and out, open and close, scroll and back.
3. Stop, and force a collection.
4. Look at what is still live.

Repeating the flow is the important part. A single pass leaves plenty of legitimately-live recent
allocations; five passes make a leak visible as a staircase.

"Blue that stayed blue" is a suspect and not a verdict. Confirm through the retained-size path before
refactoring anything.

## Reading a heap snapshot

**Shallow size** is the memory the object itself occupies. **Retained size** is what would be freed if it
went away, including everything only it references.

A small shallow size holding a large retained size is the signature of a closure keeping something big
alive — usually a callback that captured an entire response, held by a listener nobody removed.

Sort by retained size, expand the constructor, and follow the retaining path back to the code that holds it.

## Images

Image memory is decoded pixels, not file size. A 4000 × 3000 JPEG is a few hundred KB on disk and about
48MB decoded. A list of those is how an app gets killed on a mid-range Android device.

Request the size you will draw, at 2x for the screen, and pass that width as `TurboImage`'s `resize` so the
decode matches it. `cachePolicy="dataCache"` then keeps the bytes across cold starts, and clearing both caches
on sign-out is what stops the next account seeing them.

`recyclingKey` on an image inside a recycled row tells the cache the view is now showing a different image,
which prevents the previous one being held.

## Native memory

Native leaks look different: the JS heap is stable and the process still grows. Xcode's Allocations and
Leaks instruments and Android Studio's memory profiler are the tools; on Android, LeakCanary catches
retained Activities and Contexts in a debug build, and sees nothing of the JS heap or of C++.

The reliable test is repetition with a lifecycle event in it. Navigate in and out, or rotate, twenty times,
force a collection, and check whether the old instances are still retained. One pass proves nothing.

## Ownership in native code

Every leak below is the same mistake in a different language — something holds a reference that outlives
what it points at.

- **Swift.** A parent holding a child that holds the parent never deallocates. Make the back-reference
  `weak`; use `unowned` only when the target is guaranteed to outlive the holder, because it crashes instead
  of returning nil when you are wrong.
- **C++.** Own with a value or a `unique_ptr`. Reach for `shared_ptr` only when ownership genuinely is
  shared, and break any cycle it creates with `weak_ptr` — two `shared_ptr`s pointing at each other are
  never freed.
- **Kotlin.** A module that launches coroutines owns a scope, and `invalidate()` has to cancel it. Without
  that, every Metro reload leaves the previous instance's work running against a dead React context.
- **Any platform.** A listener registered against the Android context, or an observer registered with a
  system notification centre, holds whatever registered it until it is explicitly removed.

## View flattening

React Native removes views that only affect layout. This is normally free performance — fewer native views,
shallower hierarchy, less memory.

It stops being free when a native component counts or inspects its own children: a wrapper that gets
flattened means the native side sees a different tree than the JSX describes, and the symptom is a native
component behaving as if it received the wrong number of children.

`collapsable={false}` on the child prevents flattening for that view. It is the fix. A stray `borderWidth`
or `opacity: 0.99` also keeps the view alive and is fine as a thirty-second experiment to confirm the
diagnosis, but shipping one leaves a rendering hack that nobody can later explain.

For anything visible but unexplainable, Xcode's Debug View Hierarchy and Android Studio's Layout Inspector
show the real native tree.

## Native module threads

A synchronous Turbo Module method runs on the thread that called it and holds it until it returns, so a
synchronous call that touches disk or waits on a lock freezes the JS thread for exactly that long. Keep
synchronous methods to trivial value returns.

An asynchronous method runs off the JS thread, but on a queue shared with every other module. Long or
CPU-heavy work belongs on a queue the module owns, so that one slow operation does not delay every other
module's calls.

View creation and prop updates happen on the main thread on both platforms, because the platform requires
it. That is why a native component with an expensive `init` shows up as UI-thread jank rather than as
anything a React profile can see.

When the UI thread is dropping frames and no JavaScript accounts for it, a synchronous native call is the
first candidate and a heavy view initialiser is the second.

## Going deeper

- React Native DevTools — <https://reactnative.dev/docs/react-native-devtools>
- Memory profiling in Chrome DevTools, which is the same UI — <https://developer.chrome.com/docs/devtools/memory-problems/>
- Turbo Modules — <https://reactnative.dev/docs/turbo-native-modules-introduction>
- Xcode Instruments — <https://developer.apple.com/documentation/xcode/improving-your-app-s-performance>
- Android memory profiler — <https://developer.android.com/studio/profile/memory-profiler>
