# A feature is not finished until something has driven it on a device

A unit test cannot see a layout, a dropped frame, or a list that re-renders on every keystroke. Driving the
real app can, and two CLIs do it: one moves the hands, one reads what happened underneath.

**This is off by default and you ask before starting it.** It drives the person's simulator or phone and it
takes minutes. If the change was logic a unit test already covers, stop here — that is
[`index.md`](index.md).

## Contents

- [Asking](#asking)
- [The two tools](#the-two-tools)
- [Before the first run](#before-the-first-run)
- [The loop](#the-loop)
- [What to look at](#what-to-look-at)
- [Proving a fix instead of claiming one](#proving-a-fix-instead-of-claiming-one)
- [Looping until it is fixed](#looping-until-it-is-fixed)
- [Leave the app as you found it](#leave-the-app-as-you-found-it)
- [Going deeper](#going-deeper)

## Asking

Ask once the feature is finished and `bun verify` passes, not while building. Name what you want to drive and
say roughly how long, because "shall I test it" is a question nobody can price.

What you drive it against is the **spec** — what the person agreed the thing should do, in their words. There
is no setting for this and no session to switch on: you offer when a feature is done, they answer, and the
answer covers the feature in front of you rather than everything after it.

A no is a normal answer. Say plainly which parts are therefore unverified, and do not quietly downgrade to
reading the source and calling it checked.

## The two tools

| CLI            | Answers                                                                      |
| -------------- | ---------------------------------------------------------------------------- |
| `agent-device` | what the screen shows and does — tap, type, scroll, screenshot               |
| `genie-react`  | why React did that — which components rendered, what caused it, before/after |

They divide cleanly: one drives, one explains. On Claude they arrive as the `agent-device` and `genie`
skills, but the CLIs are the real interface, so the workflow is identical anywhere.

`agent-device` is a router: read the matching guide before your first command — `agent-device help manual-qa`
for a checklist against a spec, `help dogfood` for exploring, `help react-native` for this stack. If those
topics are missing the installed CLI is too old to drive this stack, which is a thing to report. The loop is
`open → snapshot → find/press/fill/scroll/wait → verify → close`.

Genie reads the app that is running now, which is the part source code cannot tell you. Pin the session with
`GENIE_SESSION` before a long job so every later call lands on the same target, and ask the smallest useful
question rather than dumping a tree: `react_get_renders` then `react_render_causes` for a render,
`react_effect_timeline` for an effect, `query_list` and `query_get` for the cache, `react_error_state` for a
screen that came up blank.

Genie also exposes whatever dev tools the app registered itself, listed by `genie-react tools app` and named
`app_*` — seeding fixtures, switching roles, forcing a failure. Check that list before hand-driving a login
or a setup flow, because getting into the state you want to test is usually the slow part.

## Before the first run

The app has to be running on a device or simulator, and both CLIs have to answer:

- `agent-device --version`, then the help topic for the task.
- `genie-react status --sessions-only`, from the app directory. It is ready when the target reports
  `ready=true`; if it hangs, `--verbose` prints which bridge and session it chose.

A missing tool is something to tell the person about. A UI check performed by reading the source is not a UI
check, and reporting it as one is worse than not running it.

## The loop

1. Turn the spec into a flow — the steps a person takes, including the one where they get it wrong: the empty
   state, the rejected input, the request that fails. The spec is what you check against, so a behaviour it
   does not mention is a question for the person rather than something to invent an expectation for.
2. Drive it with `agent-device`. Elements are found by accessibility id, so anything a flow touches carries a
   stable `testID`. A flow written against visible text breaks on the first copy change.
3. Screenshot every state that matters, not just the last one.
4. Read underneath with Genie while the flow is still fresh. Bracket it —
   `devtools_interaction_begin`, drive exactly one interaction, `devtools_interaction_stop` — so the numbers
   belong to that interaction and not to whatever else the app was doing.
5. Report per step: what you did, what appeared, what the evidence said.

## What to look at

**Alignment and parity.** Compare the screenshot against the rest of the app rather than against what you
intended. A control a few points off the one above it, a heading that does not match its siblings, spacing
that never appears anywhere else. This is the check nothing else in the repo can make: the linter proves a
number came from a token, never that it was the right token.

**Smoothness.** Drive the scroll or the gesture and read `browser_fps` while the screen is visible, rather
than judging from the screenshot. A gesture that drops frames is a defect even when every frame it did draw
was correct.

**Re-renders.** `react_clear_renders` immediately before the flow, `react_get_renders` after, then
`react_render_causes` on anything surprising. A row that re-renders on unrelated state is the failure
[`../lists/recycling.md`](../lists/recycling.md) describes, and driving the app is the only way to see it.

**Memory.** `browser_get_memory`, then run the flow several times, then read it again. Growth that does not
come back is a listener or subscription with no teardown —
[`../performance/memory-and-native.md`](../performance/memory-and-native.md). This tells you that something
leaked, not what; the what usually comes from reading the teardown of whatever the flow just mounted.

**The cache.** Every server value on this stack goes through TanStack Query, so `query_list` and `query_get`
are the honest view of what the network produced. The same data under two keys means a key was written at a
call site, and a screen that looks right now but wrong after a refetch shows up here rather than on screen.
`devtools_wait` with `query-settled` beats polling or sleeping.

**Errors.** `react_error_state` for a screen that came up blank or stuck. The Metro terminal carries the
warnings, and one you did not cause is still one you now own.

## Proving a fix instead of claiming one

Read Genie's evidence labels literally. `exact` was observed. `inferred` is a lead, not proof. `unknown` means
check again. `not-proven-safe` means do not remove that render yet.

For a before/after claim: same build, same route, same device, same interaction. Five usable runs each side,
the first discarded as warm-up, compared with `devtools_capture_compare` against a stated budget. Only `pass`
and `fail` decide anything — `inconclusive`, `not-comparable` and `insufficient-data` are not passes, and
reporting one as a win is the exact failure this step exists to prevent.

A number moving is not the feature working. The UI still has to be right.

## Looping until it is fixed

One pass finds a defect. Fixing a bug, making a screen smooth, or getting memory to come back down takes
several, and driving the app is what makes the loop honest — it gives each iteration a signal that was
measured rather than reasoned about.

Write the signal down before the first fix: the exact flow, the exact reading, the exact number. A loop whose
signal changes between iterations proves nothing, and rebuilding the flow from memory each round is how that
happens.

Then per iteration: **one** smallest credible fix, re-run the same flow unchanged, re-read the evidence.
Judge from what the run reports, not from what the change was meant to do — a fix that looks obviously right
and moves nothing is the normal case, not a surprise. Revert an attempt that did not help. A failed
experiment left in place is complexity bought for nothing, and it is only progress at all if it narrowed the
diagnosis.

Stopping is a real outcome and it needs a rule, because the loop will otherwise keep finding something to
try. Stop when two iterations produce no measurable improvement and no sharper evidence than the round
before, and report where it landed rather than continuing to guess. There is no target number to reach: the
condition is that an attempt stopped helping. Also stop when the next step needs the person — a decision, a
credential, something destructive — and say what you need.

Keep a short log as you go: iteration, evidence, the fix, the result, what remains. It is what the report at
the end is made of, and without it the fourth iteration cannot remember what the first one ruled out.

On Claude this loop is the `diagnose-fix-loop` skill. The discipline above is the whole of it, so nothing
here depends on having it.

## Leave the app as you found it

Overrides and simulated state outlive the session that created them, and the next thing to open the app —
including the person — sees the leftovers rather than the app.

- `react_list_overrides`, then `react_reset_overrides`.
- `query_restore_state` for any query state you simulated.
- Pin or export a capture worth keeping before it falls off the twenty-item retention boundary.
- Look at the screen for a visible error before you walk away from it.

## Going deeper

The installed CLIs are the current reference, and `agent-device help workflow` beats anything written here.

- `agent-device` — <https://github.com/callstackincubator/agent-device>
- Genie — <https://github.com/y0u-0/genie-react>
- `testID` and accessibility identifiers — <https://reactnative.dev/docs/view#testid>
