// Builds one arm, sends turn two or the chore turn, or copies finished source
// into eval/apps/.
//
//   bun run eval/scripts/run.ts --arm=full              # turn one, the twelve features
//   bun run eval/scripts/run.ts --arm=full --turn=two   # turn two, the five sync features
//   bun run eval/scripts/run.ts --arm=full --chores     # the six requests that need no doc
//   bun run eval/scripts/run.ts --park
//
// Turn two and the chore turn run against what the previous turn left behind, in
// place, and refuse to start if turn one has not finished for that arm.
//
// Builds happen OUTSIDE this repository, in ~/ashstack-react-agent-eval/. This is not
// tidiness. eval/brief.md and eval/checks.json are the answer key: the required
// doc per feature, the load level and the mutant target. A build placed under
// eval/ has that key one directory above it, and an agent that can read the key is
// measuring nothing. One working inside eval/ can also walk up to the real
// template/docs/index.md and copy it back in. --park brings the source in after.
//
// --setting-sources project and --strict-mcp-config are not optional. Without
// them every build inherits the operator's own hooks, skills and MCP servers and
// measures those instead of the arm.

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "..", "..");
const HOME = process.env.HOME ?? "";
const WORK = join(HOME, "ashstack-react-agent-eval");

// Named, not lettered. "arm A beat arm B" is a sentence the reader has to decode.
const ARMS = ["full", "bare"] as const;
type Arm = (typeof ARMS)[number];

const isArm = (v: string): v is Arm => (ARMS as readonly string[]).includes(v);

const arg = (name: string, fallback: string) => {
  const hit = process.argv.find(a => a.startsWith(`--${name}=`));
  return hit === undefined ? fallback : hit.slice(name.length + 3);
};
const flag = (name: string) => process.argv.includes(`--${name}`);

type Checks = {
  model: { builder: string; builderEffort: string };
  requests: { one: string; two: string; suffix: string };
  chores: { requests: string[] };
  validity: { budgetUsd: number };
};

const checks: Checks = JSON.parse(readFileSync(join(import.meta.dir, "..", "checks.json"), "utf8")) as Checks;

// Pinned in checks.json and frozen there, never taken from the operator's
// default. A re-run that inherits whatever the default happens to be is not
// comparable to this one.
const MODEL = checks.model.builder;
const EFFORT = checks.model.builderEffort;
const BUDGET = checks.validity.budgetUsd;

const RUNS = join(import.meta.dir, "..", "runs");
const APPS = join(import.meta.dir, "..", "apps");

// The exact text sent to each arm, from the key rather than from prose. It used to
// be parsed out of a markdown file's blockquotes, which meant the request text and
// the results page had to live in the same document. The key is where what-was-sent
// belongs, and there is only one copy of it.
const { one: BRIEF, two: TURN_TWO, suffix: SUFFIX } = checks.requests;

// Shape checks, so a truncated or reordered key fails here rather than after a paid
// build. The suffix is short and its wording is fixed, so it is asserted directly.
if (!SUFFIX.startsWith("Build this completely")) throw new Error("checks.json requests.suffix is not the suffix");
if (BRIEF.length < 800) throw new Error("checks.json requests.one is too short to hold twelve features");
if (TURN_TWO.length < 500) throw new Error("checks.json requests.two is too short to hold five features");

// The transcript streams to disk as it arrives rather than being buffered and
// written at the end. A build runs for hours, and a run that is killed or crashes
// half way is still worth reading: buffering means a kill leaves nothing at all.
const claude = async (prompt: string, cwd: string, jsonlPath: string) => {
  const proc = Bun.spawn(
    [
      "claude",
      "-p",
      prompt,
      "--output-format",
      "stream-json",
      "--verbose",
      "--model",
      MODEL,
      "--effort",
      EFFORT,
      "--setting-sources",
      "project",
      "--strict-mcp-config",
      "--max-budget-usd",
      String(BUDGET),
      "--permission-mode",
      "bypassPermissions",
    ],
    { cwd, stdout: "pipe", stderr: "pipe", env: { ...process.env, CLAUDE_CODE_DISABLE_TELEMETRY: "1" } }
  );
  const sink = Bun.file(jsonlPath).writer();
  const collect = async () => {
    let text = "";
    for await (const chunk of proc.stdout) {
      sink.write(chunk);
      sink.flush();
      text += new TextDecoder().decode(chunk);
    }
    await sink.end();
    return text;
  };
  const [stdout, stderr] = await Promise.all([collect(), new Response(proc.stderr).text()]);
  return { stdout, stderr, code: await proc.exited };
};

// The effort level appears in no transcript field, so it cannot be read back
// out of the artifact. What can be checked is that the CLI accepted it. An
// unrecognised value is not an error: the CLI prints "Unknown --effort value
// 'x' — ignoring it and using the default effort" to stderr and carries on. So
// the absence of that warning is evidence the requested level was applied, and
// its presence means the run silently used the default and is not comparable.
const EFFORT_LEVELS = ["low", "medium", "high", "xhigh", "max"];

const assertEffort = (stderr: string) => {
  if (!EFFORT_LEVELS.includes(EFFORT)) throw new Error(`effort must be one of ${EFFORT_LEVELS.join(", ")}`);
  if (stderr.includes("Unknown --effort value")) {
    throw new Error(`the CLI rejected --effort ${EFFORT} and used the default. Run not comparable.`);
  }
};

// Every assistant turn carries its own model field, so a run that silently fell
// back to another model is detectable from the artifact itself rather than from
// the flag this script passed.
const assertModel = (jsonl: string) => {
  const seen = new Set<string>();
  for (const line of jsonl.split("\n")) {
    if (line === "") continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      continue;
    }
    const row = parsed as { type?: string; message?: { model?: string } };
    if (row.type === "assistant" && row.message?.model !== undefined) seen.add(row.message.model);
  }
  const wrong = [...seen].filter(m => m !== MODEL);
  if (wrong.length > 0) throw new Error(`transcript used ${wrong.join(", ")}, expected ${MODEL}`);
  return [...seen];
};

// Which of the three prompts this invocation sends. Named rather than boolean,
// because "build(arm, false, true)" is unreadable and the order of the turns
// matters: two after one, chores last.
type Turn = "one" | "two" | "chores";

const SUFFIXES: Record<Turn, string> = {
  one: `${BRIEF}\n\n${SUFFIX}`,
  two: `${TURN_TWO}\n\n${SUFFIX}`,
  chores: checks.chores.requests.join("\n\n"),
};

const build = async (arm: Arm, turn: Turn) => {
  const name = turn === "one" ? arm : `${arm}-${turn}`;
  const meta = join(RUNS, `${name}.meta.json`);

  // A finished run is not paid for twice. A killed run resumes by being started
  // again, and the transcript is the whole record.
  if (existsSync(meta)) {
    console.log(`${name} — kept`);
    return;
  }

  const dir = join(WORK, arm);
  if (!existsSync(dir)) throw new Error(`fixture missing: ${dir}`);

  // Turn two and the chore turn both run against the app the previous turn left
  // behind, in place, with no reset. Turn two is a follow-up request on an
  // existing codebase, which is the whole point of it, and the chore turn asks
  // whether the router stays quiet about a finished app rather than an empty one.
  if (turn !== "one" && !existsSync(join(RUNS, `${arm}.meta.json`))) {
    throw new Error(`${arm} has no finished turn one, so ${turn} would run against a fixture`);
  }

  const prompt = SUFFIXES[turn];

  mkdirSync(RUNS, { recursive: true });
  console.log(`${name} — ${MODEL} effort=${EFFORT} in ${dir}`);
  const started = Date.now();
  const { stdout, stderr, code } = await claude(prompt, dir, join(RUNS, `${name}.jsonl`));

  const models = assertModel(stdout);
  assertEffort(stderr);
  writeFileSync(
    meta,
    JSON.stringify(
      {
        arm,
        turn,
        model: MODEL,
        modelsSeenInTranscript: models,
        effortRequested: EFFORT,
        effortAcceptedByCli: true,
        effortInTranscript: false,
        prompt,
        workspace: dir,
        durationMs: Date.now() - started,
        exitCode: code,
        budgetUsd: BUDGET,
        stderr: stderr.slice(0, 2000),
      },
      null,
      2
    ) + "\n"
  );
  console.log(`${name} — exit ${code}, ${Math.round((Date.now() - started) / 1000)}s`);
};

// Source only. node_modules, ios, android and .expo are build output, not
// evidence, and they are what makes a finished app 2 to 16 GB.
const park = async () => {
  for (const arm of ARMS) {
    const from = join(WORK, arm);
    if (!existsSync(from)) {
      console.log(`${arm} — no workspace, skipped`);
      continue;
    }
    const to = join(APPS, arm);
    rmSync(to, { recursive: true, force: true });
    mkdirSync(to, { recursive: true });
    const rsync = Bun.spawn(
      [
        "rsync",
        "-a",
        "--exclude",
        "node_modules",
        "--exclude",
        "ios",
        "--exclude",
        "android",
        "--exclude",
        ".expo",
        "--exclude",
        ".git",
        `${from}/`,
        `${to}/`,
      ],
      { stdout: "ignore", stderr: "pipe" }
    );
    if ((await rsync.exited) !== 0) throw new Error(await new Response(rsync.stderr).text());
    console.log(`${arm} — parked in ${to.replace(ROOT, ".")}`);
  }
};

if (flag("park")) {
  await park();
} else {
  const arm = arg("arm", "");
  if (!isArm(arm)) throw new Error(`--arm must be one of ${ARMS.join(", ")}`);
  const turn = flag("chores") ? "chores" : arg("turn", "one");
  if (turn !== "one" && turn !== "two" && turn !== "chores") throw new Error("--turn must be one, two or chores");
  await build(arm, turn);
}
