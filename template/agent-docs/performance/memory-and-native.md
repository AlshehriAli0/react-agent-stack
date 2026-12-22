# Every registration needs a cleanup that actually runs

Memory that grows every time the user navigates between two screens is almost always a subscription, timer
or handle that was created on mount and never released.

If nothing in the code subscribes, opens, schedules or holds a handle, skip the leak sections:
[view flattening](#view-flattening) and [native module threads](#native-module-threads) stand on their own.

## Contents

- [Cleanups](#cleanups)
- [Recycled list rows](#recycled-list-rows)
- [Finding a leak](#finding-a-leak)
- [Images](#images)
- [Native memory](#native-memory)
- [Ownership in native code](#ownership-in-native-code)
- [View flattening](#view-flattening)
- [Native module threads](#native-module-threads)
- [Going deeper](#going-deeper)

## Cleanups

Pair everything created with its teardown: `addListener` → `remove`, `setInterval` → `clearInterval`,
`setTimeout` → `clearTimeout`, an `AbortController` → `abort`, a socket → `close`, a media player →
`release`.

Two leaks hide well. An effect with dependencies and no cleanup leaks once per dependency change rather than
once per mount, which is how a listener count reaches the hundreds. A module-level array or map that is only
ever appended to never looks like a leak; it just never shrinks.

## Recycled list rows

A recycled row does not unmount, so a `useEffect` with an empty dependency array runs once for the _view_, and
the first item's subscription is still open when the row shows the fortieth. Use
[`useRecyclingEffect`](../lists/recycling.md#userecyclingeffect).

## Finding a leak

The Memory tab in React Native DevTools records an allocation timeline: allocations appear as blue bars and
turn grey when collected.

1. Start recording.
2. Perform the suspected flow about five times. A single pass leaves plenty of legitimately live allocations;
   five make a leak visible as a staircase.
3. Stop, force a collection, and look at what is still live.

Blue that stayed blue is a suspect, not a verdict: confirm through the retaining path before refactoring. Sort
by retained size. A small shallow size holding a large retained size is a closure keeping something big alive,
usually a callback that captured an entire response, held by a listener nobody removed.

## Images

Image memory is decoded pixels, not file size. A 4000 × 3000 JPEG is a few hundred KB on disk and about 48MB
decoded, and a list of those is how an app gets killed on a mid-range Android device. Choosing `TurboImage`'s
`resize` and clearing its caches on sign-out are [`../native-ui.md`](../native-ui.md#images).

## Native memory

A native leak leaves the JS heap stable while the process keeps growing. Use Xcode's Allocations and Leaks
instruments or Android Studio's memory profiler; on Android, LeakCanary catches retained Activities and
Contexts in a debug build, and sees nothing of the JS heap or of C++.

Repeat with a lifecycle event in it: navigate in and out, or rotate, twenty times, force a collection, and
check whether the old instances are still retained.

## Ownership in native code

A Kotlin module that launches coroutines owns a scope, and `invalidate()` has to cancel it. Without that,
every Metro reload leaves the previous instance's work running against a dead React context.

## View flattening

React Native removes views that only affect layout. When a native component counts or inspects its own
children, a flattened wrapper gives the native side a different tree than the JSX describes, and the component
behaves as if it received the wrong number of children.

Fix it with `collapsable={false}` on the child. A stray `borderWidth` or `opacity: 0.99` also keeps the view
alive: use one as a thirty-second experiment to confirm the diagnosis, then replace it with `collapsable`.

For anything visible but unexplainable, read the real native tree with the
[native profilers](profiling.md#native-profilers).

## Native module threads

Keep synchronous Turbo Module methods to trivial value returns: one that touches disk or waits on a lock
freezes the JS thread for exactly that long. An asynchronous method runs off the JS thread, but on a queue
shared with every other module, so give long or CPU-heavy work a queue the module owns.

View creation and prop updates happen on the main thread on both platforms, so a native component with an
expensive `init` shows up as UI-thread jank that no React profile can see. When the UI thread drops frames and
no JavaScript accounts for it, suspect a synchronous native call first and a heavy view initialiser second.

## Going deeper

- React Native DevTools — <https://reactnative.dev/docs/react-native-devtools>
- Memory profiling in Chrome DevTools, which is the same UI — <https://developer.chrome.com/docs/devtools/memory-problems/>
- Turbo Modules — <https://reactnative.dev/docs/turbo-native-modules-introduction>
- Xcode Instruments — <https://developer.apple.com/documentation/xcode/improving-your-app-s-performance>
- Android memory profiler — <https://developer.android.com/studio/profile/memory-profiler>
