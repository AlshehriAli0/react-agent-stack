---
name: new-feature
description: Spec, then build, one feature in an app that already exists — finds the parts the request left out. For an addition to something already on screen.
disable-model-invocation: true
---

A feature request names an **outcome** and leaves out every part. "Let people follow each other" is a list, a
network call, a cached count and an optimistic update, and none of those four words appear in it. Most of the
work below is finding the parts before building any of them.

## 1. Scope it

Run `grilling`, down the branches this feature touches and no further — a full project interview for one
screen teaches the person to stop asking you for things.

The questions worth their time are the ones where two answers produce different code: empty state, offline,
what shows while it loads, who can see it.

**Done when** no remaining question would change what you write.

## 2. Write it down

Add it to `specs/`, in their words, checkable by using the app. If the feature needs a word the codebase does
not have, run `domain-modeling` and put it in `CONTEXT.md` before naming a file after it.

**Done when** they have said yes to it.

## 3. Match twice

Read `agent-docs/index.md` against the request, then again against your own plan once you know the parts. The
second pass is the one that finds the list doc and the server-state doc.

**Done when** you can name every doc your plan touches and have opened them.

## 4. Build and verify

**Done when** `bun verify` passes. It cannot see a layout, a dropped frame or a re-render storm, so once it
is green and the feature works, offer a device run against the spec — `agent-docs/testing/agentic-testing.md`.

## 5. Report

What changed, what you could not do, what needs their decision.
