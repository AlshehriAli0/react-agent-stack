# Does this scaffold make an agent write better code?

One model builds the same app three times from the same request:

| arm | what it starts from |
|---|---|
| `bare` | `create-expo-app --template default@sdk-58` as it comes, Expo's `AGENTS.md` and demo app included |
| `stack` | `bare`, plus the libraries the scaffold ships and their performance configuration, and nothing opinionated |
| `full` | `@ashstack/create-react-agent` as it ships |

`bare` to `stack` measures the libraries. `stack` to `full` measures the opinions: the docs, the rules, the gate and
the examples. Two questions, and the second only means something if the first holds.

1. **Do the docs get used?** The scaffold ships a router table. Did the agent open the right doc, before writing code?
2. **Is the code better?** Runtime work, counted code quality, lint against a frozen referee, and a blind judge.

This is eval 3. Eval 2 compared `bare` and `full` with a different builder and judge, and its numbers do not carry
over: its key, both apps and every transcript are at commit `fe0c977`.

## The short version

Pending, eval 3 not yet run.

| | `bare` | `stack` | `full` |
|---|---|---|---|
| right doc opened before any code | no docs to open | no docs to open | pending |
| React work for one keystroke | pending | pending | pending |
| judge score, median over six questions | pending | pending | pending |

## How it is run

17 features, two requests and one chore turn, the same text as eval 2, all in `checks.json` under `requests`. No human
help. All three finished apps go in `eval/apps/`, so every number can be checked against the code.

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

**The judge** is `claude-opus-5-5` through the Claude Code CLI, from an empty directory with no tools, no MCP server
and project settings only. Three pairings, `bare`-`stack`, `stack`-`full` and `bare`-`full`, six questions each, both
presentation orders: 36 calls. The builder and the judge come from different model families, so a judge preferring
code from its own model family is no longer a possible explanation for any verdict. Eval 2 could only disclose that.

**Runtime numbers** come from `genie-react` and `agent-device` driving each app on an iPhone 17 Pro simulator, now
including the turn-two interactions: keeping from the similar list, the kept panel, and removing from it with the
list underneath.

**Deterministic**, and repeats exactly on the same transcripts and trees: the router table, the code table, the
referee lint per rule module, the gate cycles, tokens, and the render and mount counts. Milliseconds and wall clock
move a few percent.

**Probabilistic**: the three builds, one agent turn each, and the judge. The judge is asked twice per question and its
scores are medians. The builds are not repeated.

---

## 1. Do the docs get used?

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

## 2. Is the code better?

Pending, eval 3 not yet run. Each table gets one column per arm, and every counted row two verdicts: `libraries`
(`bare` to `stack`) and `opinions` (`stack` to `full`).

### What React does per interaction

Pending. `perf.ts`, from `measure-renders.sh`.

### Code

Pending. `compare.ts`, from `measure.ts` on the parked apps.

### Lint against a frozen referee

Pending. One config, held outside every arm and frozen in `checks.json` under `referee`: the ashStack `reactNative()`
preset from `@ashstack/lint` 0.11.0 on oxlint 1.95.0, every module switched on explicitly and detection pinned to an
empty manifest, so no arm's dependencies change a rule. It runs at the end of every turn and is reported per rule
module. Modules about React, React Native or TypeScript in general are scored; modules about one library, and the
rules `checks.json` names as this project's taste, are described with no winner.

### The gate

Pending, `full` only. How many times the Stop hook blocked, and whether any turn hit the five-cycle cap and ended on a
gate that had stopped blocking.

### Cost

Pending. Wall clock and tokens per turn, no winner.

### The judge

Pending, eval 3 not yet run.

---

## Where this falls short

This is one build per arm. It shows the approach working or not and gives one measurement of it, not the size of the
effect. A row one arm wins here may go the other way across five runs.

The three arms split the difference in two, but not further. Nothing here separates the docs from the rules, the gate
or the examples inside the opinion layer.

The docs were rewritten between eval 2 and eval 3. Every required doc was checked to exist, and the twenty pairings
were not re-read against the new text. A pairing the rewrite weakened shows up as a router miss that is the key's
fault.

Sharper numbers: several models from more than one provider, several runs each averaged, more than one variant of the
app.

---

## Reference

**The requests.** The exact text sent to every arm is in `checks.json` under `requests`. Not in either request: the
load level of 5,000 items, any library, any file path, any doc name.

**Running it.**

```bash
bun run eval/scripts/fixtures.ts                     # the three starting states and the referee, in ~/ashstack-react-agent-eval/
bun run eval/scripts/probe.ts                        # proves the arms differ only in their layer, and the builder is isolated
bun run eval/scripts/run.ts --arm=bare --turn=one    # then --arm=stack, --arm=full; then --turn=two; then --chores
bun run eval/scripts/run.ts --park                   # source into eval/apps/
bun run eval/scripts/compare.ts                      # the code table, referee lint, gate and cost
bun run eval/scripts/router.ts                       # which docs opened, and when
bun run eval/scripts/judge.ts                        # 36 blind pairwise calls
bun run eval/scripts/doctor.ts                       # react-doctor reports, split by who wrote the file
eval/scripts/measure-renders.sh full com.example.full 4390   # per arm, after writing runs/<arm>/perf/driver.env
bun run eval/scripts/perf.ts                         # the per-interaction tables
```

`bun run eval/scripts/referee.ts <app-dir>` lints any tree against the referee on its own.
