// Builds one arm for one step, or copies finished source into eval/apps/.
//
//   bun run eval/scripts/run.ts --arm=full              # turn one, the twelve features
//   bun run eval/scripts/run.ts --arm=full --turn=two   # turn two, the five sync features
//   bun run eval/scripts/run.ts --arm=full --chores     # the six requests that need no doc
//   bun run eval/scripts/run.ts --arm=full --change=1   # change request 1, after the chores
//   bun run eval/scripts/run.ts --arm=full --rep=2      # any of the above, on the second build
//   bun run eval/scripts/run.ts --park [--rep=2]
//
// Every step runs in place on what the step before it left, each as its own fresh
// `codex exec`. Per step this writes, under eval/runs/<arm>[-r<k>]/:
//
//   <step>.jsonl          the `codex exec --json` stream, written as it arrives
//   <step>.rollout.jsonl  the session rollout of the step and of each of its sub-agents
//   <step>.meta.json      what was sent, how long it took, tokens, and whether it is valid
//   <step>.gate.json      gate cycles and cap hits
//   <step>.lint.json      the referee lint at the end of the step, per rule module
//
// and for a change request also:
//
//   <step>.diff           the change alone, from snapshots taken either side of it
//   <step>.change.json    files touched, lines added and removed, and whether the app
//                         typechecks and bundles before and after

import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname } from "node:path";

import { buildCheck, diffOf, exec, snapshot } from "./app.ts";
import {
  appOf,
  armOption,
  ARMS,
  type Arm,
  changeStep,
  CHECKS,
  fromRoot,
  option,
  parkedOf,
  previousStep,
  type Rep,
  repOption,
  runFile,
  STEPS,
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

const BUILDER = { model: CHECKS.model.builder, effort: CHECKS.model.builderEffort };
const TIMEOUT_MS = CHECKS.validity.timeoutMinutes * 60_000;
const { one, two, suffix } = CHECKS.requests;

const PROMPTS: Record<string, string> = {
  one: `${one}\n\n${suffix}`,
  two: `${two}\n\n${suffix}`,
  chores: CHECKS.chores.requests.join("\n\n"),
  ...Object.fromEntries(CHECKS.changes.requests.map(c => [changeStep(c.id), `${c.request}\n\n${suffix}`])),
};

// A killed or crashed build is still worth reading, so the stream goes to disk as it
// arrives.
const codex = async (prompt: string, arm: Arm, rep: Rep, jsonlPath: string) => {
  const cwd = appOf(arm, rep);
  const env = prepareCodexHome(arm, rep);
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

const build = async (arm: Arm, rep: Rep, step: string) => {
  const file = (name: string) => runFile(arm, `${step}.${name}`, rep);
  const meta = file("meta.json");
  if (existsSync(meta)) {
    console.log(`${arm} r${rep} ${step} — kept`);
    return;
  }
  const app = appOf(arm, rep);
  if (!existsSync(app)) throw new Error(`fixture missing: ${app}`);
  const previous = previousStep(step);
  if (previous !== undefined && !existsSync(runFile(arm, `${previous}.meta.json`, rep))) {
    throw new Error(`${arm} r${rep} has no finished ${previous}, which ${step} runs on`);
  }

  const cli = assertCli();
  const prompt = PROMPTS[step] ?? "";
  const isChange = step.startsWith("change-");
  console.log(`${arm} r${rep} ${step} — ${BUILDER.model} effort=${BUILDER.effort} in ${app}`);
  // The before side of a change: its snapshot, and whether the tree it inherits builds.
  const before = isChange
    ? { sha: await snapshot(arm, rep, `before ${step}`), build: await buildCheck(arm, app) }
    : null;

  const started = Date.now();
  const jsonl = file("jsonl");
  mkdirSync(dirname(jsonl), { recursive: true });
  const { stderr, code, timedOut } = await codex(prompt, arm, rep, jsonl);
  const durationMs = Date.now() - started;

  const events = eventsOf(jsonl);
  const threadId = threadIdOf(events);
  if (threadId === undefined) throw new Error(`${arm} r${rep} ${step}: no thread.started row, so no rollout to find`);
  const rollouts = turnRollouts(arm, threadId, rep);
  if (rollouts.length === 0) throw new Error(`${arm} r${rep} ${step}: no rollout for thread ${threadId}`);
  const rolloutPath = file("rollout.jsonl");
  writeAtomic(rolloutPath, `${rollouts.map(path => readFileSync(path, "utf8").trimEnd()).join("\n")}\n`);
  const rows = rolloutOf(rolloutPath);
  const completed = completedOf(rows);
  const contexts = turnContextsOf(rows);
  const invalid = [...invalidity(contexts), ...(timedOut ? ["timed out"] : [])];

  const gate = { ...gateOf(completed), finalState: gateStateOf(arm, threadId, rep) };
  writeJson(file("gate.json"), gate);
  const lint = lintWithReferee(app, authoredBy(arm, rep));
  writeJson(file("lint.json"), lint);
  if (before !== null) await recordChange(arm, rep, step, before);

  // Last, because a meta file is what marks the step finished.
  writeJson(meta, {
    arm,
    rep,
    turn: step,
    cli,
    model: BUILDER.model,
    effort: BUILDER.effort,
    invalid,
    modelsSeenInRollout: [...new Set(contexts.map(c => c.model))],
    effortsSeenInRollout: [...new Set(contexts.map(c => c.effort))],
    threadId,
    threads: rollouts.length,
    prompt,
    workspace: app,
    durationMs,
    exitCode: code,
    timedOut,
    timeoutMinutes: CHECKS.validity.timeoutMinutes,
    usage: usageOf(events),
    stderr: stderr.slice(-2000),
  });
  console.log(
    `${arm} r${rep} ${step} — exit ${code}, ${Math.round(durationMs / 1000)}s, ${rollouts.length} threads, ` +
      `${gate.cycles} gate cycles, ${gate.capHits} cap hits`
  );
  printLint(`${arm} r${rep} ${step} referee lint`, lint);
  if (invalid.length > 0) {
    console.error(`${arm} r${rep} ${step} is NOT VALID and is not scored: ${invalid.join("; ")}`);
    process.exitCode = 1;
  }
};

type Before = { sha: string; build: Awaited<ReturnType<typeof buildCheck>> };

// The snapshot is taken before the build check, so nothing the checkers leave behind
// can reach the diff.
const recordChange = async (arm: Arm, rep: Rep, step: string, before: Before) => {
  const after = await snapshot(arm, rep, step);
  const [{ patch, ...diff }, build] = await Promise.all([
    diffOf(arm, rep, before.sha, after),
    buildCheck(arm, appOf(arm, rep)),
  ]);
  writeAtomic(runFile(arm, `${step}.diff`, rep), patch);
  writeJson(runFile(arm, `${step}.change.json`, rep), {
    arm,
    rep,
    step,
    snapshots: { before: before.sha, after },
    ...diff,
    build: { before: before.build, after: build },
  });
  console.log(
    `${arm} r${rep} ${step} — ${diff.filesTouched} files, +${diff.added} -${diff.removed}, ` +
      `typecheck ${build.typecheck.ok ? "ok" : "FAILS"}, bundle ${build.bundle.ok ? "ok" : "FAILS"}`
  );
};

// Source only. node_modules, ios, android and .expo are build output, and they are
// what makes a finished app 2 to 16 GB.
const park = async (rep: Rep) => {
  const excludes = ["node_modules", "ios", "android", ".expo", ".git"].flatMap(name => ["--exclude", name]);
  await Promise.all(
    ARMS.filter(arm => existsSync(appOf(arm, rep))).map(async arm => {
      const to = parkedOf(arm, rep);
      rmSync(to, { recursive: true, force: true });
      mkdirSync(to, { recursive: true });
      const rsync = await exec(["rsync", "-a", ...excludes, `${appOf(arm, rep)}/`, `${to}/`], process.cwd());
      if (rsync.code !== 0) throw new Error(rsync.stderr);
      console.log(`${arm} r${rep} — parked in ${fromRoot(to)}`);
    })
  );
};

const stepOption = () => {
  const change = option("change");
  const wanted =
    change !== null
      ? changeStep(Number(change))
      : process.argv.includes("--chores")
        ? "chores"
        : (option("turn") ?? "one");
  if (!STEPS.includes(wanted)) throw new Error(`no step ${wanted}; the steps are ${STEPS.join(", ")}`);
  return wanted;
};

if (process.argv.includes("--park")) await park(repOption());
else await build(armOption(), repOption(), stepOption());
