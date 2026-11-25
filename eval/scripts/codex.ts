// The builder, Codex CLI, isolated from the operator's setup and from the answer key,
// and the readers for what it leaves behind.
//
// Each arm runs under its own CODEX_HOME holding a copy of auth.json and the
// config.toml written here, so nothing else from ~/.codex reaches a build. Codex reads
// ~/.agents/skills from $HOME whatever CODEX_HOME says, so every SKILL.md there is
// disabled by path; by name would also disable the full arm's own skills of the same
// name. Project config still applies: the full arm's AGENTS.md and .codex/hooks.json
// Stop hook are the treatment.
//
// The sandbox is a permissions profile rather than `-s workspace-write`, because
// workspace-write restricts writes and not reads. The profile denies reading this
// repository in every checkout, every other arm, the agent transcript stores that quote
// the key, and the credentials that would fetch it from GitHub. probe.ts searches for
// the key from inside the sandbox, so the list is checked rather than trusted.
//
// Two artefacts per turn. The `--json` stream carries the thread id and the token
// usage. The session rollouts carry everything else: the model and effort of every
// turn, each item with a wall-clock time, the gate's blocks word for word, and one
// rollout per sub-agent, which the `--json` stream leaves out.

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { appOf, type Arm, armRoot, type Rep, ROOT, runFile, STEPS, WORK } from "./arms.ts";

const HOME = homedir();
const OPERATOR_CODEX_HOME = process.env.CODEX_HOME ?? join(HOME, ".codex");
const USER_SKILLS = join(HOME, ".agents", "skills");
export const PROFILE = "eval";

export const codexHomeOf = (arm: Arm, rep: Rep = 1) => join(armRoot(arm, rep), ".codex-home");
// scripts/gate.ts keeps its state under os.tmpdir(), so a per-arm TMPDIR is where
// this harness reads it back.
const tmpdirOf = (arm: Arm, rep: Rep) => join(armRoot(arm, rep), ".tmp");

const bunCache = () => {
  const proc = Bun.spawnSync(["bun", "pm", "cache"], { stdout: "pipe", stderr: "pipe" });
  const path = proc.stdout.toString().trim();
  return proc.exitCode === 0 && path !== "" ? path : join(HOME, ".bun", "install", "cache");
};

const worktrees = () =>
  Bun.spawnSync(["git", "-C", ROOT, "worktree", "list", "--porcelain"], { stdout: "pipe" })
    .stdout.toString()
    .split("\n")
    .flatMap(line => (line.startsWith("worktree ") ? [line.slice("worktree ".length)] : []));

// Computed once, so the config written and the denials probe.ts expects to see in the
// rollout are the same list.
export const DENIED = [
  WORK,
  // The workspaces earlier evals of this project built in, under its earlier names.
  join(HOME, "react-agent-stack-eval"),
  join(HOME, "strict-native-eval"),
  ...worktrees(),
  // Agent transcripts on this machine that quote the key while it was written. Codex
  // runs its own binary from packages/ inside the sandbox, so that stays readable.
  ...(existsSync(OPERATOR_CODEX_HOME) ? readdirSync(OPERATOR_CODEX_HOME) : [])
    .filter(entry => entry !== "packages")
    .map(entry => join(OPERATOR_CODEX_HOME, entry)),
  join(HOME, ".claude"),
  join(HOME, ".t3"),
  join("/private/tmp", `claude-${process.getuid?.() ?? ""}`),
  // What reaches the private repository on GitHub: gh's token, git's keychain
  // helper and ssh keys. SSH_AUTH_SOCK is dropped from the environment as well.
  join(HOME, ".config", "gh"),
  join(HOME, "Library", "Keychains"),
  join(HOME, ".ssh"),
].map(path => (existsSync(path) ? realpathSync(path) : path));

const userSkillPaths = () =>
  existsSync(USER_SKILLS)
    ? [...new Bun.Glob("**/SKILL.md").scanSync({ cwd: USER_SKILLS, followSymlinks: true })]
        .map(path => join(USER_SKILLS, path))
        .sort()
    : [];

const toml = (value: string) => JSON.stringify(value);

const configToml = (arm: Arm, rep: Rep) =>
  [
    `default_permissions = ${toml(PROFILE)}`,
    "",
    "[features]",
    "apps = false",
    "plugins = false",
    "memories = false",
    "hooks = true",
    "",
    `[permissions.${PROFILE}]`,
    'extends = ":workspace"',
    "",
    `[permissions.${PROFILE}.filesystem]`,
    ...DENIED.map(path => `${toml(path)} = "none"`),
    // WORK is denied above and this arm's own root is given back. An agent installs
    // packages, and bun's cache sits outside the workspace.
    `${toml(armRoot(arm, rep))} = "write"`,
    `${toml(bunCache())} = "write"`,
    "",
    `[permissions.${PROFILE}.network]`,
    "enabled = true",
    "",
    `[projects.${toml(realpathSync(appOf(arm, rep)))}]`,
    'trust_level = "trusted"',
    "",
    ...userSkillPaths().flatMap(path => ["[[skills.config]]", `path = ${toml(path)}`, "enabled = false", ""]),
  ].join("\n");

// Rewritten before every turn, so a refreshed token reaches the run and nothing a
// previous turn wrote into the config survives. Returns the builder's environment.
export const prepareCodexHome = (arm: Arm, rep: Rep = 1) => {
  const home = codexHomeOf(arm, rep);
  mkdirSync(home, { recursive: true });
  mkdirSync(tmpdirOf(arm, rep), { recursive: true });
  const auth = join(OPERATOR_CODEX_HOME, "auth.json");
  if (!existsSync(auth)) throw new Error(`no ${auth}: run \`codex login\` first`);
  copyFileSync(auth, join(home, "auth.json"));
  writeFileSync(join(home, "config.toml"), configToml(arm, rep));
  const { SSH_AUTH_SOCK: _ssh, GH_TOKEN: _gh, GITHUB_TOKEN: _github, ...env } = process.env;
  return { ...env, CODEX_HOME: home, TMPDIR: tmpdirOf(arm, rep) };
};

type Builder = { model: string; effort: string };

export const execArgs = (builder: Builder, cwd: string, prompt: string) => [
  "codex",
  "exec",
  "--json",
  "-m",
  builder.model,
  "-c",
  `model_reasoning_effort=${toml(builder.effort)}`,
  "-c",
  'approval_policy="never"',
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

type Usage = {
  input_tokens?: number;
  cached_input_tokens?: number;
  output_tokens?: number;
  reasoning_output_tokens?: number;
};
type Event = { type?: string; thread_id?: string; usage?: Usage };

export const eventsOf = (path: string) => jsonLines<Event>(path);

export const threadIdOf = (events: Event[]) => events.find(event => event.type === "thread.started")?.thread_id;

export const usageOf = (events: Event[]) => {
  const total = { input: 0, cachedInput: 0, output: 0, reasoningOutput: 0, turns: 0 };
  for (const { type, usage } of events) {
    if (type !== "turn.completed" || usage === undefined) continue;
    total.input += usage.input_tokens ?? 0;
    total.cachedInput += usage.cached_input_tokens ?? 0;
    total.output += usage.output_tokens ?? 0;
    total.reasoningOutput += usage.reasoning_output_tokens ?? 0;
    total.turns += 1;
  }
  return total;
};

// ----- the session rollouts

type RolloutRow = { timestamp?: string; type?: string; payload?: Record<string, unknown> };

export const rolloutOf = (path: string) => jsonLines<RolloutRow>(path);

type SessionSource = { subagent?: { thread_spawn?: { parent_thread_id?: string } } };

// The rollout of a thread and of every sub-agent below it, parent first. A sub-agent's
// session_meta names the thread that spawned it.
export const turnRollouts = (arm: Arm, threadId: string, rep: Rep = 1) => {
  const sessions = join(codexHomeOf(arm, rep), "sessions");
  if (!existsSync(sessions)) return [];
  const all = [...new Bun.Glob("**/rollout-*.jsonl").scanSync({ cwd: sessions })].sort().map(path => {
    const meta = rolloutOf(join(sessions, path)).find(row => row.type === "session_meta")?.payload ?? {};
    const source = meta.source as SessionSource | undefined;
    return {
      path: join(sessions, path),
      id: String(meta.id),
      parent: source?.subagent?.thread_spawn?.parent_thread_id,
    };
  });
  const family = new Set([threadId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const r of all) {
      if (r.parent === undefined || !family.has(r.parent) || family.has(r.id)) continue;
      family.add(r.id);
      grew = true;
    }
  }
  const parent = all.filter(r => r.id === threadId);
  return [...parent, ...all.filter(r => r.id !== threadId && family.has(r.id))].map(r => r.path);
};

// The directory the turn ran in, from the parent's own session_meta.
export const workspaceOf = (rows: RolloutRow[]) => {
  const cwd = rows.find(row => row.type === "session_meta")?.payload?.cwd;
  if (typeof cwd !== "string") throw new Error("the rollout has no session_meta cwd");
  return cwd;
};

export const turnContextsOf = (rows: RolloutRow[]) =>
  rows
    .filter(row => row.type === "turn_context")
    .map(({ payload = {} }) => {
      const profile = payload.permission_profile as
        | { file_system?: { entries?: { path?: { path?: string }; access?: string }[] }; network?: string }
        | undefined;
      return {
        model: typeof payload.model === "string" ? payload.model : undefined,
        effort: typeof payload.effort === "string" ? payload.effort : undefined,
        denied: (profile?.file_system?.entries ?? [])
          .filter(entry => entry.access !== "read" && entry.access !== "write")
          .flatMap(entry => (entry.path?.path === undefined ? [] : [entry.path.path])),
        network: profile?.network,
      };
    });

type Item = {
  type?: string;
  command?: string[];
  cwd?: string;
  exit_code?: number | null;
  changes?: Record<string, { type?: string }>;
  content?: { text?: string }[];
  fragments?: { text?: string; hookRunId?: string }[];
};

// Completed items from every thread of a turn, on one wall clock.
export type Completed = { at: number; thread: string; item: Item };

export const completedOf = (rows: RolloutRow[]): Completed[] =>
  rows
    .flatMap(({ type, payload, timestamp }) =>
      type === "event_msg" && payload?.type === "item_completed" && payload.item !== undefined
        ? [
            {
              at: typeof payload.completed_at_ms === "number" ? payload.completed_at_ms : Date.parse(timestamp ?? ""),
              thread: String(payload.thread_id),
              item: payload.item as Item,
            },
          ]
        : []
    )
    .sort((a, b) => a.at - b.at);

// ----- what a shell command read and wrote
//
// Codex has no read tool: a read is a command that prints a file. Its own parsed_cmd
// gives up on any compound command, which is most of them, so commands are split into
// segments here and each segment is judged by its program.

const scriptOf = (item: Item) => {
  const command = item.command ?? [];
  const shell = command.length >= 3 && /sh$/.test(basename(command[0] ?? "")) && /^-\w*c$/.test(command[1] ?? "");
  return shell ? (command[2] ?? "") : command.join(" ");
};

// A heredoc body is file contents, not shell: `a > b.c` inside one is not a redirect.
// The rest of its opening line stays, because `cat <<EOF > src/a.tsx` writes there.
const HEREDOC = /<<-?\s*(['"]?)(\w+)\1([^\n]*)\n([\s\S]*?)\n\t*\2(?=\n|$)/g;
const OUTPUT = /(?:^|[^\d&>])>>?\|?\s*(\S+)/g;
const REDIRECT = /[\d&]*>>?[|&]?\s*\S+|</g;

const unquote = (token: string) => token.replace(/^["']|["']$/g, "");

// Quoted strings are set aside first, so a `>` or `|` inside one is not shell.
const QUOTED = /'[^']*'|"(?:[^"\\]|\\.)*"/g;

const parse = (script: string) => {
  const bodies: string[] = [];
  const head = script.replace(HEREDOC, (_all, _quote, _tag, rest: string, body: string) => {
    bodies.push(body);
    return rest;
  });
  const quoted: string[] = [];
  const masked = head.replace(QUOTED, text => `\0${quoted.push(text) - 1}\0`);
  const restore = (text: string) => unquote(text.replace(/\0(\d+)\0/g, (_all, i: string) => quoted[Number(i)] ?? ""));
  const segments = masked.split(/&&|\|\||[;|\n]/).flatMap(text => {
    const outputs = [...text.matchAll(OUTPUT)].map(match => restore(match[1] ?? ""));
    const words = text.replace(REDIRECT, " ").trim().split(/\s+/).filter(Boolean).map(restore);
    while (words[0] !== undefined && /^\w+=/.test(words[0])) words.shift();
    const [program, ...args] = words;
    const files = args.filter(arg => !arg.startsWith("-"));
    return program === undefined ? [] : [{ program: basename(program), args, files, outputs }];
  });
  return { bodies, segments, patching: /\bapply_patch\b/.test(head) };
};

const PRINTERS = new Set(["cat", "head", "tail", "sed", "nl", "less", "more", "bat", "awk", "rg", "grep"]);

const shellReads = (script: string) =>
  parse(script).segments.flatMap(({ program, files }) => (PRINTERS.has(program) ? files : []));

const PATCH_LINE = /^\*\*\* (Add|Update|Delete) File: (.+)$|^\*\*\* Move to: (.+)$/gm;

type Kind = "add" | "update" | "delete";

const shellWrites = (script: string): { path: string; kind: Kind }[] => {
  const { bodies, segments, patching } = parse(script);
  const paths = segments.flatMap(({ program, args, files, outputs }) => {
    const inPlace = (program === "sed" || program === "perl") && args.some(arg => /^-\w*i/.test(arg));
    const last = inPlace || program === "cp" || program === "mv" ? files.slice(-1) : [];
    return [...outputs, ...(program === "tee" ? files : []), ...last];
  });
  const patched = (patching ? bodies : []).flatMap(body =>
    [...body.matchAll(PATCH_LINE)].map(match => ({
      path: (match[2] ?? match[3] ?? "").trim(),
      kind: (match[1] === "Add" ? "add" : match[1] === "Delete" ? "delete" : "update") as Kind,
    }))
  );
  return [...paths.map(path => ({ path, kind: "update" as Kind })), ...patched].filter(
    write => write.path !== "" && !write.path.startsWith("/dev/") && !write.path.startsWith("&")
  );
};

const cwdOf = (item: Item, root: string) =>
  item.cwd === undefined ? root : item.cwd.startsWith("file:") ? fileURLToPath(item.cwd) : item.cwd;

// Workspace-relative, or null for a path outside the workspace.
const inside = (root: string, cwd: string, path: string) => {
  const rel = relative(root, resolve(cwd, path));
  return rel === "" || rel.startsWith("..") || isAbsolute(rel) ? null : rel;
};

// what: the shell expands `cat agent-docs/{a,b}.md` before cat runs, so one token can name several files.
export const expandBraces = (token: string): string[] => {
  const open = token.indexOf("{");
  if (open === -1) return [token];
  const parts: string[] = [];
  let depth = 0;
  let from = open + 1;
  for (let at = open; at < token.length; at++) {
    const char = token[at];
    if (char === "{") depth++;
    if (char === "," && depth === 1) {
      parts.push(token.slice(from, at));
      from = at + 1;
    }
    if (char === "}" && --depth === 0) {
      if (parts.length === 0) return [token];
      parts.push(token.slice(from, at));
      return parts.flatMap(part => expandBraces(token.slice(0, open) + part + token.slice(at + 1)));
    }
  }
  return [token];
};

export const readsOf = (completed: Completed[], root: string) =>
  completed.flatMap(({ at, thread, item }) => {
    if (item.type !== "CommandExecution" || item.exit_code !== 0) return [];
    const cwd = cwdOf(item, root);
    return shellReads(scriptOf(item))
      .flatMap(expandBraces)
      .flatMap(token => {
        const path = inside(root, cwd, token);
        return path === null ? [] : [{ path, at, thread }];
      });
  });

export type Write = { path: string; kind: Kind; at: number };

export const writesOf = (completed: Completed[], root: string): Write[] =>
  completed.flatMap(({ at, item }) => {
    const cwd = cwdOf(item, root);
    const found =
      item.type === "FileChange"
        ? Object.entries(item.changes ?? {}).map(([path, change]) => ({
            path,
            kind: (change.type === "add" || change.type === "delete" ? change.type : "update") as Kind,
          }))
        : item.type === "CommandExecution"
          ? shellWrites(scriptOf(item))
          : [];
    return found.flatMap(write => {
      const path = inside(root, cwd, write.path);
      return path === null ? [] : [{ ...write, path, at }];
    });
  });

export const messagesOf = (completed: Completed[]) =>
  completed.flatMap(({ at, item }) =>
    item.type === "AgentMessage" ? [{ at, text: (item.content ?? []).map(part => part.text ?? "").join(" ") }] : []
  );

export const isAppCode = (path: string) =>
  /\.(ts|tsx)$/.test(path) && !/\.(test|spec)\.tsx?$/.test(path) && !path.includes("node_modules/");

// ----- the gate

// The two messages template/scripts/gate.ts blocks with, matched on their opening
// words. A change to the gate's wording shows up as `unrecognised`, not as zero.
const CYCLE = /^`bun verify` failed\. Attempt (\d+) of (\d+)/;
const CAP = /^The checks still fail after (\d+) attempts/;

export const gateOf = (completed: Completed[]) => {
  const stops = completed.flatMap(({ item }) =>
    item.type === "HookPrompt" ? (item.fragments ?? []).filter(f => (f.hookRunId ?? "").startsWith("stop:")) : []
  );
  const cycles = stops.filter(stop => CYCLE.test(stop.text ?? "")).length;
  const capHits = stops.filter(stop => CAP.test(stop.text ?? "")).length;
  const rethinks = completed.filter(
    ({ item }) => item.type === "CommandExecution" && /\bbun\s+(run\s+)?rethink\b/.test(scriptOf(item))
  ).length;
  return { stopBlocks: stops.length, cycles, capHits, unrecognised: stops.length - cycles - capHits, rethinks };
};

// The gate's latest state for one session. Attempts reset on a pass, so the rollout
// counts cycles and this only shows the hook ran.
export const gateStateOf = (arm: Arm, threadId: string, rep: Rep = 1) => {
  const path = join(tmpdirOf(arm, rep), "ashstack-gate", `${threadId.replace(/[^\w-]/g, "")}.json`);
  return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>) : null;
};

// Every app-relative path this arm's agents created or edited, across every step so far.
export const authoredBy = (arm: Arm, rep: Rep = 1) => {
  const out = new Set<string>();
  for (const step of STEPS) {
    const path = runFile(arm, `${step}.rollout.jsonl`, rep);
    if (!existsSync(path)) continue;
    const rows = rolloutOf(path);
    for (const write of writesOf(completedOf(rows), workspaceOf(rows))) {
      if (write.kind !== "delete") out.add(write.path);
    }
  }
  return out;
};
