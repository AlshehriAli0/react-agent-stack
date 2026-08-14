# React Agent Stack

<p align="center">
  <a href="https://www.npmjs.com/package/create-react-agent-stack"><img src="https://img.shields.io/npm/v/create-react-agent-stack" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/create-react-agent-stack"><img src="https://img.shields.io/npm/dm/create-react-agent-stack" alt="npm downloads" /></a>
  <a href="https://github.com/AlshehriAli0/react-agent-stack/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/create-react-agent-stack" alt="license" /></a>
</p>

<img width="422" height="353" alt="image" src="https://github.com/user-attachments/assets/a9ab26c3-9ca4-41a1-80df-286f93917ce0" />

An Expo scaffold that makes an agent write good React Native code without being asked to.

```bash
npx create-react-agent-stack@latest
```

No runtime, no dependency on this project, nothing phones home.

## The problem

You have skills installed. Your agent still writes bad code.

- A skill only helps on the turns it is invoked, and most turns do not invoke one.
- Once loaded it stays in context after a compaction, on work it has nothing to do with.
- Two skills on one topic disagree, and the agent picks.
- A skill can simply be wrong, and nothing checks it.

None of them fail a command, so nothing stops the code from landing.

Plain React is not the safe part either. Across eight models on the same React tasks, every one introduced new issues,
17 to 67 per 100 trials, and 77% of them were bugs rather than taste.

[![New issues per 100 trials, eight models](https://raw.githubusercontent.com/AlshehriAli0/react-agent-stack/main/.github/assets/react-issues-per-100-trials.jpeg)](https://x.com/aidenybai/status/2077422965332037679)

Chart by [@aidenybai](https://x.com/aidenybai/status/2077422965332037679). React Native is the same job with much less
training data, and it punishes the same mistakes harder: a phone has a fraction of a laptop's CPU and a JS thread it
shares with the platform. The margin where bad code still feels fine is much narrower than on the web.

## What this is

An opinionated library set, **49 project lint rules**, and a documentation architecture the agent routes through
before it answers. Every choice comes from production work.

## Two halves

Everything a command can check is a rule. Everything else is a doc.

|                   |                                                                                                                                        |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| **Deterministic** | 49 lint rules across 6 oxlint plugins, `react-doctor`, a React Compiler bailout check, types, tests. A failing rule cannot be skipped. |
| **Probabilistic** | 13 docs behind one router table: which library, which API, where state lives, how data flows. Patterns no command can check.           |

## The loop

`bun verify` runs seven checks: lint, format, types, tests, Expo config, docs, React Compiler. It also runs at the
end of every agent turn, so the agent gets the failure while it is still holding the context that caused it.

After five red turns it stops and explains the problem in plain words.

## What it measures

The same app, built twice by the same model from the same words. Once here, once in a plain `create-expo-app`.

|                                  | here, against plain Expo             |
| -------------------------------- | ------------------------------------ |
| React work for one keystroke     | **22x fewer re-renders**, 35x faster |
| clearing a search field          | **10x fewer re-renders**, 19x faster |
| `react-doctor` score             | **71% higher**                       |
| blind judge, six questions       | **2x the score**                     |
| right doc opened before any code | **100%**                             |

[Read the eval](https://github.com/AlshehriAli0/react-agent-stack/blob/main/eval/README.md): both finished apps, both request texts, the frozen key and every script are
committed, so each number can be checked against the code that produced it.

## The stack

Bun · Expo · expo-router · React Compiler · TanStack Query · Legend State · LegendList · Unistyles · Nitro Modules ·
Nitro Fetch · MMKV · Turbo Image · Plain Text · Keyboard Controller · Reanimated · Gesture Handler · oxlint · oxfmt

Each is the faster option on a phone, and most shipped after the training data: an agent reaches for `useState`,
`fetch` and `StyleSheet.create` instead, and gets the API wrong when it does pick the right library. So the choice is
made here, and every doc carries the current API and the best way to use it.

## In your project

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

## In this repo

```
template/     what lands in your project
packages/     the create-react-agent-stack CLI
eval/         the eval: key, scripts, both finished apps
```

Pre-1.0. Issues welcome. MIT.
