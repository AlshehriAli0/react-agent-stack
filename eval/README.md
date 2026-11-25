# Does this scaffold make an agent write better code?

One model builds the same app three times from the same request:

| arm | what it starts from |
|---|---|
| `bare` | `create-expo-app --template default@sdk-58` as it comes, Expo's `AGENTS.md` and demo app included |
| `stack` | `bare`, plus the libraries the scaffold ships and their performance configuration, and nothing opinionated |
| `full` | `@ashstack/create-react-agent` as it ships |

`bare` to `stack` measures the libraries. `stack` to `full` measures the opinions: the docs, the rules, the gate and
the examples.

Code counts and judge scores describe the code. They do not show what it costs to own. This eval leads with
consequences instead:

1. **What does the next change cost, and what does it break?** Five follow-up requests on each finished app.
2. **Does the app do what was asked?** Every feature's tests, driven on the running app.
3. **How does it run?** React work and time per interaction on a simulator.

Each arm is built three times, and every number in `compare.ts` is the median of the three with the range beside it.

This is eval 3. Eval 2 compared `bare` and `full` with a different builder and judge, and its numbers do not carry
over: its key, both apps and every transcript are at commit `fe0c977`.

## The short version

Pending, eval 3 not yet run.

| | `bare` | `stack` | `full` |
|---|---|---|---|
| lines changed across the five follow-up changes | pending | pending | pending |
| tests that broke during those changes | pending | pending | pending |
| features passing on the running app, of 17 | pending | pending | pending |
| planted bugs caught by the arm's own tests | pending | pending | pending |
| React work for one keystroke | pending | pending | pending |
| right doc opened before any code | no docs to open | no docs to open | pending |

## How it is run

17 features, two requests and one chore turn, the same text as eval 2, all in `checks.json` under `requests`. Then
five change requests, one at a time. No human help. Every finished app goes in `eval/apps/`, so every number can be
checked against the code.

**The builder** is Codex CLI 0.172.0 running `gpt-6.2-sol` at reasoning effort `low`, one `codex exec --json` per
turn. Each arm runs under its own `CODEX_HOME` holding only a copy of `auth.json` and a `config.toml` the harness
writes, so the operator's own `AGENTS.md`, memories, MCP servers, plugins, rules and hooks never reach a build. Codex
reads `~/.agents/skills` from `$HOME` whatever `CODEX_HOME` says, so every skill there is disabled by path. The sandbox
is a permissions profile with network on that denies reading this repository, the other arms, the transcript stores and
scratch that quote the key, and the credentials that would fetch it from GitHub; `workspace-write` alone restricts
writes and not reads. The full arm's own `AGENTS.md` and its `.codex/hooks.json` Stop hook do apply:
its directory is marked trusted and hook trust is bypassed for the invocation, because the gate is part of what is
being measured. `probe.ts` checks all of this before turn one rather than assuming it, and searches for the key's and
the docs' text from inside each arm's sandbox.

**The transcript** is two files per turn: the `--json` stream (thread id and tokens) and the session rollouts Codex
writes, the turn's own and every sub-agent's. The rollouts record the model and effort of every turn, every message the
gate blocked with, and each command and file change with a wall-clock time, which is the clock `router.ts` reads.

**Builds run outside this repository**, in `~/ashstack-react-agent-eval/<arm>/app`, never under `eval/`, because
`checks.json` names the required doc for every feature. It is frozen before a run, and any later edit is recorded inside it with the
date and the reason.

**The next change.** After the chore turn, five follow-up requests in the same owner voice, frozen in `checks.json`
under `changes`: a currency setting every price and total must follow and that persists, the product data changing
shape (price split into pence and a currency, name into brand and name), keeping and removing while offline with a
sync when the network returns, a price sort and limit over the feed that must not make typing lag, and removing the
picture grid cleanly. Each is its own fresh `codex exec` on the arm's app in place, with the same isolation, sandbox,
time cap and validity checks as the turns. Per change the harness records the files touched and lines added and
removed (the git diff of that change alone, from a snapshot repository outside every arm root, lockfiles and build
output left out), wall clock, tokens, gate cycles (`full` only, since only `full` has a gate), and whether the app
typechecks with its own checker (`tsc` in `bare` and `stack`, `tsrs` in `full`) and bundles with
`expo export --platform ios --clear`, before and after. No device is involved in any of it.

**Acceptance.** `accept.ts` drives the running app on the simulator through `agent-device` and grades every test in
`checks.json` features, and each change request's own tests, as pass, fail or unreachable. Each arm's interface is
different, so the driver is a model: `claude-opus-5-5`, the judge's family and never the builder's, through the Claude
Code CLI from an empty directory with project settings only, no MCP server and no source code. It is told one feature's
line and its tests, and nothing about the arm. Its one command is `./ad`, a client of a server `accept.ts` runs outside
the driver's directory, which allows only driving and reading the open app, refuses any flag that picks another target
or reads or writes a file, hides the bundle id, counts steps against a fixed budget of 25 per test, and logs every
command and its output. Bash is allowed for `./ad` alone and Read for `evidence/` alone; a dry run that tried `cat`,
`ls ..`, `env`, command substitution, chaining and redirects outside the directory had every one refused. A pass or a
fail must cite a step `./ad` ran, and a pass one that succeeded; the logged step is the evidence, and anything else is
recorded as unreachable. Before each feature the app's state is cleared and it is relaunched. Tests that are instrument
readings, such as renders per keystroke, are left to the instrument that reads them. A **regression** is a test that
passed in the complete acceptance run for the step just before a change and does not pass after it.

Every step records a snapshot of the tree it left, and the next step and every acceptance run record any file in which
the tree they start on differs from it, such as a prebuild writing `app.json`. `compare.ts` prints those files beside
the numbers, and leaves a build of a step that is not valid out of every number from that step.

**Planted bugs.** `mutants.ts` plants one bug per target in a copy of each parked app: the kept total, the
reconciliation rule (the two the key always named), page deduplication, search narrowing and the last save winning. The
planter is the judge's model, shown the code without its tests and blinded as the judge's input is, and it answers with
one exact edit. A bug counts if the copy still typechecks and the arm's own suite passed without it, and it is caught if
that suite then fails.

**Three builds per arm.** `fixtures.ts`, `probe.ts`, `run.ts`, `judge.ts`, `accept.ts` and `mutants.ts` take
`--rep=<1|2|3>`. Rep 1 is the build above; reps 2 and 3 are fresh fixtures in `~/ashstack-react-agent-eval/<arm>-r2/`
and `-r3/` with their own `CODEX_HOME`, `TMPDIR` and bun install cache, run through the same turns and changes, with
results in `eval/runs/<arm>-r<k>/`. Every type check, bundle and test run gets a fresh `TMPDIR`, so no Metro, Babel or
Jest cache crosses an arm or a rep.
`compare.ts` prints each number as the median across the reps with the minimum and maximum. `router.ts`, `doctor.ts`
and `perf.ts` read rep 1 only.

**The judge** is `claude-opus-5-5` through the Claude Code CLI, from an empty directory with no tools, no MCP server
and project settings only. Three pairings, `bare`-`stack`, `stack`-`full` and `bare`-`full`, six questions each, both
presentation orders: 36 calls per rep. The builder and the judge come from different model families, so a judge
preferring code from its own model family is no longer a possible explanation for any verdict.

**Runtime numbers** come from `genie-react` and `agent-device` driving each app on an iPhone 17 Pro simulator, now
including the turn-two interactions: keeping from the similar list, the kept panel, and removing from it with the
list underneath.

**Deterministic**, and repeats exactly on the same transcripts and trees: the router table, the code table, the
referee lint per rule module, the gate cycles, tokens, each change's diff and build result, whether a kept planted bug
is caught, and the render and mount counts. Milliseconds and wall clock move a few percent.

**Probabilistic**: the builds, one agent turn per step, which is why each is repeated three times; the judge, asked
twice per question with its scores taken as medians; the acceptance driver, whose path through an app differs between
runs even though every grade it gives is checked against a step it logged; and the planter's choice of where to put
each bug, which is kept so the tests can be re-run on the same bugs.

---

## 1. What the next change costs

Pending, no change request has run. `compare.ts`, from `run.ts --change=<n>` and `accept.ts --after=change-<n>`.

| per change, median of three builds | `bare` | `stack` | `full` |
|---|---|---|---|
| files touched | pending | pending | pending |
| lines added / removed | pending | pending | pending |
| minutes, tokens | pending | pending | pending |
| gate cycles | no gate | no gate | pending |
| typechecks and bundles after | pending | pending | pending |
| the change's own tests passing | pending | pending | pending |
| **regressions**: tests that passed before it and fail after | pending | pending | pending |

One table per change: the currency setting, the product data reshaped, offline keeping, the price sort and limit, and
removing the grid.

---

## 2. Does the app do what was asked?

Pending. `accept.ts` on the running app, after turn two and after each change.

| | `bare` | `stack` | `full` |
|---|---|---|---|
| features passing, of 17 | pending | pending | pending |
| tests passing | pending | pending | pending |
| tests the driver could not reach | pending | pending | pending |
| planted bugs caught by the arm's own tests, of 5 | pending | pending | pending |

Offline tests need the operator's own network switch, `ACCEPT_OFFLINE_ON` and `ACCEPT_OFFLINE_OFF`, because the
simulator has no per-app one. Without it they are unreachable on every arm alike.

---

## 3. How it runs

Pending. `perf.ts`, from `measure-renders.sh`: renders, mounts and milliseconds for each of the twelve scripted
interactions. Scrolling is `scroll-40-rows`, read as renders and the worst single commit, because frame drops cannot be
measured on a simulator; launch time was dropped for the same reason. Both are in `checks.json` under
`rows._removedBeforeAnyNumberExisted`.

---

## 4. Do the docs get used?

Pending, eval 3 not yet run.

`agent-docs/index.md` is a router table: one row per doc, listing the words in a request that mean you should open it.
Only `full` has docs, so this has one arm and no comparison. `router.ts` prints "not applicable rather than zero" for
`bare` and `stack`.

| | `full` | what it measures |
|---|---|---|
| first request: right doc opened, before any code | pending | one row per feature that needs a doc: was it open before the first edit |
| across both requests | pending | the same, over all 19 rows in the key |
| docs opened for an unrelated topic | pending | a doc no feature or constraint asked for |
| docs opened during six chores that need none | pending | renames and version bumps, where no row applies |

---

## Where this falls short

Three builds per arm gives a range, not a confidence interval. A difference inside the range is not a difference.

The three arms split the difference in two, but not further. Nothing here separates the docs from the rules, the gate
or the examples inside the opinion layer.

The acceptance driver and the bug planter are models. Every grade the driver gives has to point at a step it logged,
and every bug the planter chooses is kept and checked to compile, but a different run could take a different path
through an app or put a bug somewhere else.

The docs were rewritten between eval 2 and eval 3. Every required doc was checked to exist, and the twenty pairings
were not re-read against the new text. A pairing the rewrite weakened shows up as a router miss that is the key's
fault.

Sharper numbers: several models from more than one provider, more than one variant of the app.

---

## Appendix: the code, the lint, the gate, the cost of the turns, and the judge

Pending, eval 3 not yet run. These describe the code rather than its consequences. Each counted row gets one column per
arm and two verdicts, `libraries` (`bare` to `stack`) and `opinions` (`stack` to `full`).

**Code.** `compare.ts`, from `measure.ts` on the parked apps.

**Lint against a frozen referee.** One config, held outside every arm and frozen in `checks.json` under `referee`: the
ashStack `reactNative()` preset from `@ashstack/lint` 0.11.0 on oxlint 1.95.0, every module switched on explicitly and
detection pinned to an empty manifest, so no arm's dependencies change a rule. It runs at the end of every turn and
every change and is reported per rule module. Modules about React, React Native or TypeScript in general are scored;
modules about one library, and the rules `checks.json` names as this project's taste, are described with no winner.

**The gate.** `full` only. How many times the Stop hook blocked, and whether any turn hit the five-cycle cap and ended
on a gate that had stopped blocking.

**Cost of the turns.** Wall clock and tokens per turn, no winner.

**The judge.** `judge.ts`, the overall score per pairing, median across reps.

---

## Reference

**The requests.** The exact text sent to every arm is in `checks.json` under `requests` and `changes`. Not in any
request: the load level of 5,000 items, any library, any file path, any doc name.

**Running it.** Each block runs once per rep; `--rep=1` is the default.

```bash
bun run eval/scripts/fixtures.ts --rep=1             # the three starting states and the referee, in ~/ashstack-react-agent-eval/
bun run eval/scripts/probe.ts --rep=1                # proves the arms differ only in their layer, and the builder is isolated
bun run eval/scripts/run.ts --arm=bare --turn=one    # then --arm=stack, --arm=full; then --turn=two; then --chores
bun run eval/scripts/run.ts --park                   # source into eval/apps/
bun run eval/scripts/router.ts                       # which docs opened, and when
bun run eval/scripts/judge.ts                        # 36 blind pairwise calls
bun run eval/scripts/doctor.ts                       # react-doctor reports, split by who wrote the file
eval/scripts/measure-renders.sh full com.example.full 4390   # per arm, after writing runs/<arm>/perf/driver.env
bun run eval/scripts/perf.ts                         # the per-interaction tables

# acceptance after the turns, one arm at a time on the simulator, the app running the tree the step left
bun run eval/scripts/accept.ts --arm=bare --bundle=<id>       # --after defaults to the latest finished step
bun run eval/scripts/mutants.ts                               # planted bugs against each arm's own tests, before any change

# the five changes, in order, each followed by acceptance on the reloaded app
bun run eval/scripts/run.ts --arm=bare --change=1             # then 2 to 5; every arm
bun run eval/scripts/accept.ts --arm=bare --bundle=<id> --after=change-1

# reps 2 and 3: the same, with --rep=2 or --rep=3 on fixtures, probe, run, judge, accept and mutants
bun run eval/scripts/compare.ts                               # every table, median and range across reps
```

`bun run eval/scripts/referee.ts <app-dir>` lints any tree against the referee on its own.
