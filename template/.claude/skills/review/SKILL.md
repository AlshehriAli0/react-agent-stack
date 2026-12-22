---
name: review
description: Review a diff through every lens. Use before a commit, push or pull request, or when asked to review code, a branch or a PR.
---

# Review

A **lens** is one review skill applied to the whole diff. Scope the work, run the lenses, then branch on whose work it is.

## 1. Scope

Name the slice and its author: uncommitted changes, a branch against its base, or a PR. When the commit hook sent
you here, the diff command it printed is the slice.

Done when one diff command shows the whole slice, new files included.

## 2. Lenses

Read each file by path, relative to this folder; some cannot be invoked by name:

- `../thermo-nuclear-review/SKILL.md` — bugs, breakage, security
- `../thermo-nuclear-code-quality-review/SKILL.md` — structure
- `../prune-tests/SKILL.md` — every test the slice adds or touches
- `../simplify/SKILL.md` — the smallest change that does the job

Add by what changed:

- Every `agent-docs/index.md` row the changed files match: check the diff against that doc.
- State or effects: `bun legend:doctor`, read with `node_modules/legend-doctor/skills/legend-doctor/SKILL.md`.
- Animation: `../improve-animations/AUDIT.md`, applied to the diff.
- Any other installed skill that covers the changed files.

Scale to the slice. A few lines: apply each lens yourself, in turn. A feature: one parallel read-only subagent per
lens where the harness has them, each given the diff command and its lens; otherwise in turn.

Check each finding against the code and keep the ones that hold.

Done when every applicable lens has covered the whole diff and each kept finding names a file and line.

## 3a. Our work: local changes, our branch, our PR

1. Fix every **actionable** finding: a bug, a security hole, a broken rule or needless code, in lines the slice
   changed. Report wider restructuring to the person and leave it undone.
2. Re-review the updated diff through the lenses. Return to 1 until a full pass finds nothing actionable.
3. Run `bun reviewed`: the full verify which, when green, records this exact tree as reviewed and lets commit, push
   and PR commands through. Where `package.json` has no `reviewed` script, run `bun verify`, or else the repo's
   tests, typecheck and lint. A failing check is a finding: go back to step 1 of this list.

Done when a clean pass and a green `bun reviewed` both describe the current tree. A later edit to anything but
Markdown reopens the review.

After three passes that still find something, or a check you cannot get green, stop and tell the person what is
left. They can commit from their own terminal, where no hook runs.

## 3b. Someone else's work

Stay read-only and report the findings with file and line. Asked to review it on GitHub, post one review: inline
comments on the lines, plus a short summary.

Done when the findings are reported, or that review is submitted.
