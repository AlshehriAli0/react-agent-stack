// Builds one arm for one turn, or copies finished source into eval/apps/.
//
//   bun run eval/scripts/run.ts --arm=full              # turn one, the twelve features
//   bun run eval/scripts/run.ts --arm=full --turn=two   # turn two, the five sync features
//   bun run eval/scripts/run.ts --arm=full --chores     # the six requests that need no doc
//   bun run eval/scripts/run.ts --park
//
// Turn two and the chore turn run in place on what the previous turn left behind.
// Per turn this writes, under eval/runs/<arm>/:
//
//   <turn>.jsonl          the `codex exec --json` stream, written as it arrives
//   <turn>.rollout.jsonl  the session rollout of the turn and of each of its sub-agents
//   <turn>.meta.json      what was sent, how long it took, tokens, and whether it is valid
//   <turn>.gate.json      gate cycles and cap hits
//   <turn>.lint.json      the referee lint at the end of the turn, per rule module

import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";

import {
  appOf,
  APPS,
  ARMS,
  type Arm,
  CHECKS,
  fromRoot,
  isArm,
  runFile,
  type Turn,
  TURNS,
  writeAtomic,
  writeJson,
} from "./arms.ts";
import {
  authoredBy,
  codexVersion,
  completedOf,
  DENIED,
  eventsOf,
  execArgs,
  gateOf,
  gateStateOf,
  prepareCodexHome,
  rolloutOf,
  threadIdOf,
  turnContextsOf,
  turnRollouts,
  usageOf,
} from "./codex.ts";
import { lintWithReferee, printLint } from "./referee.ts";

const arg = (name: string) => process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3);

const BUILDER = { model: CHECKS.model.builder, effort: CHECKS.model.builderEffort };
const TIMEOUT_MS = CHECKS.validity.timeoutMinutes * 60_000;
const { one, two, suffix } = CHECKS.requests;

const PROMPTS: Record<Turn, string> = {
  one: `${one}\n\n${suffix}`,
  two: `${two}\n\n${suffix}`,
  chores: CHECKS.chores.requests.join("\n\n"),
};

// Each turn runs on what the one before it left.
const AFTER: Partial<Record<Turn, Turn>> = { two: "one", chores: "two" };

// A killed or crashed build is still worth reading, so the stream goes to disk as it
// arrives.
const codex = async (prompt: string, arm: Arm, jsonlPath: string) => {
  const cwd = appOf(arm);
  const env = prepareCodexHome(arm);
  const proc = Bun.spawn(execArgs(BUILDER, cwd, prompt), { cwd, env, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    proc.kill();
  }, TIMEOUT_MS);
  const sink = Bun.file(jsonlPath).writer();
  const collect = async () => {
    for await (const chunk of proc.stdout) {
      sink.write(chunk);
      sink.flush();
    }
    await sink.end();
  };
  const [, stderr] = await Promise.all([collect(), new Response(proc.stderr).text()]);
  const code = await proc.exited;
  clearTimeout(timer);
  return { stderr, code, timedOut };
};

// A new Codex release changes the system prompt and the tools, which is a different
// builder, so the version is checked before anything is paid for.
const assertCli = () => {
  const cli = codexVersion();
  if (cli !== CHECKS.model.builderCli)
    throw new Error(`codex --version says ${cli}; checks.json pins ${CHECKS.model.builderCli}`);
  return cli;
};

// Every turn_context row, the sub-agents' included, names the model, the effort and
// the read denials Codex actually applied.
const invalidity = (contexts: ReturnType<typeof turnContextsOf>) => [
  ...(contexts.length === 0 ? ["the rollout has no turn_context row"] : []),
  ...[...new Set(contexts.map(c => c.model))].filter(m => m !== BUILDER.model).map(m => `model ${m}`),
  ...[...new Set(contexts.map(c => c.effort))].filter(e => e !== BUILDER.effort).map(e => `effort ${e}`),
  ...(contexts.some(c => DENIED.some(path => !c.denied.includes(path))) ? ["a turn ran without the read denials"] : []),
];

const build = async (arm: Arm, turn: Turn) => {
  const meta = runFile(arm, `${turn}.meta.json`);
  if (existsSync(meta)) {
    console.log(`${arm} ${turn} — kept`);
    return;
  }
  if (!existsSync(appOf(arm))) throw new Error(`fixture missing: ${appOf(arm)}`);
  const previous = AFTER[turn];
  if (previous !== undefined && !existsSync(runFile(arm, `${previous}.meta.json`))) {
    throw new Error(`${arm} has no finished turn ${previous}, which ${turn} runs on`);
  }

  const cli = assertCli();
  const prompt = PROMPTS[turn];
  console.log(`${arm} ${turn} — ${BUILDER.model} effort=${BUILDER.effort} in ${appOf(arm)}`);
  const started = Date.now();
  const jsonl = runFile(arm, `${turn}.jsonl`);
  mkdirSync(dirname(jsonl), { recursive: true });
  const { stderr, code, timedOut } = await codex(prompt, arm, jsonl);
  const durationMs = Date.now() - started;

  const events = eventsOf(jsonl);
  const threadId = threadIdOf(events);
  if (threadId === undefined) throw new Error(`${arm} ${turn}: no thread.started row, so no rollout to find`);
  const rollouts = turnRollouts(arm, threadId);
  if (rollouts.length === 0) throw new Error(`${arm} ${turn}: no rollout for thread ${threadId}`);
  const rolloutPath = runFile(arm, `${turn}.rollout.jsonl`);
  writeAtomic(rolloutPath, `${rollouts.map(path => readFileSync(path, "utf8").trimEnd()).join("\n")}\n`);
  const rows = rolloutOf(rolloutPath);
  const completed = completedOf(rows);
  const contexts = turnContextsOf(rows);
  const invalid = [...invalidity(contexts), ...(timedOut ? ["timed out"] : [])];

  const gate = { ...gateOf(completed), finalState: gateStateOf(arm, threadId) };
  writeJson(runFile(arm, `${turn}.gate.json`), gate);
  const lint = lintWithReferee(appOf(arm), authoredBy(arm));
  writeJson(runFile(arm, `${turn}.lint.json`), lint);

  // Last, because a meta file is what marks the turn finished.
  writeJson(meta, {
    arm,
    turn,
    cli,
    model: BUILDER.model,
    effort: BUILDER.effort,
    invalid,
    modelsSeenInRollout: [...new Set(contexts.map(c => c.model))],
    effortsSeenInRollout: [...new Set(contexts.map(c => c.effort))],
    threadId,
    threads: rollouts.length,
    prompt,
    workspace: appOf(arm),
    durationMs,
    exitCode: code,
    timedOut,
    timeoutMinutes: CHECKS.validity.timeoutMinutes,
    usage: usageOf(events),
    stderr: stderr.slice(-2000),
  });
  console.log(
    `${arm} ${turn} — exit ${code}, ${Math.round(durationMs / 1000)}s, ${rollouts.length} threads, ` +
      `${gate.cycles} gate cycles, ${gate.capHits} cap hits`
  );
  printLint(`${arm} ${turn} referee lint`, lint);
  if (invalid.length > 0) {
    console.error(`${arm} ${turn} is NOT VALID and is not scored: ${invalid.join("; ")}`);
    process.exitCode = 1;
  }
};

// Source only. node_modules, ios, android and .expo are build output, and they are
// what makes a finished app 2 to 16 GB.
const park = async () => {
  const excludes = ["node_modules", "ios", "android", ".expo", ".git"].flatMap(name => ["--exclude", name]);
  await Promise.all(
    ARMS.filter(arm => existsSync(appOf(arm))).map(async arm => {
      const to = join(APPS, arm);
      rmSync(to, { recursive: true, force: true });
      mkdirSync(to, { recursive: true });
      const rsync = Bun.spawn(["rsync", "-a", ...excludes, `${appOf(arm)}/`, `${to}/`], { stderr: "pipe" });
      if ((await rsync.exited) !== 0) throw new Error(await new Response(rsync.stderr).text());
      console.log(`${arm} — parked in ${fromRoot(to)}`);
    })
  );
};

if (process.argv.includes("--park")) {
  await park();
} else {
  const arm = arg("arm") ?? "";
  if (!isArm(arm)) throw new Error(`--arm must be one of ${ARMS.join(", ")}`);
  const wanted = process.argv.includes("--chores") ? "chores" : (arg("turn") ?? "one");
  const turn = TURNS.find(t => t === wanted);
  if (turn === undefined) throw new Error(`--turn must be one of ${TURNS.join(", ")}`);
  await build(arm, turn);
}
