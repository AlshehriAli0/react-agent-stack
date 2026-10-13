# ashStack react-agent

<p align="center">
  <a href="https://www.npmjs.com/package/@ashstack/create-react-agent"><img src="https://img.shields.io/npm/v/%40ashstack%2Fcreate-react-agent" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/@ashstack/create-react-agent"><img src="https://img.shields.io/npm/dm/%40ashstack%2Fcreate-react-agent" alt="npm downloads" /></a>
  <a href="https://github.com/AlshehriAli0/react-agent-stack/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/%40ashstack%2Fcreate-react-agent" alt="license" /></a>
</p>

<img width="422" height="353" alt="image" src="https://github.com/user-attachments/assets/a9ab26c3-9ca4-41a1-80df-286f93917ce0" />

The React template that makes coding agents write production-grade React Native.

```bash
bun create @ashstack/react-agent
```

The npm package is `@ashstack/create-react-agent`, replacing `create-react-agent-stack`.
If your package manager blocks recently published packages, wait for its configured release age or use a one-command override:

```bash
npx --min-release-age=0 --yes @ashstack/create-react-agent@latest
```

## Why skills are not enough

A skill only helps on the turns it is loaded, and the agent decides that by matching the turn against a one-line
description. So a correct, well-written skill still misses most of the turns it was written for. Beyond that:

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

An agent writes good code when it knows the right pattern and finds out immediately when it does not. So everything a
command can check is a rule, and everything else is a doc.

|              |                                                                                                                                           |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| **Enforced** | `@ashstack/lint`, `@ashstack/fmt`, Legend Doctor proven-change findings, compiler bailouts, types and tests.                              |
| **Taught**   | 13 docs, one per topic, behind a router table. Each teaches one principle and why it holds, so it applies to code the doc never mentions. |

`bun verify` checks lint, formatting, types, tests when present, Expo config, doc links, Legend Doctor and React Compiler.
Claude Code's Stop hook runs it automatically at the end of a turn. Codex and Cursor are instructed through `AGENTS.md`
to run it before finishing work. The Stop hook blocks failed checks for five attempts, then requires an explanation
of what remains broken.

## Results

These results belong to the frozen eval apps, before the shared-tooling migration; they have not been rerun for the current template.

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

[Read the eval](https://github.com/AlshehriAli0/react-agent-stack/blob/main/eval/README.md). Both finished apps, both
request texts, the frozen key and every script are committed, so each number can be checked against the code that
produced it.

## The stack

Bun · Expo SDK 57 · React Native 0.86 · expo-router · React Compiler · TanStack Query · Legend State · LegendList · Unistyles · Nitro Modules ·
Nitro Fetch · MMKV · Turbo Image · Plain Text · Keyboard Controller · Reanimated · Worklets · Gesture Handler · @ashstack/lint · @ashstack/fmt · React Doctor · Legend Doctor · Genie

The stack uses native modules and narrow state subscriptions. An agent has barely seen some of these libraries, though familiarity is not the deciding
factor: the chart above measures React, which it has seen more of than anything else. The docs cover both cases, and
the agent reads the matching topic before it writes.

Stack libraries and tooling are pinned to reviewed releases. Expo owns SDK-compatible React/RN versions; ashStack lint/fmt use compatible caret ranges. Legend State uses the newest published v3 release (`3.0.0-beta.48`), rather than npm’s older v2 `latest` tag.

Reanimated, Worklets, Keyboard Controller and TypeScript deliberately use reviewed releases newer than Expo's recommended versions, following Tree Wallet's setup. Those four are listed in `expo.install.exclude`; the generated project's checks validate their JavaScript/configuration integration. Native builds still need device testing.

## Your project

```
src/app/            expo-router screens
src/components/     themed primitives, the examples the agent copies
docs/               13 topics, routed by docs/index.md
oxlint.config.mts   shared ashStack rules and app-specific UI enforcement
oxfmt.config.mts    shared ashStack formatting
scripts/verify.ts   the gate
AGENTS.md           read by Claude Code, Codex and Cursor
```

```bash
bun ios                # run it
bun verify             # the gate, including proven Legend Doctor changes
bun fix                # autofix lint and formatting
bun doctor             # react-doctor
bun legend:doctor      # state/effect findings; candidates need source review
bun compiler:check     # every component the React Compiler bailed on
bun genie:hub          # start the Genie dev-tools hub
bun genie:status       # inspect connected apps
bun genie:tools        # list available inspection tools
```

Legend Doctor blocks only `change` findings in the gate; `candidate` findings need source review.
Plain Text's unified `Text` handles nesting and non-text children automatically. The themed primitive keeps
explicit fallback guards for unsupported props and text-decoration styles.

## This repo

```
template/     what lands in your project
packages/     the @ashstack/create-react-agent CLI
eval/         the eval: key, scripts, both finished apps
```

Pre-1.0. Issues welcome. MIT.
