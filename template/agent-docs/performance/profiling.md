# Get a number before you change anything

Every tool below answers a different question. The Perf Monitor says _whether_ frames are dropping and on
which thread, the React profiler says _which component_ and _why it rendered_, and native profilers say what
the platform is doing underneath both.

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

The Perf Monitor is in the dev menu (shake the device, `Ctrl+Cmd+Z` on the iOS simulator, `Cmd+M` on
Android): live UI frame rate, JS frame rate and RAM. Which of the two rates falls splits the problem —
[which thread](index.md#which-thread-is-the-problem). Read the drops during the exact interaction that feels
bad, not the average; a frame is 16.6ms at 60fps and 8.3ms at 120Hz.

Turn dev mode off before believing a frame rate. `npx expo start --no-dev --minify` is closer to what ships,
and a real release build is closer still.

## React renders

React DevTools attaches from Metro (`j` in the Metro terminal, or the Dev Menu); use the Profiler tab. Record
exactly one interaction: one scroll, one tap, one keystroke sequence. A recording of "using the app for a bit"
averages away the thing you were looking for.

## Reading a commit

Sort commits by duration, not by component count: one under the frame budget is not a problem. Then read why
each component rendered. "The parent rendered" means it had no reason of its own, so the fix is upstream, and
a parent with no reason either is a read placed too high. "Hooks changed", where the hook is a store
subscription, is a subscription that is too broad — [`../react.md`](../react.md).

## Asking the running app

For which components rendered and why, what the query cache holds, which effects fired or which route is
mounted, use Genie, a DevTools CLI attached to the running app, after the person
[says yes](../testing/agentic-testing.md#asking). Clear the recording immediately before the interaction, and
treat a render whose cause was not observed as an unanswered question.

## Comparing two builds

Feel is not comparable across two runs, and neither is a number read off a live overlay. For a real
before-and-after, script the interaction and export. On Android, Flashlight runs a scripted flow and produces
a score with a frame-rate graph and CPU and memory traces, as JSON. Hold device, build type, data, starting
state and interaction constant; run several times per side and drop the first, which pays for caches no later
run pays for.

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

For when the UI thread drops frames and no JavaScript explains it: a native module, a heavy image decode, an
over-deep view hierarchy. Both platforms profile the generated native project, so run `bun prebuild:ios` and
`bunx expo run:ios` first, or the Android pair.

**iOS.** Xcode → Product → Profile: Time Profiler for CPU, Allocations and Leaks for memory, Hangs for main
thread blocks, Core Animation for render-time hotspots. Hide system libraries and invert the call tree, or the
top of every list is the run loop. Debug View Hierarchy shows the real native view tree, often shallower than
the JSX because of [view flattening](memory-and-native.md#view-flattening).

**Android.** Android Studio → Profiler for CPU and memory, Layout Inspector for the view tree, Perfetto for a
full system trace when the problem might not be your app at all.

Separate the main, JS and native modules threads before reading anything: a saturated background thread is
usually fine, a saturated main thread never is.

## Release builds

Confirm every conclusion on a release build. React DevTools does not attach to one by default;
`@callstack/inspector` makes it possible when you need component-level profiling of the build users actually
get.

## Going deeper

- React Native performance overview — <https://reactnative.dev/docs/performance>
- React Native DevTools — <https://reactnative.dev/docs/react-native-devtools>
- React Profiler — <https://react.dev/learn/react-developer-tools>
- `react-native-performance` — <https://github.com/oblador/react-native-performance>
- Flashlight — <https://docs.flashlight.dev/>
- Xcode Instruments — <https://developer.apple.com/documentation/xcode/improving-your-app-s-performance>
- Perfetto — <https://perfetto.dev/docs/>
