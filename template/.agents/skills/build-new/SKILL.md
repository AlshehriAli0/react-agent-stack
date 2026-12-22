---
name: build-new
description: Spec, then build, a new app — interview to a written spec, then vertical slices. For a project with nothing on screen yet.
disable-model-invocation: true
---

The interview comes first and stays a full one. Only the person can end it early.

## 1. Interview

Run `grilling`.

**Done when** you could build the first screen without guessing at anything.

## 2. Name the things

Run `domain-modeling`. Write the words the person actually used into `CONTEXT.md`.

**Done when** every noun in the next step appears in `CONTEXT.md` with their meaning.

## 3. Write the spec

`specs/<name>.md`, in their language: what the app is for, each screen and what it does, and what finished
looks like for each one, all checkable by using the app. The build and any device run are checked against it.

**Done when** they have read it and said yes.

## 4. Match twice

Read `agent-docs/index.md` against the spec's words, then again against your own plan. "People can save a recipe"
contains no list, no fetch and no storage decision, and needs all three.

**Done when** you can name every doc your plan touches and have opened them.

## 5. Build in vertical slices

One screen working end to end before the next one starts, so the person can judge each as it lands.

**Done when** `bun verify` passes for the slice and you have offered a device run
(`agent-docs/testing/agentic-testing.md`). Repeat until every screen in the spec is built.

## 6. Report

In prose: what you built, what you could not, what needs a decision.
