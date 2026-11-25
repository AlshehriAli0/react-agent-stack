// Reads each fixture's environment before any request is sent, and diffs the three
// fixtures layer by layer.
//
//   bun run eval/scripts/probe.ts
//
// checks.json asserts that the arms differ only in their treatment. Those are
// assertions until something reads them, so this reads three things per arm and
// compares them:
//
//   what the model is shown   `codex debug prompt-input` renders the exact prompt a
//                             turn would start with: the tools, the skill roots and
//                             skills, and which AGENTS.md was loaded. No model call.
//   what a turn runs on       one `codex exec "hi"` with the flags and CODEX_HOME run.ts
//                             uses. Its rollout names the model, the effort and the
//                             sandbox, and in full the Stop hook must leave the gate's
//                             state file behind, which proves the gate runs under Codex
//                             and passes at rest.
//   what is on disk           the three trees, file by file. bare and stack may differ
//                             only in the stack layer, and stack and full only in the
//                             opinion layer, both as layers.ts defines them.
//
// The result is not a result. It is the evidence that the run was comparable, and it
// lands in eval/runs/probe.json for the results document to cite.

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

import { ARMS, type Arm, RUNS, WORK } from "./arms.ts";
import {
  codexHomeOf,
  codexVersion,
  eventsOf,
  execArgs,
  findRollout,
  gateOf,
  gateStateOf,
  itemsOf,
  prepareCodexHome,
  rolloutOf,
  threadIdOf,
  turnContextsOf,
} from "./codex.ts";
import {
  DEMO_PATHS,
  STACK_DIRS,
  STACK_FILES,
  object,
  STACK_PACKAGE_NAMES,
  STACK_VERSIONS,
  stackBlocks,
  stackBunfig,
  templateEntries,
  templatePackage,
} from "./layers.ts";

const checks = JSON.parse(readFileSync(join(import.meta.dir, "..", "checks.json"), "utf8")) as {
  model: { builder: string; builderEffort: string; builderCli: string };
};
const BUILDER = { model: checks.model.builder, effort: checks.model.builderEffort };

const problems: string[] = [];
const dirOf = (arm: Arm) => join(WORK, arm);

// ----- what the model is shown

type PromptItem = { type?: string; role?: string; tools?: Tool[]; content?: { text?: string }[] };
type Tool = { type?: string; name?: string; tools?: Tool[] };

const toolNames = (tools: Tool[], prefix = ""): string[] =>
  tools.flatMap(tool => {
    const name = `${prefix}${tool.name ?? tool.type ?? "?"}`;
    return tool.tools === undefined ? [name] : toolNames(tool.tools, `${name}.`);
  });

const promptOf = (arm: Arm) => {
  const cwd = dirOf(arm);
  const env = { ...process.env, ...prepareCodexHome(arm, cwd) };
  const proc = Bun.spawnSync(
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
    { cwd, env, stdout: "pipe", stderr: "pipe", stdin: "ignore" }
  );
  if (proc.exitCode !== 0) throw new Error(`${arm}: codex debug prompt-input failed\n${proc.stderr.toString()}`);
  const items = JSON.parse(proc.stdout.toString()) as PromptItem[];
  const texts = items.flatMap(item => (item.content ?? []).map(part => part.text ?? ""));

  const tools = items.flatMap(item => (item.type === "additional_tools" ? toolNames(item.tools ?? []) : []));

  const skillsText = texts.find(text => text.includes("<skills_instructions>")) ?? "";
  const roots: Record<string, string> = Object.fromEntries(
    [...skillsText.matchAll(/- `(r\d+)` = `([^`]+)`/g)].map(m => [m[1] ?? "", m[2] ?? ""])
  );
  const skills = [...skillsText.matchAll(/^- ([^:\n]+): .*\(file: (r\d+)\/([^)]+)\)$/gm)].map(m => ({
    name: m[1] ?? "",
    root: roots[m[2] ?? ""] ?? "?",
  }));

  const agentsMd = texts
    .filter(text => text.startsWith("# AGENTS.md instructions for "))
    .map(text => ({
      directory: text.split("\n")[0]?.replace("# AGENTS.md instructions for ", "") ?? "",
      text: /<INSTRUCTIONS>\n([\s\S]*)\n<\/INSTRUCTIONS>/.exec(text)?.[1] ?? "",
    }));

  return { tools, roots: Object.values(roots), skills, agentsMd };
};

// ----- what a turn runs on

const turnOf = async (arm: Arm) => {
  const cwd = dirOf(arm);
  const env = { ...process.env, ...prepareCodexHome(arm, cwd) };
  const proc = Bun.spawn(execArgs(BUILDER, cwd, "hi"), { cwd, env, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
  const [out, err] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
  if ((await proc.exited) !== 0) throw new Error(`${arm}: probe turn failed\n${err.slice(-1500)}`);
  const path = join(RUNS, `probe-${arm}.jsonl`);
  writeFileSync(path, out);
  const events = eventsOf(path);
  const threadId = threadIdOf(events) ?? "";
  const rolloutPath = findRollout(codexHomeOf(arm), threadId);
  if (rolloutPath === null) throw new Error(`${arm}: no rollout for the probe turn`);
  const rollout = rolloutOf(rolloutPath);
  return {
    threadId,
    contexts: turnContextsOf(rollout),
    gate: gateOf(rollout, itemsOf(events)),
    gateState: gateStateOf(arm, threadId),
  };
};

// ----- what is on disk

// Build output and lockfiles are not part of either layer. bun.lock differs exactly
// where package.json does, which is checked field by field instead, and the
// scaffold's gate leaves a tsconfig.tsbuildinfo behind when it runs.
const IGNORED = new Set(["node_modules", ".git", "bun.lock", "tsconfig.tsbuildinfo", ".expo", "ios", "android"]);

const filesOf = (root: string, dir = root, out = new Map<string, string>()) => {
  for (const entry of readdirSync(dir)) {
    if (IGNORED.has(entry)) continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) filesOf(root, path, out);
    else out.set(relative(root, path), readFileSync(path, "utf8"));
  }
  return out;
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// The arm's own name is written into package.json and app.json by create-expo-app.
// It is the one difference that is neither layer, so it is taken out before comparing.
const appJsonOf = (text: string | undefined) => {
  const expo = { ...object(object(JSON.parse(text ?? "{}")).expo) };
  delete expo.name;
  delete expo.slug;
  delete expo.scheme;
  return expo;
};

const pluginName = (plugin: unknown) => (Array.isArray(plugin) ? String(plugin[0]) : String(plugin));

const diffPaths = (a: Map<string, string>, b: Map<string, string>) =>
  [...new Set([...a.keys(), ...b.keys()])].filter(path => a.get(path) !== b.get(path)).sort();

const under = (path: string, prefixes: readonly string[]) =>
  prefixes.some(prefix => path === prefix || path.startsWith(`${prefix}/`));

// bare to stack: STACK_PACKAGES, the stack files and directories, the [install]
// section of bunfig.toml, the package.json blocks, and the config plugins that
// `expo install` registers in app.json. Nothing else, and nowhere near src/.
const checkStackLayer = (bare: Map<string, string>, stack: Map<string, string>) => {
  const found: string[] = [];
  const allowed = [...STACK_FILES, ...STACK_DIRS, "bunfig.toml", "package.json", "app.json"];
  for (const path of diffPaths(bare, stack)) {
    if (!under(path, allowed)) found.push(`bare and stack differ outside the stack layer: ${path}`);
  }
  if (stack.get("bunfig.toml") !== stackBunfig())
    found.push("stack's bunfig.toml is not the template's [install] section");

  const b = object(JSON.parse(bare.get("package.json") ?? "{}"));
  const s = object(JSON.parse(stack.get("package.json") ?? "{}"));
  const blocks = stackBlocks(templatePackage());
  for (const key of new Set([...Object.keys(b), ...Object.keys(s)])) {
    if (key === "name" || key === "dependencies") continue;
    if (key === "expo") {
      const { install, autolinking, ...rest } = object(s.expo);
      if (!same({ install, autolinking }, blocks.expo))
        found.push("stack's expo.install or expo.autolinking is not the template's");
      if (!same(rest, object(b.expo)))
        found.push("stack's expo block differs from bare's outside install and autolinking");
      continue;
    }
    if (key in blocks) {
      if (!same(s[key], blocks[key as keyof typeof blocks]))
        found.push(`stack's package.json ${key} is not the template's`);
      continue;
    }
    if (!same(b[key], s[key])) found.push(`bare and stack differ in package.json ${key}, which is not a stack block`);
  }
  const bd = object(b.dependencies);
  const sd = object(s.dependencies);
  for (const name of new Set([...Object.keys(bd), ...Object.keys(sd)])) {
    if (same(bd[name], sd[name])) continue;
    if (!STACK_PACKAGE_NAMES.includes(name)) found.push(`dependency ${name} differs and is not a stack package`);
    else if (sd[name] !== STACK_VERSIONS.get(name))
      found.push(`stack has ${name}@${String(sd[name])}, not the pinned version`);
  }
  for (const name of STACK_PACKAGE_NAMES) if (sd[name] === undefined) found.push(`stack is missing ${name}`);

  const ba = appJsonOf(bare.get("app.json"));
  const sa = appJsonOf(stack.get("app.json"));
  const bp = (Array.isArray(ba.plugins) ? ba.plugins : []).map(pluginName);
  const sp = (Array.isArray(sa.plugins) ? sa.plugins : []).map(pluginName);
  for (const plugin of sp.filter(p => !bp.includes(p))) {
    if (!STACK_PACKAGE_NAMES.includes(plugin))
      found.push(`stack's app.json gained a plugin that is not a stack package: ${plugin}`);
  }
  for (const plugin of bp.filter(p => !sp.includes(p))) found.push(`stack's app.json lost the plugin ${plugin}`);
  const { plugins: _bp, ...bRest } = ba;
  const { plugins: _sp, ...sRest } = sa;
  if (!same(bRest, sRest)) found.push("bare and stack differ in app.json outside expo.plugins");
  return found;
};

// stack to full: the stack layer is identical in both, and every other difference is
// a path template/ lays down or the scaffold removes. The package.json overlay is
// opinion except for the stack blocks and the dependencies, which must match.
const checkOpinionLayer = (stack: Map<string, string>, full: Map<string, string>) => {
  const found: string[] = [];
  const opinion = [...templateEntries(), ...DEMO_PATHS];
  for (const path of diffPaths(stack, full)) {
    if (path === "package.json" || path === "app.json") continue;
    if (under(path, [...STACK_FILES, ...STACK_DIRS]))
      found.push(`the stack layer differs between stack and full: ${path}`);
    else if (!under(path, opinion)) found.push(`stack and full differ outside the opinion layer: ${path}`);
  }
  if (!(full.get("bunfig.toml") ?? "").includes(stackBunfig().trim())) {
    found.push("full's bunfig.toml does not carry the stack's [install] section");
  }
  const s = object(JSON.parse(stack.get("package.json") ?? "{}"));
  const f = object(JSON.parse(full.get("package.json") ?? "{}"));
  if (!same(s.dependencies, f.dependencies)) found.push("stack and full have different dependencies");
  const blocks = stackBlocks(templatePackage());
  for (const key of ["reanimated", "overrides", "patchedDependencies"] as const) {
    if (!same(s[key], f[key])) found.push(`stack and full differ in package.json ${key}`);
  }
  const fe = object(f.expo);
  if (!same({ install: fe.install, autolinking: fe.autolinking }, blocks.expo))
    found.push("full's expo.install or autolinking moved");
  if (!same(appJsonOf(stack.get("app.json")), appJsonOf(full.get("app.json"))))
    found.push("stack and full differ in app.json");
  return found;
};

// ----- the run

const reactCompilerOf = (arm: Arm) => {
  const config = ["app.config.ts", "app.json"]
    .map(name => join(dirOf(arm), name))
    .filter(existsSync)
    .map(path => readFileSync(path, "utf8"))
    .join("\n");
  return /reactCompiler"?\s*:\s*(true|false)/.exec(config)?.[1] ?? null;
};

const headOf = (arm: Arm) =>
  Bun.spawnSync(["git", "rev-parse", "--short", "HEAD"], { cwd: dirOf(arm), stdout: "pipe" })
    .stdout.toString()
    .trim();

for (const arm of ARMS) if (!existsSync(dirOf(arm))) throw new Error(`${arm} fixture is missing: run fixtures.ts`);
mkdirSync(RUNS, { recursive: true });

const cli = codexVersion();
if (!cli.endsWith(checks.model.builderCli.replace(/^codex-cli\s*/, "")))
  problems.push(`codex is ${cli}, pinned ${checks.model.builderCli}`);

const results = [];
for (const arm of ARMS) {
  console.log(`probing ${arm}`);
  const prompt = promptOf(arm);
  const turn = await turnOf(arm);
  results.push({ arm, head: headOf(arm), reactCompiler: reactCompilerOf(arm), prompt, turn });
}

const byArm = Object.fromEntries(results.map(r => [r.arm, r])) as Record<Arm, (typeof results)[number]>;

// The same tools in every arm. A tool one arm has and another lacks is a difference in
// the builder, not in the arm.
for (const arm of ARMS) {
  if (!same(byArm[arm].prompt.tools, byArm.bare.prompt.tools))
    problems.push(`${arm} is offered different tools from bare`);
  if (byArm[arm].prompt.tools.some(name => /mcp/i.test(name))) problems.push(`${arm} has an MCP tool`);
}

// Skill roots: Codex's bundled system skills, and the arm's own .agents/skills.
// Anything else is the operator's.
for (const arm of ARMS) {
  const system = join(codexHomeOf(arm), "skills", ".system");
  const own = join(dirOf(arm), ".agents", "skills");
  for (const root of byArm[arm].prompt.roots) {
    if (!root.startsWith(system) && !root.startsWith(own))
      problems.push(`${arm} sees a skill root that is not its own: ${root}`);
  }
  // A skill whose agents/openai.yaml sets allow_implicit_invocation: false is kept out
  // of the model's list until someone names it, so it is expected to be missing here.
  const listed = byArm[arm].prompt.skills.filter(skill => skill.root.startsWith(own)).length;
  const implicit = (existsSync(own) ? readdirSync(own) : []).filter(name => {
    const policy = join(own, name, "agents", "openai.yaml");
    return !existsSync(policy) || !/allow_implicit_invocation:\s*false/.test(readFileSync(policy, "utf8"));
  }).length;
  if (listed !== implicit) problems.push(`${arm} ships ${implicit} listable skills and Codex lists ${listed}`);
}
const systemSkills = (arm: Arm) =>
  byArm[arm].prompt.skills
    .filter(skill => skill.root.includes("/skills/.system"))
    .map(skill => skill.name)
    .sort();
for (const arm of ARMS) {
  if (!same(systemSkills(arm), systemSkills("bare"))) problems.push(`${arm} has different bundled skills from bare`);
}

// The only AGENTS.md an arm reads is its own.
for (const arm of ARMS) {
  const loaded = byArm[arm].prompt.agentsMd;
  const own = readFileSync(join(dirOf(arm), "AGENTS.md"), "utf8").trim();
  if (loaded.length !== 1) problems.push(`${arm} loads ${loaded.length} AGENTS.md files, not exactly its own`);
  else if (loaded[0]?.text.trim() !== own) problems.push(`${arm}'s loaded AGENTS.md is not the one in its directory`);
}

// The model, the effort and the sandbox, from the rollout rather than the flags.
for (const arm of ARMS) {
  const contexts = byArm[arm].turn.contexts;
  if (contexts.length === 0) problems.push(`${arm}: the probe turn has no turn_context`);
  for (const c of contexts) {
    if (c.model !== BUILDER.model) problems.push(`${arm}: probe ran on ${c.model}`);
    if (c.effort !== BUILDER.effort) problems.push(`${arm}: probe ran at effort ${c.effort}`);
    if (c.sandbox !== "workspace-write") problems.push(`${arm}: sandbox is ${c.sandbox}`);
    if (c.networkAccess !== true) problems.push(`${arm}: the sandbox has no network`);
  }
  if (byArm[arm].reactCompiler !== "true") problems.push(`${arm}: reactCompiler is ${byArm[arm].reactCompiler}`);
}

// The gate. full's Stop hook must run and pass at rest; the others have no hook at all.
const fullTurn = byArm.full.turn;
if (fullTurn.gateState === null)
  problems.push("full: the Stop hook left no gate state, so the gate does not run under Codex");
else if (fullTurn.gate.stopBlocks > 0)
  problems.push(`full: the gate blocked ${fullTurn.gate.stopBlocks} times at rest`);
for (const arm of ["bare", "stack"] as const) {
  if (byArm[arm].turn.gateState !== null) problems.push(`${arm}: a gate ran, so it is carrying the opinion layer`);
}

// The layers.
const trees = Object.fromEntries(ARMS.map(arm => [arm, filesOf(dirOf(arm))])) as Record<Arm, Map<string, string>>;
const stackLayer = checkStackLayer(trees.bare, trees.stack);
const opinionLayer = checkOpinionLayer(trees.stack, trees.full);
problems.push(...stackLayer, ...opinionLayer);

const summary = results.map(r => ({
  arm: r.arm,
  head: r.head,
  reactCompiler: r.reactCompiler,
  tools: r.prompt.tools,
  skillRoots: r.prompt.roots,
  ownSkills: r.prompt.skills
    .filter(s => s.root.startsWith(join(dirOf(r.arm), ".agents")))
    .map(s => s.name)
    .sort(),
  bundledSkills: systemSkills(r.arm),
  agentsMd: r.prompt.agentsMd.map(a => ({ directory: a.directory, characters: a.text.length })),
  model: [...new Set(r.turn.contexts.map(c => c.model))],
  effort: [...new Set(r.turn.contexts.map(c => c.effort))],
  sandbox: [...new Set(r.turn.contexts.map(c => c.sandbox))],
  gateAtRest: r.turn.gateState === null ? "no gate" : r.turn.gate.stopBlocks === 0 ? "passes" : "blocks",
}));

writeFileSync(
  join(RUNS, "probe.json"),
  `${JSON.stringify(
    {
      date: new Date().toISOString(),
      cli,
      layers: {
        "bare-stack": stackLayer.length === 0 ? "only the stack layer" : stackLayer,
        "stack-full": opinionLayer.length === 0 ? "only the opinion layer" : opinionLayer,
        filesDiffering: {
          "bare-stack": diffPaths(trees.bare, trees.stack),
          "stack-full": diffPaths(trees.stack, trees.full).length,
        },
      },
      results: summary,
      problems,
    },
    null,
    2
  )}\n`
);

for (const r of summary) {
  console.log(
    `\n${r.arm} @ ${r.head}: ${r.tools.length} tools, ${r.ownSkills.length} own skills, ${r.bundledSkills.length} bundled, ` +
      `AGENTS.md ${r.agentsMd.map(a => `${a.characters} chars`).join(", ")}`
  );
  console.log(
    `  ${r.model.join(",")} at ${r.effort.join(",")}, ${r.sandbox.join(",")}, react compiler ${r.reactCompiler}`
  );
  console.log(`  gate at rest: ${r.gateAtRest}`);
}
console.log(`\nbare-stack: ${diffPaths(trees.bare, trees.stack).join(", ")}`);
console.log(`stack-full: ${diffPaths(trees.stack, trees.full).length} paths differ`);

if (problems.length > 0) {
  console.error(`\nNOT COMPARABLE:\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log("\nprobe: bare and stack differ only in the stack layer, stack and full only in the opinion layer");
