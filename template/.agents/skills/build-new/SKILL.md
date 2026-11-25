---
name: build-new
description: Spec, then build, a new app — interview to a written spec, then vertical slices. For a project with nothing on screen yet.
disable-model-invocation: true
---

Building the wrong thing well is the expensive failure here, and nobody notices it until the end. So the
interview comes first and it stays a full one: only the person can say "that's enough", and they can.

## 1. Interview

Run `grilling`.

**Done when** you could build the first screen without guessing at anything, not when the questions run out.

## 2. Name the things

Run `domain-modeling`. Write the words the person actually used into `CONTEXT.md`.

**Done when** every noun in the next step appears in `CONTEXT.md` with their meaning. They say "listing", you
write `Post`, and every later conversation pays for it.

## 3. Write the spec

`specs/<name>.md`, in their language. What the app is for, each screen and what it does, and what finished
looks like for each one — all of it checkable by using the app.

**Done when** they have read it and said yes. This is the record the app is built against and the record a
device run is checked against, so their yes is the gate, not your judgement.

## 4. Match twice

Read `agent-docs/index.md` against the spec's words, then again against your own plan. "People can save a recipe"
contains no list, no fetch and no storage decision, and needs all three.

**Done when** you can name every doc your plan touches and have opened them.

## 5. Build in vertical slices

One screen working end to end before the next one starts. A half-built screen tells the person nothing, and
they are the only source of truth about whether this is right.

**Done when** `bun verify` passes for the slice. Then offer a device run — `agent-docs/testing/agentic-testing.md`.

## 6. Report

What you built, what you could not, what needs a decision. Prose, not a status table.
