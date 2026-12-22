# The rules here are enforced by commands, not by this file

An Expo app built with ashStack react-agent. Almost everything that would normally be written in a file like this
is a lint message instead, and it will find you at the line where it matters.

The stack is fixed: **react-native-unistyles** for styling, **Legend State** for client state,
**TanStack Query** for server state, **Legend List** for lists, **Reanimated** with
**react-native-worklets** for animation, **@expo/ui** for native controls. Bring a problem with one of them
to the person as a proposal — removing a chosen dependency is their decision, not a fix, and a second
library for the same job is the failure this list exists to prevent.

Build on what is installed before writing your own or adding a package. Most of what a feature needs is
already in `package.json`, and a hand-rolled version of it is code the person now owns and nobody maintains.

This app has one user and no external consumers, so the only contract is the one in front of you. When a
shape is wrong, change it and change its callers — a compatibility path, a deprecated alias or a second code
path kept "just in case" is permanent complexity bought for a caller that does not exist. Write the simplest
thing that fully meets what was asked: one wrapper, one config option or one helper with a single caller is
a concept the next reader learns for nothing.

## Commands

`bun` only — the lockfile is `bun.lock`, and a second package manager's lockfile changes what actually
installs.

- `bun verify` — the gate. Claude Code and Codex run it when a turn ends; in any other agent, run it before you
  finish.
- `bun legend:doctor` — inspect state/effect findings before and after state changes. The gate blocks only
  `change` findings. Read the named source for `candidate` findings; do not convert them without proof.
- `bun doctor` — React Doctor’s complementary React/native diagnostics.
- `bun agent:update` — pulls the newest `AGENTS.md`, agent docs, skills, scripts, hooks and lint. Anything
  edited in this project is left alone and listed. The person runs it; suggest it when an agent doc names an API the
  installed types do not have.
- `bun genie:hub` — start the hub for the installed Genie native dev tools; `genie:status` shows connected apps.
- `bun fix` — applies every safe autofix. Do this before hand-editing anything the linter flagged.

Done means `bun verify` passes. No CI catches more.

**Review before every commit and PR**: run the `review` skill (`.agents/skills/review/SKILL.md`), which ends
in `bun reviewed`. A hook holds `git commit`, `git push` and `gh pr create|merge` until then; where no hook runs,
holding them is yours.

The gate cannot see a layout, a dropped frame or a re-render storm. Driving the finished feature on a device
against its spec is what does — `agent-docs/testing/agentic-testing.md`. It takes minutes and it is the person's
call, so offer once the feature works and the gate is green, and name what stays unverified if they decline.

Fifteen skills ship in `.claude/skills/`, mirrored in `.agents/skills/`. Three are the person's to invoke and
never yours — `build-new`, `new-feature`, `fix` — each ending in a spec under `specs/` before any code. You call
the rest: `agent-device` and `genie` drive and read a running app, `diagnose` and `diagnose-fix-loop` loop until
a proven cause is fixed, `grilling` and `domain-modeling` turn a request into a spec, and `review` runs the
`simplify`, `prune-tests`, `improve-animations` and two `thermo-nuclear` lenses. Codex lists skills by name only,
so open the `SKILL.md`. Run `agent-device` with `bunx agent-device`, never a global install, whatever a skill
says. Read `node_modules/legend-doctor/skills/legend-doctor/SKILL.md` before acting on state/effect findings.

## Read `agent-docs/index.md` before you answer

Match its rows against the words in the request — a list, a gesture, dark mode, a slow launch, an API call,
a crash. One screen, one row per doc. Nothing opens it for you, so a missed row is a bug the gate cannot
catch, and a plan or a question you give without the row is wrong the same way the code would have been.

Then match a second time, against your own plan. A feature request names the outcome, not the parts: "show
my saved recipes" contains no list, no fetch and no component, and needs all three. Answer yes or no to
every row — both passes end at the bottom of the table, not at the first row that matches.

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
- **On this stack a remembered API is usually a version behind.** The installed types in `node_modules` are
  the current one, and the official docs each doc links to are the second opinion. This cuts both ways:
  before concluding a library cannot do something, read its types and its docs rather than working around
  the gap. Building a workaround for a capability that already shipped is the most expensive way to be
  wrong here.
- **A patch forces a new build and can never ship as an update**, so it is never the quick option.
- **`ios/` and `android/` are generated, and every `prebuild` recreates them.** Native changes go in
  `app.config.ts` or a config plugin; an edit inside either folder is gone at the next prebuild.

## When the gate fails

Read the message: it names the fix and the reason, so it is usually enough on its own.

You get five attempts. After that the gate stops blocking and you must tell the person what is broken, in
plain language they can act on, what you tried, and what you would need. If they ask you to keep going, run
`bun rethink` first: it grants three more attempts, and it is only worth spending on a **different
approach** — repeating a fix that failed five times is not a new attempt.

## After installing a package

Which one you need depends on whether the package has native code, and getting it wrong looks like the
package not working at all.

- **Native code, or the first run of the project**: `bun prebuild:ios`, then `bun ios`. The same with `:android`.
- **JavaScript only**: no rebuild. Stop the Metro server and start it again with `bun start`.

Run `prebuild` deliberately, never from a script or a check.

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
