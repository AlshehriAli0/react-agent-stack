# The rules here are enforced by commands, not by this file

An Expo app built with ashStack react-agent. Most rules are lint messages, and each finds you at the line where it
matters.

The stack is fixed: **react-native-unistyles** for styling, **Legend State** for client state,
**TanStack Query** for server state, **Legend List** for lists, **Reanimated** with
**react-native-worklets** for animation, **@expo/ui** for native controls. Replacing one, or adding a second
library for the same job, is the person's decision: bring them the problem as a proposal.

Build on what is installed before writing your own or adding a package.

The app has no external consumers. When a shape is wrong, change it and every caller in the same change. Write the
simplest thing that fully meets what was asked: a wrapper, an option or a helper earns its place at its second
caller.

## Commands

`bun` only: another package manager's lockfile changes what installs.

- `bun verify` — the gate. Done means it passes; no CI catches more. Claude Code and Codex run it when a turn
  ends; in any other agent, run it before you finish.
- `bun fix` — every safe autofix. Run it before hand-editing anything the linter flagged.
- `bun legend:doctor` — state and effect findings, before and after a state change. Read
  `node_modules/legend-doctor/skills/legend-doctor/SKILL.md` before acting on one. The gate blocks `change`
  findings; a `candidate` needs proof from the source it names.
- `bun doctor` — React Doctor, outside the gate.
- `bun agent:update` — the person runs it, for the newest docs, skills, scripts, hooks and lint. Suggest it when an
  agent doc names an API the installed types do not have.

**Review before every commit and PR**: run the `review` skill (`.agents/skills/review/SKILL.md`), which ends
in `bun reviewed`. A hook holds `git commit`, `git push` and `gh pr create|merge` until then; where no hook runs,
holding them is yours.

The gate cannot see a layout, a dropped frame or a re-render storm. Driving the finished feature on a device
against its spec does — `agent-docs/testing/agentic-testing.md`. It takes minutes and it is the person's call, so
offer once the feature works and the gate is green, and name what stays unverified if they decline.

## Skills

They live in `.agents/skills/`, mirrored in `.claude/skills/`. Codex lists them by name only, so open the `SKILL.md`.

- **The person's to invoke**: `build-new`, `new-feature`, `fix`.
- **Read and drive the running app**: `genie`, and `agent-device`, always run as `bunx agent-device`.
- **Loop until a cause is proven and gone**: `diagnose`, then `diagnose-fix-loop`.
- **Turn a request into a spec**: `grilling`, `domain-modeling`.
- **Before a commit**: `review`, which runs the other review skills as its lenses.

## Read `agent-docs/index.md` before you answer

A plan or a question given without the matching doc is wrong the same way the code would have been, and nothing
opens the doc for you. Match every row twice: against the words in the request, then against your own plan. "Show my
saved recipes" contains no list, no fetch and no component, and needs all three.

The rows that match most work, inlined here to save the hop:

- **a screen, a button, a card, a form, a variant, a prop** → read `agent-docs/components.md` before writing the
  component. One component with five booleans is thirty-two states and the rewrite everyone pays for later.
- **fetching, an API, saving, caching, refetching, offline, logging in, a spinner** → read
  `agent-docs/server-state/index.md` before the first request. A key written at a call site is two caches for the
  same data and nothing stable to invalidate.
- **a list, a feed, a chat, scrolling, blank rows, a row showing the wrong data** → read
  `agent-docs/lists/index.md` before building the list. A recycled row keeps its state and gets a new item.
- **colour, spacing, dark mode, a shadow, a corner, a font, right-to-left** → read `agent-docs/styling.md` before
  the first style. A number that is not a token is a number nobody can find again.
- **slow, janky, laggy, stuttering, dropped frames, a slow launch** → read `agent-docs/performance/index.md` before
  changing anything. Most guesses about what is slow are wrong, and an unmeasured fix buys nothing.

Most requests match no row, and looking is the whole job.

## Things that cost an hour

- **A `baseUrl` in a tsconfig kills type-aware linting silently.** Every type-aware rule then stops finding
  anything, and the gate still passes.
- **On this stack a remembered API is usually a version behind.** The installed types in `node_modules` are the
  current one, and the official docs each doc links to are the second opinion. Read both before concluding that a
  library cannot do something: a workaround for a capability that already shipped is the most expensive way to be
  wrong here.
- **A patch forces a new build and can never ship as an update**, so it is never the quick option.
- **`ios/` and `android/` are generated, and every `prebuild` recreates them.** Native changes go in
  `app.config.ts` or a config plugin.

## When the gate fails

The message names the fix and the reason. You get five attempts; after that the gate stops blocking, and the
person needs to hear what is broken, what you tried and what you would need. `bun rethink` grants three more when
they ask you to keep going, and those are for a **different approach**.

## After installing a package

A package with native code looks broken until the app is rebuilt.

- **Native code, or the first run of the project**: `bun prebuild:ios`, then `bunx expo run:ios`. The same for Android.
  `bun ios` is the person's: it waits for them to pick a device.
- **JavaScript only**: stop the Metro server and start it again with `bun start`.

## Where things go

Utils in `src/utils`, hooks in `src/hooks`, data access in `src/api/<feature>/` split across
`.types .requests .keys .queries .mutations`, screens in `src/app/` as expo-router routes, primitives in
`src/components/ui/`, one folder per screen under `src/components/`, and a self-contained subsystem in
`src/modules/<name>/`. Tests go in a `test/` folder beside the code they cover. A folder under
`components/` never grows its own `utils/` or `lib/`.

Import through aliases rather than a relative climb, and import a module from its barrel rather than a file
inside it. What shape a module should be once it has earned its own folder is `agent-docs/structure.md`.

## Before you patch a dependency

Search first: the package's GitHub issues, its open pull requests, then the web. Patch only from a fix that
exists upstream and has not shipped, and record the link. If the fix has shipped, upgrade instead.
