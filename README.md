# ashStack react-agent

<img src="https://raw.githubusercontent.com/AlshehriAli0/react-agent-stack/main/.github/assets/header.svg" alt="React Agent Stack: vibe code React Native apps with production-grade performance" width="100%" />

**Describe the app you want. Your AI agent builds it for iPhone and Android, and this project keeps the agent on track.**

AI writes app code quickly, but a lot of it has hidden bugs or feels slow on a phone. This is a starting point for your
app that shows the AI how to build it well, then checks its work automatically. You don't need to know how to code.

It works with Claude Code and Codex, where the checks run by themselves, and with Cursor, which is told to run them.

## Built with it

**[Najeeb (نجيب)](https://apps.apple.com/sa/app/id6835119383)**: eleven Arabic party games for family and friends.
No. 1 free trivia app on the Saudi App Store, December 2026.

Made something with it? [Send us the store link](https://github.com/AlshehriAli0/react-agent-stack/issues)
and we'll add it.

## Start your app

1. **Install the phone tools.** Get [Xcode](https://developer.apple.com/xcode/) for iPhone apps, which needs a Mac, or
   [Android Studio](https://developer.android.com/studio) for Android apps. Both are free.

2. **Paste this into your AI agent.** Change `my-app` to your app's name, in lowercase with dashes instead of spaces.

   ```text
   Run `bun create @ashstack/react-agent my-app` to make me a new app.
   If Bun isn't installed, install it from bun.sh first.
   Then open the app in the iPhone simulator.
   ```

   The simulator is a phone on your computer screen. For Android, ask for the Android emulator instead. The first start
   is slow, and later ones are much faster.

3. **Open the new `my-app` folder in your agent and start a new chat.** The guides and checks only work from inside that
   folder. If the agent asks whether you trust the folder or its hooks, say yes, because the hooks run the checks.

4. **Say what you want.** Start with one screen:

   > Build a habit tracker. The first screen lists today's habits, and tapping one marks it as done.

Then try it, and say what to change in your own words: "the list feels slow", "make the text bigger", "help me put this
on the App Store".

## What it does for you

1. **Teaches the AI.** Your app comes with 14 short guides on things like smooth lists, animations and typing. The AI
   opens the ones that match your request before it writes code.
2. **Checks the work.** Automatic checks look for known mistakes, and the AI has to fix what they find. If it can't, it
   has to tell you what's still broken.
3. **Makes the AI review itself.** It can't save finished work to your project's history until it has reviewed it.

The checks catch many mistakes, not all of them, so try each new feature yourself.

## Does it help?

We asked the same AI to build the same app twice: once with this project, and once with the standard starter.

|                                              | With this project | Without it |
| -------------------------------------------- | ----------------- | ---------- |
| Updating the screen after you type a letter  | **5.5 ms**        | 191 ms     |
| Updating the screen after you clear a search | **4.6 ms**        | 86 ms      |
| Automated code health score                  | **96 / 100**      | 56 / 100   |
| Blind review by another AI                   | **8 / 10**        | 4 / 10     |

For the times, lower is better: 1,000 ms is one second. For the scores, higher is better. This was one test on an
earlier version, so take it as a good sign, not a promise. [See the full test](https://github.com/AlshehriAli0/react-agent-stack/blob/fe0c977c1ab7b23d7a35bdbcd75334f24ae22f2e/eval/README.md).

## Why AI needs the help

[ReactBench](https://reactbench.com) tests AI models on real work with React, the technology behind these apps. As of
December 2026, the best model gets it right 54% of the time.

All 31 models also added new problems to the code: between 39 and 156 for every 100 tries. Nine in ten were bugs or
security problems.

[![New issues added per 100 attempts at React work, for the top-ranked model from each of 11 labs. The lowest is Opus 5.5 with 39 and the highest is Gemini 3.8 Flash with 156.](https://raw.githubusercontent.com/AlshehriAli0/react-agent-stack/main/.github/assets/reactbench-new-issues.svg)](https://reactbench.com/blog)

## Questions

**Is it free?** Yes, and it's open source. You pay for your AI agent, and Apple and Google charge for the developer
accounts you need to publish.

**Do I need a Mac?** For iPhone apps, yes. For Android apps, you need Android Studio instead.

**Can I add it to an app I already have?** No, it's for starting new apps.

**How do I get newer guides and checks later?** Open the Terminal app in your app's folder and run `bun agent:update`. It
keeps your changes.

**Something isn't working?** Paste the error into your agent first. If that doesn't fix it,
[open an issue](https://github.com/AlshehriAli0/react-agent-stack/issues).

---

Developers: how it works, the stack and every command are in
[the developer guide](https://github.com/AlshehriAli0/react-agent-stack/blob/main/DEVELOPERS.md).
