# Get a number before you change anything

Every tool below answers a different question, and picking the wrong one is how an afternoon disappears. The
Perf Monitor says _whether_ frames are dropping and on which thread. The React profiler says _which
component_ and _why it rendered_. Native profilers say what the platform is doing underneath both.

If you already have the number and know which component is slow, stop reading and go fix it.

## Contents

- [Frames](#frames)
- [React renders](#react-renders)
- [Reading a commit](#reading-a-commit)
- [Asking the running app](#asking-the-running-app)
- [Comparing two builds](#comparing-two-builds)
- [Startup timing](#startup-timing)
- [Native profilers](#native-profilers)
- [Release builds](#release-builds)
- [Going deeper](#going-deeper)

## Frames

The Perf Monitor is in the dev menu — shake the device, `Ctrl+Cmd+Z` on the iOS simulator, `Cmd+M` on
Android. It shows UI frame rate, JS frame rate, and RAM, live and continuously.

60fps is a 16.6ms budget per frame; a 120Hz screen gives 8.3ms. What matters is not the average but the
drops: a run of frames at 40 during the exact interaction that feels bad.

Watch which of the two numbers falls. That single observation splits the problem in half — UI thread work
versus JavaScript work — and everything after it depends on getting it right.

Turn dev mode off before believing a frame rate. The default dev bundle warns on every render and skips
minification; `npx expo start --no-dev --minify` is closer to what ships, and a real release build is closer
still.

## React renders

React DevTools attaches from Metro. Press `j` in the Metro terminal, or open the Dev Menu, and use the
Profiler tab.

The loop:

1. Start recording.
2. Drive exactly one interaction — one scroll, one tap, one keystroke sequence.
3. Stop.
4. Read the commit list.

One interaction per recording. A recording of "using the app for a bit" produces a flame graph that averages
away the thing you were looking for.

## Reading a commit

Three things, in order:

**Which components rendered.** Anything in the list rendered; anything greyed out did not.

**How long the commit took.** A commit under a frame budget is not a problem regardless of how many
components are in it. Sort by duration, not by count.

**Why each component rendered.** The profiler tells you: props changed, state changed, hooks changed, or the
parent rendered. That last one is the interesting case — it means the component itself had no reason to
render, and the fix is upstream, not here.

A component rendering because a hook changed, where that hook is a store subscription, is a subscription
that is too broad. A component rendering because its parent did, where the parent had no reason either, is a
read placed too high.

## Asking the running app

Source code cannot tell you which components rendered, why, what the query cache holds, which effects fired,
or which route is mounted. A DevTools-driving CLI can: it attaches to the app running right now and returns
those answers as text rather than a screenshot, and it can drive the device to reach the state first. Reach
for that class of tool whenever the question is "what is it actually doing", and skip it for anything
reading a file answers.

Two cautions carry over from every such tool. Clear the recording immediately before the interaction, or the
result mixes in work from before it. And a render whose cause was not observed is an unanswered question,
not proof that nothing caused it.

## Comparing two builds

Feel is not comparable across two runs, and neither is a number read off a live overlay. For a real
before-and-after, script the interaction and export.

On Android, Flashlight runs a scripted flow and produces a score with a frame-rate graph and CPU and memory
traces, as JSON. That is what makes "this change helped" a statement rather than an impression.

Whatever the tool, hold everything else constant: same device, same build type, same data, same starting
state, same interaction. A comparison against a different data set measures the data. Run the flow several
times per side and drop the first — the first run pays for caches no later run pays for.

## Startup timing

`react-native-performance` adds markers to the startup pipeline, which runs in this order:

1. native process init — `nativeLaunchStart` to `nativeLaunchEnd`
2. native app init
3. JS bundle load — `runJSBundleStart` to `runJSBundleEnd`
4. root view render — `contentAppeared`
5. your screen becomes interactive — the mark you add yourself

Time-to-interactive is step 1 to step 5, and the gaps between the others tell you which stage to attack.
Place the step 5 mark where the screen can actually be _used_. Marking it on mount produces a number that
improves while the experience does not.

Only cold starts count. Warm and hot starts skip most of the pipeline, and iOS pre-warms processes before
anyone taps the icon — a pre-warmed launch has a `nativeLaunchStart` from long before the tap, which reports
a launch that looks slower than the user's. Kill the app fully between runs, take several, and discard
outliers rather than averaging them in.

## Native profilers

For when the UI thread is dropping frames and no JavaScript explains it. Both platforms profile the
generated native project, so this follows `bun prebuild:ios` and `bun ios`.

**iOS.** Xcode → Product → Profile. Time Profiler for CPU, Allocations and Leaks for memory, Hangs for main
thread blocks, Core Animation for render-time hotspots. Hide system libraries and invert the call tree, or
the top of every list is the run loop. Debug View Hierarchy shows the real native view tree, which is often
shallower than the JSX because of view flattening.

**Android.** Android Studio → Profiler for CPU and memory. Layout Inspector for the view tree. Perfetto for
a full system trace when the problem might not be your app at all.

Separate the threads before reading anything. The main thread, the JS thread and the native modules thread
tell different stories, and a saturated background thread is usually fine while a saturated main thread
never is.

These are the tools for a native module, a heavy image decode, an over-deep view hierarchy, or a main-thread
block that never touches JavaScript.

## Release builds

Everything above should be repeated on a release build before a conclusion is drawn. Development builds
carry dev-only warnings, unminified code, no bytecode precompilation, and a bridge that logs.

React DevTools does not attach to a release build by default. `@callstack/inspector` makes it possible when
you need component-level profiling of the build users actually get.

## Going deeper

- React Native performance overview — <https://reactnative.dev/docs/performance>
- React Native DevTools — <https://reactnative.dev/docs/react-native-devtools>
- React Profiler — <https://react.dev/learn/react-developer-tools>
- `react-native-performance` — <https://github.com/oblador/react-native-performance>
- Flashlight — <https://docs.flashlight.dev/>
- Xcode Instruments — <https://developer.apple.com/documentation/xcode/improving-your-app-s-performance>
- Perfetto — <https://perfetto.dev/docs/>
