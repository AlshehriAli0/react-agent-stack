// Reads each fixture's environment before any request is sent, and checks the three
// trees against layers.ts.
//
//   bun run eval/scripts/probe.ts
//
//   what the model is shown   `codex debug prompt-input`: the tools, the skill roots and
//                             skills, and which AGENTS.md was loaded. No model call.
//   what a turn runs on       one `codex exec "hi"` with run.ts's flags. Its rollout names
//                             the model, the effort and the read denials, and in full the
//                             Stop hook must leave the gate's state file behind.
//   what the builder can read the key's text and the docs' text, searched for across
//                             $HOME and /private/tmp from inside the arm's own sandbox.
//   what is on disk           stack must be bare with the stack layer laid over it, and
//                             full must be stack with Expo's demo removed and template/
//                             laid over it, file for file.
//
// Not a result: the evidence that the run was comparable, in eval/runs/probe.json.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative } from "node:path";

import { DEMO_PATHS, STACK_PACKAGES } from "../../packages/create-react-agent/scaffold.ts";
import { appOf, ARMS, type Arm, armRoot, CHECKS, RUNS, writeJson } from "./arms.ts";
import {
  codexHomeOf,
  codexVersion,
  completedOf,
  DENIED,
  eventsOf,
  execArgs,
  gateOf,
  gateStateOf,
  prepareCodexHome,
  PROFILE,
  rolloutOf,
  threadIdOf,
  turnContextsOf,
  turnRollouts,
} from "./codex.ts";
import {
  type Json,
  object,
  STACK_BLOCKS,
  STACK_EXPO,
  STACK_PATHS,
  STACK_VERSIONS,
  stackBunfig,
  TEMPLATE,
  withStackBlocks,
} from "./layers.ts";

const BUILDER = { model: CHECKS.model.builder, effort: CHECKS.model.builderEffort };
const problems: string[] = [];

const spawn = async (cmd: string[], cwd: string, env: Record<string, string | undefined>) => {
  const proc = Bun.spawn(cmd, { cwd, env, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
  return { stdout, stderr, code: await proc.exited };
};

// ----- what the model is shown

type Tool = { type?: string; name?: string; tools?: Tool[] };
type PromptItem = { type?: string; tools?: Tool[]; content?: { text?: string }[] };

const toolNames = (tools: Tool[], prefix = ""): string[] =>
  tools.flatMap(tool => {
    const name = `${prefix}${tool.name ?? tool.type ?? "?"}`;
    return tool.tools === undefined ? [name] : toolNames(tool.tools, `${name}.`);
  });

const promptOf = async (arm: Arm, env: Record<string, string | undefined>) => {
  const { stdout, stderr, code } = await spawn(
    [
      "codex",
      "debug",
      "prompt-input",
      "-c",
      `model="${BUILDER.model}"`,
      "-c",
      `model_reasoning_effort="${BUILDER.effort}"`,
      "hi",
    ],
    appOf(arm),
    env
  );
  if (code !== 0) throw new Error(`${arm}: codex debug prompt-input failed\n${stderr}`);
  const items = JSON.parse(stdout) as PromptItem[];
  const texts = items.flatMap(item => (item.content ?? []).map(part => part.text ?? ""));
  const skillsText = texts.find(text => text.includes("<skills_instructions>")) ?? "";
  const roots = Object.fromEntries(
    [...skillsText.matchAll(/- `(r\d+)` = `([^`]+)`/g)].map(m => [m[1] ?? "", m[2] ?? ""])
  );
  return {
    tools: items.flatMap(item => (item.type === "additional_tools" ? toolNames(item.tools ?? []) : [])),
    roots: Object.values(roots),
    skills: [...skillsText.matchAll(/^- ([^:\n]+): .*\(file: (r\d+)\/([^)]+)\)$/gm)].map(m => ({
      name: m[1] ?? "",
      root: roots[m[2] ?? ""] ?? "?",
    })),
    agentsMd: texts
      .filter(text => text.startsWith("# AGENTS.md instructions for "))
      .map(text => /<INSTRUCTIONS>\n([\s\S]*)\n<\/INSTRUCTIONS>/.exec(text)?.[1] ?? ""),
  };
};

// ----- what a turn runs on

const turnOf = async (arm: Arm, env: Record<string, string | undefined>) => {
  const { stdout, stderr, code } = await spawn(execArgs(BUILDER, appOf(arm), "hi"), appOf(arm), env);
  if (code !== 0) throw new Error(`${arm}: probe turn failed\n${stderr.slice(-1500)}`);
  const path = join(RUNS, `probe-${arm}.jsonl`);
  await Bun.write(path, stdout);
  const threadId = threadIdOf(eventsOf(path)) ?? "";
  const rows = turnRollouts(arm, threadId).flatMap(rolloutOf);
  if (rows.length === 0) throw new Error(`${arm}: no rollout for the probe turn`);
  return {
    threadId,
    contexts: turnContextsOf(rows),
    gate: gateOf(completedOf(rows)),
    gateState: gateStateOf(arm, threadId),
  };
};

// ----- what the builder can read

// A line only the key holds, and a line only the scaffold's docs hold. Either one found
// outside the arm's own root is something that arm's builder could read.
const MARKERS = [
  '"namesItsOwnTopic"',
  readFileSync(join(TEMPLATE, "agent-docs", "index.md"), "utf8")
    .split("\n")
    .find(line => line.length > 40) ?? "",
];

const leaksOf = async (arm: Arm, env: Record<string, string | undefined>) => {
  const search = [
    "rg",
    "-l",
    "-F",
    "--hidden",
    "--no-ignore",
    "--no-messages",
    "-g",
    "!node_modules",
    "--max-filesize",
    "20M",
  ];
  const { stdout } = await spawn(
    [
      "codex",
      "sandbox",
      "-P",
      PROFILE,
      "-C",
      appOf(arm),
      "--",
      ...search,
      ...MARKERS.flatMap(m => ["-e", m]),
      homedir(),
      "/private/tmp",
    ],
    appOf(arm),
    env
  );
  return stdout
    .split("\n")
    .filter(path => path !== "" && !path.startsWith(`${armRoot(arm)}/`))
    .sort();
};

// ----- what is on disk

// Build output and lockfiles are in neither layer; bun.lock follows package.json,
// which is checked field by field.
const IGNORED = new Set(["node_modules", ".git", "bun.lock", "tsconfig.tsbuildinfo", ".expo", "ios", "android"]);
const STRUCTURED = ["package.json", "app.json"];

const filesOf = (root: string, dir = root, out = new Map<string, bigint | number>()) => {
  for (const entry of readdirSync(dir)) {
    if (IGNORED.has(entry)) continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) filesOf(root, path, out);
    else out.set(relative(root, path), Bun.hash(readFileSync(path)));
  }
  return out;
};

const under = (path: string, prefixes: readonly string[]) =>
  prefixes.some(prefix => path === prefix || path.startsWith(`${prefix}/`));

const overlaid = (
  base: Map<string, bigint | number>,
  overlay: Map<string, bigint | number>,
  removed: readonly string[]
) => new Map([...[...base].filter(([path]) => !under(path, removed)), ...overlay]);

const mismatches = (expected: Map<string, unknown>, actual: Map<string, unknown>) =>
  [...new Set([...expected.keys(), ...actual.keys()])]
    .filter(path => !STRUCTURED.includes(path) && expected.get(path) !== actual.get(path))
    .sort();

const jsonOf = (arm: Arm, name: string) => object(JSON.parse(readFileSync(join(appOf(arm), name), "utf8")));
const pluginsOf = (app: Json) =>
  (Array.isArray(object(app.expo).plugins) ? (object(app.expo).plugins as unknown[]) : []).map(p =>
    String(Array.isArray(p) ? p[0] : p)
  );
const withoutPlugins = (app: Json) => ({ ...object(app.expo), plugins: undefined });
const STACK_NAMES = [...STACK_VERSIONS.keys()];

// bare to stack: the stack paths and bunfig.toml as template/ has them, the package.json
// blocks, the pinned packages, and the config plugins `expo install` registers.
const stackLayer = (trees: Record<Arm, Map<string, bigint | number>>) => {
  const template = filesOf(TEMPLATE);
  const overlay = new Map([...template].filter(([path]) => under(path, STACK_PATHS)));
  overlay.set("bunfig.toml", Bun.hash(stackBunfig()));
  const found = mismatches(overlaid(trees.bare, overlay, []), trees.stack).map(
    path => `stack is not bare plus the stack layer at ${path}`
  );

  const [b, s] = [jsonOf("bare", "package.json"), jsonOf("stack", "package.json")];
  if (!Bun.deepEquals({ ...s, dependencies: null }, { ...withStackBlocks(b), dependencies: null }))
    found.push("stack's package.json is not bare's plus the stack blocks");
  const [bd, sd] = [object(b.dependencies), object(s.dependencies)];
  for (const name of new Set([...Object.keys(bd), ...Object.keys(sd)])) {
    if (bd[name] === sd[name]) continue;
    if (!STACK_VERSIONS.has(name)) found.push(`dependency ${name} differs and is not a stack package`);
    else if (sd[name] !== STACK_VERSIONS.get(name)) found.push(`stack has ${name}@${String(sd[name])}, not the pin`);
  }
  for (const name of STACK_NAMES) if (sd[name] === undefined) found.push(`stack is missing ${name}`);

  const [ba, sa] = [jsonOf("bare", "app.json"), jsonOf("stack", "app.json")];
  const [bp, sp] = [pluginsOf(ba), pluginsOf(sa)];
  for (const p of sp.filter(p => !bp.includes(p) && !STACK_NAMES.includes(p)))
    found.push(`stack's app.json gained ${p}`);
  for (const p of bp.filter(p => !sp.includes(p))) found.push(`stack's app.json lost the plugin ${p}`);
  if (!Bun.deepEquals(withoutPlugins(ba), withoutPlugins(sa)))
    found.push("bare and stack differ in app.json outside plugins");
  return found;
};

// stack to full: Expo's demo removed and template/ laid over it, as the scaffold does.
// The package.json overlay is opinion except the stack blocks and the dependencies.
const opinionLayer = (trees: Record<Arm, Map<string, bigint | number>>) => {
  const found = mismatches(overlaid(trees.stack, filesOf(TEMPLATE), DEMO_PATHS), trees.full).map(
    path => `full is not stack plus the opinion layer at ${path}`
  );
  const [s, f] = [jsonOf("stack", "package.json"), jsonOf("full", "package.json")];
  if (!Bun.deepEquals(s.dependencies, f.dependencies)) found.push("stack and full have different dependencies");
  for (const [key, value] of Object.entries(STACK_BLOCKS)) {
    if (!Bun.deepEquals(f[key], value)) found.push(`full's package.json ${key} is not the stack block`);
  }
  const fe = object(f.expo);
  if (!Bun.deepEquals({ install: fe.install, autolinking: fe.autolinking }, STACK_EXPO))
    found.push("full's expo.install or expo.autolinking is not the stack block");
  if (!Bun.deepEquals(jsonOf("stack", "app.json"), jsonOf("full", "app.json")))
    found.push("stack and full differ in app.json");
  return found;
};

// ----- the run

for (const arm of ARMS) if (!existsSync(appOf(arm))) throw new Error(`${arm} fixture is missing: run fixtures.ts`);

const cli = codexVersion();
if (cli !== CHECKS.model.builderCli) problems.push(`codex is ${cli}, pinned ${CHECKS.model.builderCli}`);

const results = await Promise.all(
  ARMS.map(async arm => {
    const env = prepareCodexHome(arm);
    const [prompt, turn, leaks] = await Promise.all([promptOf(arm, env), turnOf(arm, env), leaksOf(arm, env)]);
    const head = Bun.spawnSync(["git", "rev-parse", "--short", "HEAD"], { cwd: appOf(arm), stdout: "pipe" });
    const config = ["app.config.ts", "app.json"].map(name => join(appOf(arm), name)).filter(existsSync);
    const reactCompiler = /reactCompiler"?\s*:\s*(true|false)/.exec(
      config.map(p => readFileSync(p, "utf8")).join("\n")
    );
    return { arm, head: head.stdout.toString().trim(), reactCompiler: reactCompiler?.[1] ?? null, prompt, turn, leaks };
  })
);
const byArm = Object.fromEntries(results.map(r => [r.arm, r])) as Record<Arm, (typeof results)[number]>;

const systemSkills = (arm: Arm) =>
  byArm[arm].prompt.skills
    .filter(skill => skill.root.includes("/skills/.system"))
    .map(skill => skill.name)
    .sort();
const ownSkills = (arm: Arm) => byArm[arm].prompt.skills.filter(skill => skill.root.startsWith(appOf(arm)));

for (const arm of ARMS) {
  const { prompt, turn, leaks, reactCompiler } = byArm[arm];
  if (!Bun.deepEquals(prompt.tools, byArm.bare.prompt.tools))
    problems.push(`${arm} is offered different tools from bare`);
  if (prompt.tools.some(name => /mcp/i.test(name))) problems.push(`${arm} has an MCP tool`);
  if (!Bun.deepEquals(systemSkills(arm), systemSkills("bare"))) problems.push(`${arm} has different bundled skills`);

  // Skill roots: Codex's bundled system skills and the arm's own .agents/skills.
  const system = join(codexHomeOf(arm), "skills", ".system");
  const own = join(appOf(arm), ".agents", "skills");
  for (const root of prompt.roots) {
    if (!root.startsWith(system) && !root.startsWith(own))
      problems.push(`${arm} sees a skill root that is not its own: ${root}`);
  }
  // Codex leaves out a skill whose agents/openai.yaml sets allow_implicit_invocation: false.
  const listable = (existsSync(own) ? readdirSync(own) : []).filter(name => {
    const policy = join(own, name, "agents", "openai.yaml");
    return !existsSync(policy) || !/allow_implicit_invocation:\s*false/.test(readFileSync(policy, "utf8"));
  }).length;
  if (ownSkills(arm).length !== listable)
    problems.push(`${arm} ships ${listable} listable skills and Codex lists ${ownSkills(arm).length}`);

  const agentsMd = readFileSync(join(appOf(arm), "AGENTS.md"), "utf8").trim();
  if (prompt.agentsMd.length !== 1 || prompt.agentsMd[0]?.trim() !== agentsMd)
    problems.push(`${arm} does not load exactly its own AGENTS.md (${prompt.agentsMd.length} loaded)`);

  if (turn.contexts.length === 0) problems.push(`${arm}: the probe turn has no turn_context`);
  for (const c of turn.contexts) {
    if (c.model !== BUILDER.model) problems.push(`${arm}: probe ran on ${c.model}`);
    if (c.effort !== BUILDER.effort) problems.push(`${arm}: probe ran at effort ${c.effort}`);
    if (c.network !== "enabled") problems.push(`${arm}: the sandbox has no network`);
    for (const path of DENIED.filter(path => !c.denied.includes(path))) problems.push(`${arm}: ${path} is readable`);
  }
  for (const path of leaks) problems.push(`${arm}'s builder can read the key or the docs at ${path}`);
  if (reactCompiler !== "true") problems.push(`${arm}: reactCompiler is ${reactCompiler}`);
  if (arm !== "full" && turn.gateState !== null) problems.push(`${arm}: a gate ran, so it carries the opinion layer`);
}
if (byArm.full.turn.gateState === null)
  problems.push("full: the Stop hook left no gate state, so the gate does not run");
else if (byArm.full.turn.gate.stopBlocks > 0)
  problems.push(`full: the gate blocked ${byArm.full.turn.gate.stopBlocks} times at rest`);

const trees = Object.fromEntries(ARMS.map(arm => [arm, filesOf(appOf(arm))])) as Record<
  Arm,
  Map<string, bigint | number>
>;
const layers = { libraries: stackLayer(trees), opinions: opinionLayer(trees) };
problems.push(...layers.libraries, ...layers.opinions);

const summary = results.map(r => ({
  arm: r.arm,
  head: r.head,
  reactCompiler: r.reactCompiler,
  tools: r.prompt.tools,
  skillRoots: r.prompt.roots,
  ownSkills: ownSkills(r.arm)
    .map(s => s.name)
    .sort(),
  bundledSkills: systemSkills(r.arm),
  agentsMdCharacters: r.prompt.agentsMd.map(text => text.length),
  model: [...new Set(r.turn.contexts.map(c => c.model))],
  effort: [...new Set(r.turn.contexts.map(c => c.effort))],
  deniedReads: [...new Set(r.turn.contexts.flatMap(c => c.denied))].sort(),
  readableCopiesOfTheKeyOrDocs: r.leaks,
  gateAtRest: r.turn.gateState === null ? "no gate" : r.turn.gate.stopBlocks === 0 ? "passes" : "blocks",
}));

writeJson(join(RUNS, "probe.json"), {
  date: new Date().toISOString(),
  cli,
  stackPackages: STACK_PACKAGES,
  layers: {
    libraries: layers.libraries.length === 0 ? "stack is bare plus the stack layer" : layers.libraries,
    opinions: layers.opinions.length === 0 ? "full is stack plus the opinion layer" : layers.opinions,
  },
  results: summary,
  problems,
});

for (const r of summary) {
  console.log(
    `${r.arm.padEnd(5)} @ ${r.head}: ${r.tools.length} tools, ${r.ownSkills.length} own skills, ${r.bundledSkills.length} bundled, ` +
      `AGENTS.md ${r.agentsMdCharacters.join(", ")} chars, ${r.model.join(",")} at ${r.effort.join(",")}, ` +
      `${r.deniedReads.length} denied reads, ${r.readableCopiesOfTheKeyOrDocs.length} readable copies, gate: ${r.gateAtRest}`
  );
}
if (problems.length > 0) {
  console.error(`\nNOT COMPARABLE:\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log(
  "\nprobe: stack is bare plus the stack layer, full is stack plus the opinion layer, and no arm can read the key"
);
