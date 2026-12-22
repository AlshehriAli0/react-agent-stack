# ashStack react-agent for developers

<p align="center">
  <a href="https://www.npmjs.com/package/@ashstack/create-react-agent"><img src="https://img.shields.io/npm/v/%40ashstack%2Fcreate-react-agent" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/@ashstack/create-react-agent"><img src="https://img.shields.io/npm/dm/%40ashstack%2Fcreate-react-agent" alt="npm downloads" /></a>
  <a href="https://github.com/AlshehriAli0/react-agent-stack/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/%40ashstack%2Fcreate-react-agent" alt="license" /></a>
</p>

What the scaffold enforces, what it teaches, and what lands in a project. To start an app, see the
[README](README.md).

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

## Results

These are eval 2's numbers, measured on its two finished apps. They have not been rerun against the current template.
Eval 3, which adds a third arm with the same libraries and none of the opinions, is set up and not yet run.

The same app, built twice by the same model from the same prompt. Once here, once in a plain `create-expo-app`.

|                                  | here, against plain Expo             |
| -------------------------------- | ------------------------------------ |
| React work for one keystroke     | **22x fewer re-renders**, 35x faster |
| clearing a search field          | **10x fewer re-renders**, 19x faster |
| `react-doctor` score             | **71% higher**                       |
| blind judge, six questions       | **2x the score**                     |
| right doc opened before any code | **100%**                             |

This is not a library comparison. The apps differ in patterns too, and the last row is where those come from: the
agent opened the right doc before writing code, every time.

[Read eval 2](https://github.com/AlshehriAli0/react-agent-stack/blob/fe0c977c1ab7b23d7a35bdbcd75334f24ae22f2e/eval/README.md).
Both finished apps, both request texts, the frozen key and every script are at that commit, so each number can be
checked against the code that produced it. [Eval 3](eval/README.md) is in `eval/`.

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
