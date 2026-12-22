# ashStack react-agent

<p align="center">
  <a href="https://www.npmjs.com/package/@ashstack/create-react-agent"><img src="https://img.shields.io/npm/v/%40ashstack%2Fcreate-react-agent" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/@ashstack/create-react-agent"><img src="https://img.shields.io/npm/dm/%40ashstack%2Fcreate-react-agent" alt="npm downloads" /></a>
  <a href="https://github.com/AlshehriAli0/react-agent-stack/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/%40ashstack%2Fcreate-react-agent" alt="license" /></a>
</p>

<img src=".github/assets/header.svg" alt="React Agent Stack: vibe code React Native apps with production-grade performance" width="100%" />

Build iPhone and Android apps by telling an AI coding agent, such as Claude Code, Codex or Cursor, what you want.

AI agents write app code quickly, but a lot of it has hidden bugs or runs slowly on a phone. This is a starter project
that shows the agent how to build a fast app and checks its work before it finishes. You don't have to read the code.
You try the app and say what to change.

## Start your app

You need three things on your computer:

- **A way to run phone apps:** [Xcode](https://developer.apple.com/xcode/) for iPhone, which needs a Mac, or
  [Android Studio](https://developer.android.com/studio) for Android.
- **[Bun](https://bun.sh):** the free tool that sets up and runs the project.
- **A coding agent:** Claude Code, Codex or Cursor.

1. Open the Terminal app and paste this. It asks what to call your app, then creates a folder with that name. Use
   lowercase letters, numbers and dashes.

   ```bash
   bun create @ashstack/react-agent
   ```

2. Go into the folder and start the app. Replace `my-app` with the name you chose, and use `bun android` for Android.
   Pick a simulator from the list, which is a phone on your computer screen, or your own phone. The first start builds
   the whole app, so it takes much longer than later ones.

   ```bash
   cd my-app
   bun ios
   ```

3. Open the same folder in your coding agent and describe the first thing you want:

   > Build a habit tracker. The first screen lists today's habits, and tapping one marks it as done.

To put the app in a store, you need your own Apple or Google developer account. Ask the agent to walk you through it.

## What happens when you ask for something

1. **It reads first.** The project has 14 short guides, on topics such as lists, animation and typing. The agent opens
   the ones that match your request.
2. **It writes the code.**
3. **The code gets checked.** One command looks for known mistakes. In Claude Code and Codex it runs by itself, and a
   failure sends the agent back to fix it. After five failed tries, the agent has to tell you what is still broken.
4. **It reviews its own work.** The agent can't save a finished change to the project's history until it has reviewed
   it.

These checks catch many mistakes, not all of them, so try each new feature yourself.

## Built with it

| App                                                             | What it is                                        | Standing                                                         |
| --------------------------------------------------------------- | ------------------------------------------------- | ---------------------------------------------------------------- |
| [**Najeeb** (نجيب)](https://apps.apple.com/sa/app/id6835119383) | Eleven Arabic party games for family and friends. | **No. 1 free trivia app** on the Saudi App Store, December 2026. |

Did your app start from `bun create @ashstack/react-agent`? [Open an issue](https://github.com/AlshehriAli0/react-agent-stack/issues)
with its store link to get it listed.

## Does it work?

The same AI model built the same app twice from the same request: once with this starter, and once with the standard
Expo starter.

|                                        | this starter, against standard Expo  |
| -------------------------------------- | ------------------------------------ |
| typing one letter in the app           | **35x faster**, 22x fewer re-renders |
| clearing a search                      | **19x faster**, 10x fewer re-renders |
| automated code health score            | **71% higher** (96 against 56)       |
| blind review by another AI model       | **2x the score** (8 against 4)       |
| opened the right guide before any code | **14 times out of 14**               |

A re-render is the app working out again what a part of the screen should show. Fewer of them makes an app feel
smoother.

This was one run, on an earlier version of this starter, so read it as a good sign rather than a promise. The two apps
also use different libraries and patterns, so it doesn't compare the libraries alone.
[Read the full test](https://github.com/AlshehriAli0/react-agent-stack/blob/fe0c977c1ab7b23d7a35bdbcd75334f24ae22f2e/eval/README.md),
with both finished apps and every script. The [next one](eval/README.md) is set up and not yet run.

## Why agents need the help

React is the technology these apps are built with. [ReactBench](https://reactbench.com) gives AI models real React work,
then checks that the result works and adds no new problems. As of December 2026, the best model, Opus 5.5,
passes 54% of the time.

All 31 models tested added new issues when writing features: between 39 and 156 for every 100 attempts. Nine in ten were
bugs or security problems.

[![New issues added per 100 attempts at React work, for the top-ranked model from each of 11 labs. The lowest is Opus 5.5 with 39 and the highest is Gemini 3.8 Flash with 156.](https://raw.githubusercontent.com/AlshehriAli0/react-agent-stack/main/.github/assets/reactbench-new-issues.svg)](https://reactbench.com/blog)

Phone apps are harder still. AI models have seen far less React Native, the version of React that makes phone apps, and
a phone has a fraction of a laptop's computing power.

---

The rest of this page is for developers.

## How it works

An agent writes good code when it knows the right pattern and finds out immediately when it does not. So everything a
command can check is a rule, and everything else is a doc.

|              |                                                                                                                                 |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| **Enforced** | `@ashstack/lint`, `@ashstack/fmt`, Legend Doctor, compiler bailout checks, types and tests.                                     |
| **Taught**   | 14 doc topics behind a router table. Each teaches one principle and why it holds, so it applies to code the doc never mentions. |

`bun verify` checks lint, formatting, types, tests when present, Expo config, dependency patches, doc links, Legend Doctor and React Compiler.
The Stop hook in Claude Code and Codex runs it at the end of a turn and blocks failed checks for five attempts. Cursor is
instructed through `AGENTS.md` to run it before finishing work.

A second hook holds commits, pushes and PRs until the `review` skill has run and `bun reviewed` has recorded the checked
tree.

### Why skills are not enough

A skill only helps on the turns it is loaded, and the agent decides that by matching the turn against a one-line
description. So a correct, well-written skill still misses most of the turns it was written for. Beyond that:

- Once loaded, it stays in context after a compaction, on work it has nothing to do with.
- Two skills on one topic disagree, and the agent picks.
- A skill can be wrong, and nothing checks it.

None of this fails a command, so the code still lands.

## The stack

Bun · Expo SDK 58 · React Native 0.88 · expo-router · React Compiler · TanStack Query · Legend State · LegendList · Unistyles · Nitro Modules ·
Nitro Fetch · MMKV · Turbo Image · Plain Text · Keyboard Controller · Reanimated · Worklets · Gesture Handler · @ashstack/lint · @ashstack/fmt · React Doctor · Legend Doctor · Genie

The stack uses native modules and narrow state subscriptions. An agent has barely seen some of these libraries, though familiarity is not the deciding
factor: ReactBench measures React, which it has seen more of than anything else. The docs cover both cases, and
the agent reads the matching topic before it writes.

## Your project

```
src/app/            expo-router screens
src/components/     themed primitives, the examples the agent copies
agent-docs/         14 topics, routed by agent-docs/index.md
oxlint.config.mts   shared ashStack rules and app-specific UI enforcement
oxfmt.config.mts    shared ashStack formatting
scripts/verify.ts   the gate
AGENTS.md           read by Claude Code, Codex and Cursor
```

```bash
bun ios                # run it
bun verify             # run the project checks
bun reviewed           # record the tree as reviewed, once bun verify passes
bun fix                # autofix lint and formatting
bun doctor             # react-doctor
bun legend:doctor      # inspect state and effect diagnostics
bun compiler:check     # every component the React Compiler bailed on
bun agent:update       # newest AGENTS.md, docs, skills, scripts, hooks and lint; keeps your edits
bun genie:hub          # start the Genie dev-tools hub
bun genie:status       # inspect connected apps
bun genie:tools        # list available inspection tools
```

Projects created with 0.1.3 or earlier do not have `bun agent:update`.

## This repo

```
template/     what lands in your project
packages/     the @ashstack/create-react-agent CLI
eval/         the eval: key, scripts, and the finished apps once eval 3 runs
```

Pre-1.0. Issues welcome. MIT.
