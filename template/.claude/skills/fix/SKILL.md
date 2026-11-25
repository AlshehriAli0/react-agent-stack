---
name: fix
description: Prove a bug's cause and prove it gone — reproduce, diagnose, fix, then re-run the steps. For something broken, crashing, showing the wrong thing, or slower than it was.
disable-model-invocation: true
---

The failure here is not being unable to fix it. It is fixing something, saying so, and being wrong — which
spends the person's trust in every later "done" as well as this one. So every step below ends in **proof**
rather than in a change that looks right.

## 1. Reproduce first

Get the exact steps that make it happen, and write them down. They are what proves the fix later.

If you cannot make it happen, say so and ask what they did rather than changing code against a description.
A bug that appears sometimes is worth calling intermittent out loud, because the first run that fails to show
it will otherwise read as fixed.

**Done when** you can make it happen on demand, or you have said plainly that you cannot.

## 2. Find the cause

Run `diagnose`. A change that makes the symptom go away is not the same as knowing why it was there, and that
gap is the whole reason this step exists.

Reading source will not find a layout bug, a dropped frame or a re-render storm. Drive it instead —
`agent-device` shows what the screen did, `genie` shows why React did it
(`agent-docs/testing/agentic-testing.md`).

**Done when** you can point at the line and say what it does wrong.

## 3. Fix until it holds

Run `diagnose-fix-loop`. Check `agent-docs/index.md` on the way: a bug in a list, a fetch or an animation usually
means a rule in one of those docs was missed, and the doc says what the right shape is.

**Done when** the loop stops because the cause is gone, not because a change was made.

## 4. Prove it

Run the steps from step 1 again and show they no longer produce it. A passing gate is not this proof —
`bun verify` cannot see the thing that was wrong. For a timing or layout bug the device run is the only
proof available.

**Done when** the original steps produce the right behaviour.

## 5. Say what it was

Two sentences: what was wrong, why, what you changed. If you fixed a symptom and never found the cause, say
that — it is useful to know and dangerous to bury.
