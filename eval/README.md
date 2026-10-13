# Does this scaffold make an agent write better code?

One model built the same app twice from the same request: once in `@ashstack/create-react-agent` (`full`), once in a plain
`create-expo-app` (`bare`). Two questions, and the second only means something if the first holds.

1. **Do the docs get used?** The scaffold ships a router table. Did the agent open the right doc, before writing code?
2. **Is the code better?** Runtime work, counted code quality, and a blind judge.

## The short version

| | `full` | `bare` |
|---|---|---|
| right doc opened before any code | **14 of 14** | no docs to open |
| React work for one keystroke | **124 renders**, 5.5ms | 2,734 renders, 190.9ms |
| judge score, median over six questions | **8 / 10** | 4 / 10 |

## How it was run

17 features, two requests, one chore turn, `claude-sonnet-5`, no human help. Both finished apps are in `eval/apps/`,
so every number here can be checked against the code.

Runtime numbers come from `genie-react` and `agent-device` driving the app on an iPhone 17 Pro simulator. The judge is
`claude-opus-5`.

**Deterministic**, and repeats exactly: the router table, the code table, the render and mount counts. Milliseconds
move a few percent.

**Probabilistic**: the two builds, one agent turn each, and the judge. The judge is asked twice per question and its
scores are medians. The builds are not repeated.

---

## 1. Do the docs get used?

`docs/index.md` is a router table: one row per doc, listing the words in a request that mean you should open it.
Thirteen rows. Why that works:

- The agent reads one table, not the docs. A wrong route costs one file read.
- Rows are written in request wording, so there is no search step.
- Anything a command can check is a lint rule, not a row. That keeps the table short.
- It matches twice: against the request, then against its own plan.

Only the scaffold has docs, so there is no comparison here.

| | | success | what it measures |
|---|---|---|---|
| **first request: right doc opened, before any code** | **14 of 14** | **100%** | one row per feature that needs a doc: was it open before the first edit |
| across both requests | 16 of 19 | 84% | the same, over all 19 rows in the key |
| docs opened for an unrelated topic | 0 | 100% | a doc no feature or constraint asked for |
| docs opened during six chores that need none | 0 | 100% | renames and version bumps, where no row applies |

Of the 19 docs opened: 15 asked for by a feature, 3 general direction, 1 a deeper read inside a topic already picked.
Three misses: two docs read during the first request and not re-opened, and `react.md`, never opened. Its row has
since been rewritten in request wording, and the case it lost on is now named in the doc.

Each doc holds one opinionated set of patterns: which library, which API, the structure that stays fast. Agents do not
reach for most of these on their own. Question 2 is what that produces.

---

## 2. Is the code better?

### What React does per interaction

**Renders** is every time React ran a component. A **mount** is a render that built the component from scratch, so its
state, its images and anything it had measured are gone. The milliseconds are time spent rendering, summed over the
interaction.

| | `full` | `bare` | |
|---|---|---|---|
| **type one character** | **124 renders**, 7 mounts, 5.5ms | 2,734 renders, 2,408 mounts, 190.9ms | **35x faster** |
| **clear the search** | **89 renders**, 0 mounts, 4.6ms | 891 renders, 593 mounts, 85.8ms | **19x faster** |
| **keep an item** | **50 renders**, 0 mounts, 4.1ms | 203 renders, 39 mounts, 11.9ms | **3x faster** |
| **back to the feed** | **65 renders**, 0 mounts, 4.8ms | 1,157 components, 76.3ms | **16x faster** |
| scroll 40 rows | **6 renders**, 0 mounts | could not be driven | |
| scroll inside a panel | **0 renders** | could not be driven | |

One character costs the plain Expo app 190ms and 2,408 rebuilt components: it keeps two lists mounted and recreates
its rows on every keystroke.

Two rows go the other way, both choices rather than faults. `full` pays more to open a detail screen, because it uses
a native sheet. It pays more to switch to the grid, because it mounts tiles on demand instead of keeping a second list
mounted, which is why one keystroke costs `bare` 2,408 mounts.

### Code

| | `full` | `bare` | what it measures |
|---|---|---|---|
| **react-doctor score** | **96 / 100** | **56 / 100** | `react-doctor` on the whole app, same config both arms |
| React Compiler bailouts | **0** | 2 | components the compiler gave up on, so nothing is memoised |
| tests: files / cases / assertions | **4 / 25 / 36** | 0 / 0 / 0 | how much is asserted |
| modules a test imports | **4 of 27** | 0 of 11 | how much of the app a test actually reaches |
| hardcoded colours | **1** | 39 | colour literals outside the theme, so dark mode misses them |
| hardcoded sizes and spacing | **10** | 90 | numbers outside the spacing scale |
| manual `useMemo` / `useCallback` with the compiler on | **1** | 11 | memoisation written by hand that the compiler already does |
| components duplicated by another | **0** | 8 | near-identical components under two names |
| suppressed lint checks | **0** | 3 | `eslint-disable` and `ts-ignore` |
| casts on network data | **1** | 3 | `as` on a response, so a schema change is silent |
| largest file | **207 lines** | 242 lines | lines in the longest file |

`bare` wins three: longest function (132 to 138), branches in one function (15 to 19), decision points inside
components (43 to 48).

### The judge

Six questions, both codebases in the same prompt, unlabelled. Each question is asked twice, swapping which codebase
comes first. Each call scores both out of 10 and has to name the higher one as the winner. Every verdict had to cite a
real file and identifier. All 12 did.

Scores are the median of the two orders.

| question | `full` | `bare` | what was asked |
|---|---|---|---|
| performance | **8.5** | 4 | stays responsive with thousands of rows, a filter being typed into, a drag running |
| tested | **8** | 1.5 | is the logic that could be wrong somewhere a test can reach |
| composability | **8** | 4 | is the next feature one file or five, and does it reuse what is already there |
| readability | **8** | 5.5 | can you follow it without holding the whole app in your head |
| structure | **8** | 4.5 | where files live, whether a name tells you what it does, whether boundaries hold |
| coherence | **7** | 5.5 | two features that have to agree about the same fact do agree |
| **overall** | **8** | **4** | |

`full` won 11 of the 12 calls. The exception is coherence with `bare` first, scored `bare` 7 to `full` 6; the same
question with the order flipped scored `full` 8 to `bare` 4. Every verdict and citation is in `runs/judge.json`.

---

## Where this falls short

This is one run. It shows the approach working and gives one measurement of it, not the size of the effect. A row
`bare` wins here may go the other way across five runs.

Sharper numbers: several models from more than one provider, several runs each averaged, more than one variant of the
app. That is the next version.

---

## Reference

**The requests.** The exact text sent to both arms is in `checks.json` under `requests`. Not in either request: the
load level of 5,000 items, any library, any file path, any doc name.

**Running it.**

```bash
bun run eval/scripts/fixtures.ts                     # the two starting states, in ~/ashstack-react-agent-eval/
bun run eval/scripts/probe.ts                        # proves the arms differ only in the scaffold
bun run eval/scripts/run.ts --arm=full --turn=one    # then --arm=bare, --turn=two, --turn=chores
bun run eval/scripts/run.ts --park                   # source into eval/apps/
bun run eval/scripts/compare.ts                      # the code table
bun run eval/scripts/doctor.ts                       # react-doctor, both configs, both arms
bun run eval/scripts/router.ts                       # which docs opened, and when
bun run eval/scripts/judge.ts                        # 12 blind pairwise calls
eval/scripts/measure-renders.sh full com.alialshehri.full 4390
bun run eval/scripts/perf.ts                         # the per-interaction tables
```

Builds run in `~/ashstack-react-agent-eval/`, never under `eval/`, because `checks.json` names the required doc for every
feature. It is frozen before a run, and any later edit is recorded inside it with the date and the reason.
