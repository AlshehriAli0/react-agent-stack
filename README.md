# React Agent Stack

<p align="center">
  <a href="https://www.npmjs.com/package/create-react-agent-stack"><img src="https://img.shields.io/npm/v/create-react-agent-stack" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/create-react-agent-stack"><img src="https://img.shields.io/npm/dm/create-react-agent-stack" alt="npm downloads" /></a>
  <a href="https://github.com/AlshehriAli0/react-agent-stack/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/create-react-agent-stack" alt="license" /></a>
</p>

<img width="422" height="353" alt="image" src="https://github.com/user-attachments/assets/a9ab26c3-9ca4-41a1-80df-286f93917ce0" />

The React template that makes coding agents write production-grade React Native.

```bash
npx create-react-agent-stack@latest
```

## Why skills are not enough

A skill only helps on the turns it is loaded, and loading is the agent's call. It matches the turn against a one-line
description and guesses, so a correct, well-written skill still misses most of the turns it was written for. Beyond
that:

- Once loaded, it stays in context after a compaction, on work it has nothing to do with.
- Two skills on one topic disagree, and the agent picks.
- A skill can be wrong, and nothing checks it.

None of this fails a command, so the code still lands.

Plain React is not safer. Across eight models on the same React tasks, every model introduced new
issues, 17 to 67 per 100 trials, 77% of them bugs rather than taste.

[![New issues per 100 trials, eight models](https://raw.githubusercontent.com/AlshehriAli0/react-agent-stack/main/.github/assets/react-issues-per-100-trials.jpeg)](https://x.com/aidenybai/status/2077422965332037679)

Chart by [@aidenybai](https://x.com/aidenybai/status/2077422965332037679). React Native has far less training data and
much less headroom: a phone has a fraction of a laptop's compute power.

## How it works

Everything a command can check is a rule. Everything else is a doc.

|                   |                                                                                                                                        |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| **Deterministic** | 49 lint rules across 6 oxlint plugins, `react-doctor`, a React Compiler bailout check, types, tests. A failing rule cannot be skipped. |
| **Probabilistic** | 13 docs, one per topic, behind a router table. Each teaches one principle and why it holds.                                            |

`bun verify` runs seven checks: lint, format, types, tests, Expo config, docs, React Compiler. It also runs at the end
of every agent turn, so the agent gets the failure while it still holds the context that caused it. After five failed
attempts it stops blocking and explains the problem in plain words.

## Results

The same app, built twice by the same model from the same prompt. Once here, once in a plain `create-expo-app`.

|                                  | here, against plain Expo             |
| -------------------------------- | ------------------------------------ |
| React work for one keystroke     | **22x fewer re-renders**, 35x faster |
| clearing a search field          | **10x fewer re-renders**, 19x faster |
| `react-doctor` score             | **71% higher**                       |
| blind judge, six questions       | **2x the score**                     |
| right doc opened before any code | **100%**                             |

This is not a comparison of library lists. The two apps differ in the patterns as well, and the last row is where
those come from: the agent opened the right doc before writing code, every time.

[Read the eval](https://github.com/AlshehriAli0/react-agent-stack/blob/main/eval/README.md). Both finished apps, both
request texts, the frozen key and every script are committed, so each number can be checked against the code that
produced it.

## The stack

Bun · Expo · expo-router · React Compiler · TanStack Query · Legend State · LegendList · Unistyles · Nitro Modules ·
Nitro Fetch · MMKV · Turbo Image · Plain Text · Keyboard Controller · Reanimated · Gesture Handler · oxlint · oxfmt

Each is the faster option on a phone. An agent has barely seen some of them, and familiarity is not the deciding
factor: it has seen more React than any other library, and the chart above shows what it writes in React. So each of
the 13 docs takes one topic (React, lists, styling, and so on) and teaches the principle behind it with the
reasoning, which the agent can then apply to code the docs never mention. It reads the matching topic before it
writes.

## Your project

```
src/app/            expo-router screens
src/components/     themed primitives, the examples the agent copies
docs/               13 topics, routed by docs/index.md
tooling/            6 oxlint plugins, 49 rules
scripts/verify.ts   the gate
AGENTS.md           read by Claude Code, Codex and Cursor
```

```bash
bun ios                # run it
bun verify             # the gate, 7 checks
bun fix                # autofix lint and formatting
bun doctor             # react-doctor
bun compiler:check     # every component the React Compiler bailed on
```

## This repo

```
template/     what lands in your project
packages/     the create-react-agent-stack CLI
eval/         the eval: key, scripts, both finished apps
```

Pre-1.0. Issues welcome. MIT.
