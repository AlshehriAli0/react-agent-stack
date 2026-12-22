---
name: fix
description: Prove a bug's cause and prove it gone — reproduce, diagnose, fix, then re-run the steps. For something broken, crashing, showing the wrong thing, or slower than it was.
disable-model-invocation: true
---

Every step below ends in **proof**.

## 1. Reproduce first

Get the exact steps that make it happen, and write them down: they prove the fix later. If you cannot make it
happen, say so and ask what they did before changing code. Call a bug that appears only sometimes intermittent,
because one clean run would otherwise read as fixed.

**Done when** you can make it happen on demand, or you have said plainly that you cannot.

## 2. Find the cause

Run `diagnose`. For a layout bug, a dropped frame or a re-render storm, offer to drive the app, since source
cannot show it (`agent-docs/testing/agentic-testing.md`).

**Done when** you can point at the line and say what it does wrong.

## 3. Fix until it holds

Run `diagnose-fix-loop`. Match the cause against `agent-docs/index.md` first: a bug in a list, a fetch or an
animation usually breaks a rule in one of those docs.

**Done when** the loop stops because the cause is gone.

## 4. Prove it

Run the steps from step 1 again. A passing `bun verify` is a separate check, and a timing or layout bug is
proven only by a device run.

**Done when** the original steps produce the right behaviour, or you have said it is unproven and why.

## 5. Say what it was

Two sentences: what was wrong and why, then what you changed. If you fixed a symptom without finding the cause,
say that.
