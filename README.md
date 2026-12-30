# ashStack react-agent

<img src="https://raw.githubusercontent.com/AlshehriAli0/react-agent-stack/main/.github/assets/header.svg" alt="React Agent Stack: vibe code React Native apps with production-grade performance" width="100%" />

<p align="center">
  <a href="https://www.npmjs.com/package/@ashstack/create-react-agent"><img alt="npm version" src="https://img.shields.io/npm/v/@ashstack/create-react-agent?color=%23111"></a>
  <a href="https://www.npmjs.com/package/@ashstack/create-react-agent"><img alt="npm downloads per month" src="https://img.shields.io/npm/dm/@ashstack/create-react-agent?color=%23111"></a>
  <a href="https://github.com/AlshehriAli0/react-agent-stack/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/AlshehriAli0/react-agent-stack/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="https://github.com/AlshehriAli0/react-agent-stack/blob/main/LICENSE"><img alt="license" src="https://img.shields.io/npm/l/@ashstack/create-react-agent?color=%23111"></a>
</p>

**Describe the app you want. Your AI agent builds it for iPhone and Android, and this keeps the agent on track.**

AI-built apps often have hidden bugs or feel slow. This starter gives your agent:

- **Guides** it reads before it writes code
- **Checks** that catch known mistakes, automatic in Claude Code and Codex
- **A review** it has to do before it saves its work

## Start

Paste this into Claude Code, Codex or Cursor:

```text
Ask me for an app name, and iPhone or Android.
Run `bun create @ashstack/react-agent@latest <name>`, read its AGENTS.md, and open the app in the simulator.
Install what's missing, and walk me through what only I can do.
Then have me start a new chat in that folder and run its build-new skill.
```

In the new chat, type `/build-new` (`$build-new` in Codex) and describe your idea. If it asks to trust the folder or its
hooks, say yes: they run the checks. iPhone apps need a Mac.

## Built with it

**[Najeeb (نجيب)](https://apps.apple.com/sa/app/id6835119383)**, Arabic party games. No. 1 free trivia app on the Saudi
App Store, December 2026.

[Add yours](https://github.com/AlshehriAli0/react-agent-stack/issues)

## Does it help?

The same AI built the same app twice:

|                                     | With this    | Without  |
| ----------------------------------- | ------------ | -------- |
| Screen update after typing a letter | **5.5 ms**   | 191 ms   |
| Code health score                   | **96 / 100** | 56 / 100 |
| Blind review by another AI          | **8 / 10**   | 4 / 10   |

One test, on an earlier version. [See the full test](https://github.com/AlshehriAli0/react-agent-stack/blob/fe0c977c1ab7b23d7a35bdbcd75334f24ae22f2e/eval/README.md).

## Why AI needs it

On [ReactBench](https://reactbench.com), the best AI model gets real React work right 54% of the time, and all 31 models
added new problems.

[![New issues added per 100 attempts at React work, for the top-ranked model from each of 11 labs. The lowest is Opus 5.5 with 39 and the highest is Gemini 3.8 Flash with 156.](https://raw.githubusercontent.com/AlshehriAli0/react-agent-stack/main/.github/assets/reactbench-new-issues.svg)](https://reactbench.com/blog)

---

Free and open source. [Get help](https://github.com/AlshehriAli0/react-agent-stack/issues) · [For developers](https://github.com/AlshehriAli0/react-agent-stack/blob/main/DEVELOPERS.md)
