// The builder, Codex CLI, isolated from the operator's own Codex setup, and the
// readers for what it leaves behind.
//
// Isolation is a dedicated CODEX_HOME per arm, holding a copy of auth.json and a
// config.toml this file writes. Nothing else from ~/.codex reaches a build: not its
// AGENTS.md, its memories, its MCP servers, its plugins or its rules. Eval 2 did the
// same job for Claude Code with --setting-sources project and --strict-mcp-config.
//
// --ignore-user-config is not used, because the only config.toml it would skip is
// the one written here. What it cannot reach is ~/.agents/skills: Codex reads that
// root from $HOME whatever CODEX_HOME says. Every SKILL.md under it is disabled by
// path, which leaves an arm's own .agents/skills untouched even where a name is the
// same. probe.ts reads the skill roots each arm actually sees, so this is checked
// rather than assumed.
//
// Project-level config still applies, on purpose. The full arm's AGENTS.md and its
// .codex/hooks.json Stop hook are the treatment: the arm directory is marked trusted
// and hooks run without a persisted trust review, which is what
// --dangerously-bypass-hook-trust does for this one invocation.
//
// Two artefacts per turn. `codex exec --json` streams items to stdout: commands,
// file changes, messages and token usage. It does not carry the model, the effort or
// what a hook said, so the session rollout Codex writes under CODEX_HOME/sessions is
// copied beside it: its turn_context rows name the model and the effort of every
// turn, and its HookPrompt items are the gate's blocks, word for word.

import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { type Arm, runFile, TURNS, WORK } from "./arms.ts";

const OPERATOR_CODEX_HOME = process.env.CODEX_HOME ?? join(process.env.HOME ?? "", ".codex");
const USER_SKILLS = join(process.env.HOME ?? "", ".agents", "skills");

export const codexHomeOf = (arm: Arm) => join(WORK, ".codex-home", arm);

// TMPDIR is per arm so the gate's state, which scripts/gate.ts keeps under
// os.tmpdir()/ashstack-gate, lands somewhere this harness can read it back.
export const tmpdirOf = (arm: Arm) => join(WORK, ".tmp", arm);

const bunCache = () => {
  const proc = Bun.spawnSync(["bun", "pm", "cache"], { stdout: "pipe", stderr: "pipe" });
  const path = proc.stdout.toString().trim();
  return proc.exitCode === 0 && path !== "" ? path : join(process.env.HOME ?? "", ".bun", "install", "cache");
};

const tomlString = (value: string) => JSON.stringify(value);

// Every user-level skill, by path. A name selector would also disable the full arm's
// own skills of the same name, and several are the same: agent-device, diagnose,
// genie, simplify.
const userSkillPaths = () =>
  existsSync(USER_SKILLS)
    ? [...new Bun.Glob("**/SKILL.md").scanSync({ cwd: USER_SKILLS, followSymlinks: true })]
        .map(path => join(USER_SKILLS, path))
        .sort()
    : [];

export const configToml = (armDir: string) =>
  [
    "# Written by eval/scripts/codex.ts before every turn. Not the operator's config.",
    "",
    "[features]",
    "# The operator's account apps and plugins, and memory across sessions, are not part of any arm.",
    "apps = false",
    "plugins = false",
    "memories = false",
    "# The full arm's .codex/hooks.json Stop hook is part of the treatment.",
    "hooks = true",
    "",
    "[sandbox_workspace_write]",
    "# An agent installs packages, and bun's cache sits outside the workspace.",
    "network_access = true",
    `writable_roots = [${tomlString(bunCache())}]`,
    "",
    `[projects.${tomlString(realpathSync(armDir))}]`,
    'trust_level = "trusted"',
    "",
    ...userSkillPaths().flatMap(path => ["[[skills.config]]", `path = ${tomlString(path)}`, "enabled = false", ""]),
  ].join("\n");

// Rewritten before every turn, so a token refreshed in ~/.codex reaches the run and
// nothing a previous turn wrote into the config survives.
export const prepareCodexHome = (arm: Arm, armDir: string) => {
  const home = codexHomeOf(arm);
  mkdirSync(home, { recursive: true });
  mkdirSync(tmpdirOf(arm), { recursive: true });
  const auth = join(OPERATOR_CODEX_HOME, "auth.json");
  if (!existsSync(auth)) throw new Error(`no ${auth}: run \`codex login\` first`);
  copyFileSync(auth, join(home, "auth.json"));
  writeFileSync(join(home, "config.toml"), configToml(armDir));
  return { CODEX_HOME: home, TMPDIR: tmpdirOf(arm) };
};

export type Builder = { model: string; effort: string };

// The flags, in one place, so probe.ts reads the environment run.ts builds in.
export const execArgs = (builder: Builder, cwd: string, prompt: string) => [
  "codex",
  "exec",
  "--json",
  "-m",
  builder.model,
  "-c",
  `model_reasoning_effort=${tomlString(builder.effort)}`,
  "-c",
  'approval_policy="never"',
  "-s",
  "workspace-write",
  "--dangerously-bypass-hook-trust",
  "-C",
  cwd,
  prompt,
];

export const codexVersion = () =>
  Bun.spawnSync(["codex", "--version"], { stdout: "pipe" }).stdout.toString().trim() || "unknown";

const jsonLines = <T>(path: string): T[] =>
  readFileSync(path, "utf8")
    .split("\n")
    .filter(line => line.trim() !== "")
    .flatMap(line => {
      try {
        return [JSON.parse(line) as T];
      } catch {
        return [];
      }
    });

// ----- the --json stream

export type Change = { path?: string; kind?: string };
export type Item = {
  id?: string;
  type?: string;
  command?: string;
  aggregated_output?: string;
  exit_code?: number | null;
  status?: string;
  text?: string;
  changes?: Change[];
  [key: string]: unknown;
};
export type Usage = {
  input_tokens?: number;
  cached_input_tokens?: number;
  cache_write_input_tokens?: number;
  output_tokens?: number;
  reasoning_output_tokens?: number;
};
export type Event = { type?: string; thread_id?: string; item?: Item; usage?: Usage; message?: string };

export const eventsOf = (path: string) => jsonLines<Event>(path);

// Completed items in the order they finished. That order is the clock router.ts uses
// for "before any code": a read is before an edit if it finished first.
export const itemsOf = (events: Event[]) =>
  events.flatMap(event => (event.type === "item.completed" && event.item !== undefined ? [event.item] : []));

export const threadIdOf = (events: Event[]) => events.find(event => event.type === "thread.started")?.thread_id;

export const usageOf = (events: Event[]) => {
  const total = { input: 0, cachedInput: 0, output: 0, reasoningOutput: 0, turns: 0 };
  for (const event of events) {
    if (event.type !== "turn.completed" || event.usage === undefined) continue;
    total.input += event.usage.input_tokens ?? 0;
    total.cachedInput += event.usage.cached_input_tokens ?? 0;
    total.output += event.usage.output_tokens ?? 0;
    total.reasoningOutput += event.usage.reasoning_output_tokens ?? 0;
    total.turns += 1;
  }
  return total;
};

// Paths in a file_change are absolute; a shell command may name either form.
const relativeTo = (root: string, path: string) =>
  path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path.replace(/^\.\//, "");

const CODE = /\.(ts|tsx)$/;
const TEST = /\.(test|spec)\.tsx?$/;
export const isAppCode = (path: string) => CODE.test(path) && !TEST.test(path) && !path.includes("node_modules/");

// A shell command that writes a file: a redirect, tee, or an in-place edit. Codex
// edits through apply_patch, which arrives as a file_change, but an agent can still
// reach for a heredoc, and a write is a write whichever way it was made.
//
// Heredoc bodies are dropped first: they are file contents, and `() => x.y` inside
// one is not a redirect into x.y.
const SHELL_WRITE = [
  /(?:^|[^>&0-9=-])>>?\s*["']?([\w./@-]+\.\w+)/gm,
  /\btee\s+(?:-a\s+)?["']?([\w./@-]+\.\w+)/g,
  /\b(?:sed|perl)\s+-\w*i\w*\b[^|;&\n]*?\s["']?([\w./@-]+\.\w+)["']?\s*(?:$|[|;&])/gm,
];

const HEREDOC = /<<-?\s*["']?(\w+)["']?[^\n]*\n[\s\S]*?\n\s*\1\b/g;

export const shellWrites = (command: string) => {
  const head = command.replace(HEREDOC, "");
  const out = new Set<string>();
  for (const pattern of SHELL_WRITE) {
    for (const match of head.matchAll(pattern)) if (match[1] !== undefined) out.add(match[1]);
  }
  return [...out].filter(path => !path.startsWith("/dev/"));
};

export type Write = { path: string; kind: "add" | "update" | "delete"; index: number; viaShell: boolean };

export const writesOf = (items: Item[], root: string): Write[] =>
  items.flatMap((item, index): Write[] => {
    if (item.type === "file_change") {
      return (item.changes ?? []).flatMap(change => {
        if (change.path === undefined) return [];
        const kind = change.kind === "add" || change.kind === "delete" ? change.kind : "update";
        return [{ path: relativeTo(root, change.path), kind, index, viaShell: false }];
      });
    }
    if (item.type === "command_execution" && typeof item.command === "string") {
      return shellWrites(item.command).map(path => ({
        path: relativeTo(root, path),
        kind: "update",
        index,
        viaShell: true,
      }));
    }
    return [];
  });

// ----- the session rollout

type RolloutRow = { type?: string; payload?: Record<string, unknown> };

export const rolloutOf = (path: string) => jsonLines<RolloutRow>(path);

export const findRollout = (codexHome: string, threadId: string) => {
  const sessions = join(codexHome, "sessions");
  if (!existsSync(sessions)) return null;
  const hit = [...new Bun.Glob(`**/rollout-*-${threadId}.jsonl`).scanSync({ cwd: sessions })][0];
  return hit === undefined ? null : join(sessions, hit);
};

export type TurnContext = { model?: string; effort?: string; sandbox?: string; networkAccess?: boolean };

export const turnContextsOf = (rows: RolloutRow[]): TurnContext[] =>
  rows
    .filter(row => row.type === "turn_context")
    .map(row => {
      const payload = row.payload ?? {};
      const sandbox = (payload.sandbox_policy ?? {}) as { type?: string; network_access?: boolean };
      return {
        model: typeof payload.model === "string" ? payload.model : undefined,
        effort: typeof payload.effort === "string" ? payload.effort : undefined,
        sandbox: sandbox.type,
        networkAccess: sandbox.network_access,
      };
    });

// What a hook said back to the agent. A Stop hook that blocks continues the turn with
// its reason as a new prompt, and the rollout records that prompt as a HookPrompt item
// whose run id names the event and the hooks file it came from.
export const hookPromptsOf = (rows: RolloutRow[]) =>
  rows.flatMap(row => {
    if (row.type !== "event_msg" || row.payload?.type !== "item_completed") return [];
    const item = row.payload.item as { type?: string; fragments?: { text?: string; hookRunId?: string }[] };
    if (item?.type !== "HookPrompt") return [];
    return (item.fragments ?? []).map(fragment => ({ text: fragment.text ?? "", runId: fragment.hookRunId ?? "" }));
  });

// The two messages template/scripts/gate.ts blocks with, matched on their opening
// words. A change to the gate's wording shows up here as zero cycles on a run whose
// transcript plainly has blocks, which probe.ts would not catch, so the unmatched
// count is reported beside the matched ones rather than dropped.
const CYCLE = /^`bun verify` failed\. Attempt (\d+) of (\d+)/;
const CAP = /^The checks still fail after (\d+) attempts/;

export const gateOf = (rows: RolloutRow[], items: Item[]) => {
  const stops = hookPromptsOf(rows).filter(prompt => prompt.runId.startsWith("stop:"));
  const cycles = stops.filter(prompt => CYCLE.test(prompt.text)).length;
  const capHits = stops.filter(prompt => CAP.test(prompt.text)).length;
  const rethinks = items.filter(
    item => item.type === "command_execution" && /\bbun\s+(run\s+)?rethink\b/.test(item.command ?? "")
  ).length;
  return { stopBlocks: stops.length, cycles, capHits, unrecognised: stops.length - cycles - capHits, rethinks };
};

// The gate's own record for one session, if it wrote one. It holds the latest state,
// not a history: attempts go back to zero on a pass, so the transcript is what counts
// cycles and this is the cross-check that the hook ran at all.
export const gateStateOf = (arm: Arm, threadId: string) => {
  const path = join(tmpdirOf(arm), "ashstack-gate", `${threadId.replace(/[^\w-]/g, "")}.json`);
  return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>) : null;
};

// Every app-relative path this arm's agent created or edited, across every turn so far.
export const authoredBy = (arm: Arm) => {
  const out = new Set<string>();
  for (const turn of TURNS) {
    const path = runFile(arm, `${turn}.jsonl`);
    const meta = runFile(arm, `${turn}.meta.json`);
    if (!existsSync(path) || !existsSync(meta)) continue;
    const root = (JSON.parse(readFileSync(meta, "utf8")) as { workspace: string }).workspace;
    for (const write of writesOf(itemsOf(eventsOf(path)), root)) if (write.kind !== "delete") out.add(write.path);
  }
  return out;
};
