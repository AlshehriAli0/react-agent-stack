# Working on the scaffold

This repository generates projects: everything under `template/` ships to someone else's app, where coding agents
read it. `DEVELOPERS.md` maps the folders.

## Writing for agents is mandatory

Before writing or editing any text an agent reads, load the `mattpocock-skills:writing-for-agents` skill. Without
it installed, read
[its source](https://github.com/mattpocock/skills/blob/main/skills/productivity/writing-for-agents/SKILL.md) and
follow that.

Text an agent reads here:

- `template/AGENTS.md`, `template/agent-docs/`, and this file
- the skills this repository owns: `build-new`, `new-feature`, `fix`, `review`
- messages a script or hook prints: `template/scripts/`, and every `message` in `template/oxlint.config.mts`

Done when every sentence you added or changed passes the skill's tests (it changes behaviour, it is the only home for
its meaning, no command or config already says it, it names the target behaviour) and
`cd template && bun run scripts/check-docs.ts` prints `docs: ok`.

A rule a command can check belongs in `template/oxlint.config.mts` or `@ashstack/lint`. Add it there and delete the
sentence.

## Skills

`template/.claude/skills/` and `template/.agents/skills/` are mirrors: make every change in both. Skills listed in
`template/skills-lock.json` are vendored, so their fixes go upstream and arrive through the `skills` CLI.
