// Reads each fixture's environment before any request is sent.
//
//   bun run eval/scripts/probe.ts
//
// checks.json asserts that the two arms differ only in the treatment: the same
// tools, the same subagents, no MCP server, and nothing from the operator's own
// settings. Those are assertions until something reads them, so this sends the
// cheapest possible prompt to each fixture with the same flags run.ts uses and
// records what the CLI reports back in its init row.
//
// The result is not a result. It is the evidence that the run was comparable, and
// it lands in eval/runs/probe.json for the results document to cite.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const HOME = process.env.HOME ?? "";
const WORK = join(HOME, "react-agent-stack-eval");
const RUNS = join(import.meta.dir, "..", "runs");
const ARMS = ["full", "bare"] as const;

const checks = JSON.parse(readFileSync(join(import.meta.dir, "..", "checks.json"), "utf8")) as {
  model: { builder: string };
};

type Init = {
  type?: string;
  subtype?: string;
  tools?: string[];
  agents?: string[];
  slash_commands?: string[];
  mcp_servers?: unknown[];
  model?: string;
};

// The same isolation flags run.ts uses. A probe that reads a different environment
// from the one the build runs in measures nothing.
const probe = async (arm: string) => {
  const cwd = join(WORK, arm);
  if (!existsSync(cwd)) throw new Error(`${arm} fixture is missing, so there is nothing to probe`);

  const proc = Bun.spawn(
    [
      "claude",
      "-p",
      "hi",
      "--output-format",
      "stream-json",
      "--verbose",
      "--model",
      checks.model.builder,
      "--setting-sources",
      "project",
      "--strict-mcp-config",
      "--permission-mode",
      "bypassPermissions",
    ],
    { cwd, stdout: "pipe", stderr: "pipe" },
  );

  const [out, err] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
  if ((await proc.exited) !== 0) throw new Error(`probe failed in ${arm}\n${err}`);

  const init = out
    .split("\n")
    .filter(line => line !== "")
    .flatMap(line => {
      try {
        return [JSON.parse(line) as Init];
      } catch {
        return [];
      }
    })
    .find(row => row.type === "system" && row.subtype === "init");

  if (init === undefined) throw new Error(`${arm}: no init row in the probe output`);

  // Skills arrive as slash commands. The scaffold's own are the ones defined in
  // that arm's .claude/skills; everything else is a Claude Code built-in. Nothing
  // from the operator's settings should appear in either arm, which is what
  // --setting-sources project is for and what this counts.
  const skillsDir = join(cwd, ".claude", "skills");
  const own = existsSync(skillsDir)
    ? [...new Bun.Glob("*/SKILL.md").scanSync({ cwd: skillsDir })].map(p => p.split("/")[0] ?? "")
    : [];

  const commands = init.slash_commands ?? [];
  const foreign = commands.filter(name => !own.includes(name));

  // The compiler rows are only meaningful if the compiler is on in both arms, and
  // SDK 57 turns it on in its own template, so this is not a scaffold difference.
  // Read from whichever config file the arm actually has.
  const config = ["app.config.ts", "app.json"]
    .map(name => join(cwd, name))
    .filter(existsSync)
    .map(path => readFileSync(path, "utf8"))
    .join("\n");
  // Quoted in app.json and bare in app.config.ts, so the closing quote is optional.
  const reactCompiler = /reactCompiler"?\s*:\s*(true|false)/.exec(config)?.[1] ?? null;

  // The gate at rest. An arm whose own gate fails on the code it shipped with is
  // not a baseline, and bare has no gate at all, which is itself the treatment.
  const gate = await (async () => {
    const pkg = JSON.parse(readFileSync(join(cwd, "package.json"), "utf8")) as {
      scripts?: Record<string, string>;
    };
    if (pkg.scripts?.verify === undefined) return "no gate";
    const proc = Bun.spawn(["bun", "run", "verify"], { cwd, stdout: "pipe", stderr: "pipe" });
    const [text] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
    const code = await proc.exited;
    // The gate prints one summary line, "verify: ok (7 checks)". Quoted rather than
    // recounted, so a change to the gate's own output shows up here as itself.
    const summary = /verify:\s*ok\s*\(([^)]+)\)/.exec(text)?.[1];
    if (code !== 0) return `FAILS at rest (exit ${code})`;
    return summary === undefined ? "ok, but its summary line did not parse" : `ok, ${summary}`;
  })();

  return {
    reactCompiler,
    gate,
    arm,
    model: init.model ?? null,
    tools: (init.tools ?? []).length,
    toolNames: init.tools ?? [],
    agents: init.agents ?? [],
    mcpServers: (init.mcp_servers ?? []).length,
    ownSkills: own.sort(),
    slashCommands: commands.length,
    slashCommandsNotItsOwn: foreign.sort(),
  };
};

const results = [];
for (const arm of ARMS) {
  console.log(`probing ${arm}`);
  results.push(await probe(arm));
}

const [full, bare] = results;
if (full === undefined || bare === undefined) throw new Error("both arms must probe");

// The comparisons checks.json asserts. A difference here is either the treatment
// or a leak, and the two are told apart by which field it is in.
const problems: string[] = [];
const sameTools = JSON.stringify(full.toolNames) === JSON.stringify(bare.toolNames);
if (!sameTools) problems.push("the tools arrays differ between the arms");
if (JSON.stringify(full.agents) !== JSON.stringify(bare.agents)) problems.push("the agents arrays differ");
if (full.mcpServers !== 0 || bare.mcpServers !== 0) problems.push("an arm has an MCP server configured");
// Compared as sets rather than as counts, and the difference is named. A count
// says the arms differ; the names say whether it is a leak from the operator or a
// built-in that one arm's own skill shadows, and only the first invalidates a run.
const onlyIn = (a: string[], b: string[]) => a.filter(name => !b.includes(name));
const extraInFull = onlyIn(full.slashCommandsNotItsOwn, bare.slashCommandsNotItsOwn);
const extraInBare = onlyIn(bare.slashCommandsNotItsOwn, full.slashCommandsNotItsOwn);

if (extraInFull.length > 0) {
  problems.push(
    `full has slash commands bare does not and that are not its own skills: ${extraInFull.join(", ")}. ` +
      "That is a leak from the operator's settings.",
  );
}
if (extraInBare.length > 0) {
  // The other direction is not a leak. A built-in missing from full is a built-in
  // whose name one of the scaffold's twelve skills takes, which is the treatment.
  const shadowed = extraInBare.filter(name => full.ownSkills.includes(name));
  const unexplained = extraInBare.filter(name => !full.ownSkills.includes(name));
  if (shadowed.length > 0) {
    console.log(`\nshadowed: full's own skills take the names ${shadowed.join(", ")} from the built-ins`);
  }
  if (unexplained.length > 0) {
    problems.push(
      `bare has slash commands full does not, and no skill of full's explains them: ${unexplained.join(", ")}`,
    );
  }
}
if (bare.ownSkills.length !== 0) problems.push("bare ships skills, so it is not a plain create-expo-app");
for (const r of results) {
  if (r.model !== checks.model.builder) problems.push(`${r.arm}: probe ran on ${r.model}`);
  if (r.reactCompiler !== "true")
    problems.push(`${r.arm}: reactCompiler is ${r.reactCompiler}, so the compiler rows are dropped`);
  if (r.gate.startsWith("FAILS")) problems.push(`${r.arm}: its own gate fails on the code it ships with`);
}

mkdirSync(RUNS, { recursive: true });
writeFileSync(join(RUNS, "probe.json"), `${JSON.stringify({ results, problems }, null, 2)}\n`);

for (const r of results) {
  console.log(
    `\n${r.arm}: ${r.tools} tools, ${r.agents.length} agents, ${r.mcpServers} mcp servers, ` +
      `${r.slashCommands} slash commands (${r.ownSkills.length} its own, ${r.slashCommandsNotItsOwn.length} not)`,
  );
  console.log(`  agents: ${r.agents.join(", ")}`);
  if (r.ownSkills.length > 0) console.log(`  its own skills: ${r.ownSkills.join(", ")}`);
  console.log(`  react compiler: ${r.reactCompiler ?? "not found"}`);
  console.log(`  gate at rest: ${r.gate}`);
}

if (problems.length > 0) {
  console.error(`\nNOT COMPARABLE:\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log("\nprobe: the two arms differ only in the treatment");
