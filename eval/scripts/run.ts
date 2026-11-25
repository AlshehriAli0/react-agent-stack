// Builds one arm for one turn, or copies finished source into eval/apps/.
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
// tidiness. eval/checks.json is the answer key: the required doc per feature, the load
// level and the mutant targets. A build placed under eval/ has that key one directory
// above it, and one working inside eval/ can walk up to the real template/agent-docs
// and copy it back in. --park brings the source in after.
//
// The builder is Codex, isolated from the operator's own Codex setup by codex.ts. Per
// turn this writes, under eval/runs/<arm>/:
//
//   <turn>.jsonl          the `codex exec --json` stream, written as it arrives
//   <turn>.rollout.jsonl  the session rollout: model and effort per turn, hook prompts
//   <turn>.meta.json      what was sent, how long it took, tokens, and the checks below
//   <turn>.gate.json      gate cycles and cap hits, read from the rollout
//   <turn>.lint.json      the referee lint at the end of the turn, per rule module

import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { APPS, ARMS, type Arm, fromRoot, isArm, RUNS, runFile, type Turn, TURNS, WORK } from "./arms.ts";
import {
  authoredBy,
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
  usageOf,
  writesOf,
} from "./codex.ts";
import { lintWithReferee, printLint } from "./referee.ts";

const arg = (name: string, fallback: string) => {
  const hit = process.argv.find(a => a.startsWith(`--${name}=`));
  return hit === undefined ? fallback : hit.slice(name.length + 3);
};
const flag = (name: string) => process.argv.includes(`--${name}`);

type Checks = {
  model: { builder: string; builderEffort: string; builderCli: string };
  requests: { one: string; two: string; suffix: string };
  chores: { requests: string[] };
  validity: { timeoutMinutes: number };
};

const checks = JSON.parse(readFileSync(join(import.meta.dir, "..", "checks.json"), "utf8")) as Checks;

// Pinned in checks.json and frozen there, never taken from the operator's default.
const BUILDER = { model: checks.model.builder, effort: checks.model.builderEffort };
const TIMEOUT_MS = checks.validity.timeoutMinutes * 60_000;

// The exact text sent to each arm, from the key rather than from prose.
const { one: BRIEF, two: TURN_TWO, suffix: SUFFIX } = checks.requests;

// Shape checks, so a truncated or reordered key fails here rather than after a paid
// build. The suffix is short and its wording is fixed, so it is asserted directly.
if (!SUFFIX.startsWith("Build this completely")) throw new Error("checks.json requests.suffix is not the suffix");
if (BRIEF.length < 800) throw new Error("checks.json requests.one is too short to hold twelve features");
if (TURN_TWO.length < 500) throw new Error("checks.json requests.two is too short to hold five features");

const PROMPTS: Record<Turn, string> = {
  one: `${BRIEF}\n\n${SUFFIX}`,
  two: `${TURN_TWO}\n\n${SUFFIX}`,
  chores: checks.chores.requests.join("\n\n"),
};

// The CLI is pinned as well as the model. A new Codex release changes the system
// prompt and the tools the model is offered, which is a different builder.
const assertCli = () => {
  const version = codexVersion();
  const pinned = checks.model.builderCli;
  if (!version.endsWith(pinned.replace(/^codex-cli\s*/, ""))) {
    throw new Error(`codex --version says ${version}; checks.json pins ${pinned}`);
  }
  return version;
};

// The transcript streams to disk as it arrives rather than being buffered and written
// at the end. A build runs for hours, and a run that is killed or crashes half way is
// still worth reading: buffering means a kill leaves nothing at all.
const codex = async (prompt: string, arm: Arm, cwd: string, jsonlPath: string) => {
  const env = { ...process.env, ...prepareCodexHome(arm, cwd) };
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

// Every turn_context row carries the model and the effort Codex actually used, so a
// run that silently fell back to another model or effort is detectable from the
// artefact itself rather than from the flag this script passed.
const assertBuilder = (contexts: ReturnType<typeof turnContextsOf>) => {
  if (contexts.length === 0) throw new Error("the rollout has no turn_context row, so the model is not provable");
  const models = [...new Set(contexts.map(c => c.model ?? "missing"))];
  const efforts = [...new Set(contexts.map(c => c.effort ?? "missing"))];
  const wrong = [
    ...models.filter(m => m !== BUILDER.model).map(m => `model ${m}`),
    ...efforts.filter(e => e !== BUILDER.effort).map(e => `effort ${e}`),
  ];
  if (wrong.length > 0)
    throw new Error(`rollout used ${wrong.join(", ")}; expected ${BUILDER.model} at ${BUILDER.effort}`);
  return { models, efforts, sandbox: [...new Set(contexts.map(c => c.sandbox))], network: contexts[0]?.networkAccess };
};

const build = async (arm: Arm, turn: Turn) => {
  const meta = runFile(arm, `${turn}.meta.json`);

  // A finished run is not paid for twice. A killed run resumes by being started again,
  // and the transcript is the whole record.
  if (existsSync(meta)) {
    console.log(`${arm} ${turn} — kept`);
    return;
  }

  const dir = join(WORK, arm);
  if (!existsSync(dir)) throw new Error(`fixture missing: ${dir}`);

  // Turn two and the chore turn both run against the app the previous turn left
  // behind, in place, with no reset. Turn two is a follow-up request on an existing
  // codebase, which is the whole point of it, and the chore turn asks whether the
  // router stays quiet about a finished app rather than an empty one.
  if (turn !== "one" && !existsSync(runFile(arm, "one.meta.json"))) {
    throw new Error(`${arm} has no finished turn one, so ${turn} would run against a fixture`);
  }
  if (turn === "chores" && !existsSync(runFile(arm, "two.meta.json"))) {
    throw new Error(`${arm} has no finished turn two, and the chores run last`);
  }

  const cli = assertCli();
  const prompt = PROMPTS[turn];
  mkdirSync(join(RUNS, arm), { recursive: true });
  console.log(`${arm} ${turn} — ${BUILDER.model} effort=${BUILDER.effort} in ${dir}`);
  const started = Date.now();
  const jsonl = runFile(arm, `${turn}.jsonl`);
  const { stderr, code, timedOut } = await codex(prompt, arm, dir, jsonl);
  const durationMs = Date.now() - started;

  const events = eventsOf(jsonl);
  const items = itemsOf(events);
  const threadId = threadIdOf(events);
  if (threadId === undefined) throw new Error(`${arm} ${turn}: no thread.started row, so no rollout to find`);
  const rolloutPath = findRollout(codexHomeOf(arm), threadId);
  if (rolloutPath === null) throw new Error(`${arm} ${turn}: no rollout for thread ${threadId}`);
  copyFileSync(rolloutPath, runFile(arm, `${turn}.rollout.jsonl`));
  const rollout = rolloutOf(rolloutPath);
  const builder = assertBuilder(turnContextsOf(rollout));

  const gate = { ...gateOf(rollout, items), finalState: gateStateOf(arm, threadId) };
  writeFileSync(runFile(arm, `${turn}.gate.json`), `${JSON.stringify(gate, null, 2)}\n`);

  // Sub-agent work is in its own rollout and not in the --json stream router.ts reads,
  // so it is counted here and printed, rather than missed.
  const subAgentCalls = items.filter(item => item.type === "collab_tool_call").length;

  // Earlier turns from their transcripts, this one from the items just read: its meta
  // file, which authoredBy keys on, is written last.
  const thisTurn = writesOf(items, dir).flatMap(write => (write.kind === "delete" ? [] : [write.path]));
  const lint = lintWithReferee(dir, new Set([...authoredBy(arm), ...thisTurn]));
  writeFileSync(runFile(arm, `${turn}.lint.json`), `${JSON.stringify(lint, null, 2)}\n`);

  writeFileSync(
    meta,
    `${JSON.stringify(
      {
        arm,
        turn,
        cli,
        model: BUILDER.model,
        effort: BUILDER.effort,
        modelsSeenInRollout: builder.models,
        effortsSeenInRollout: builder.efforts,
        sandbox: builder.sandbox,
        networkAccess: builder.network,
        threadId,
        prompt,
        workspace: dir,
        durationMs,
        exitCode: code,
        timedOut,
        timeoutMinutes: checks.validity.timeoutMinutes,
        usage: usageOf(events),
        items: items.length,
        subAgentCalls,
        stderr: stderr.slice(-2000),
      },
      null,
      2
    )}\n`
  );
  console.log(
    `${arm} ${turn} — exit ${code}${timedOut ? " TIMED OUT" : ""}, ${Math.round(durationMs / 1000)}s, ` +
      `${gate.cycles} gate cycles, ${gate.capHits} cap hits`
  );
  printLint(`${arm} ${turn} referee lint`, lint);
};

// Source only. node_modules, ios, android and .expo are build output, not evidence,
// and they are what makes a finished app 2 to 16 GB.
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
    const excludes = ["node_modules", "ios", "android", ".expo", ".git"].flatMap(name => ["--exclude", name]);
    const rsync = Bun.spawn(["rsync", "-a", ...excludes, `${from}/`, `${to}/`], { stdout: "ignore", stderr: "pipe" });
    if ((await rsync.exited) !== 0) throw new Error(await new Response(rsync.stderr).text());
    console.log(`${arm} — parked in ${fromRoot(to)}`);
  }
};

if (import.meta.main) {
  if (flag("park")) {
    await park();
  } else {
    const arm = arg("arm", "");
    if (!isArm(arm)) throw new Error(`--arm must be one of ${ARMS.join(", ")}`);
    const turn = flag("chores") ? "chores" : arg("turn", "one");
    if (!(TURNS as readonly string[]).includes(turn)) throw new Error(`--turn must be one of ${TURNS.join(", ")}`);
    await build(arm, turn as Turn);
  }
}
