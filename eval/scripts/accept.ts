// Acceptance: each feature's tests, and each change request's, driven on the running app
// and graded pass, fail or unreachable.
//
//   bun run eval/scripts/accept.ts --arm=full --bundle=<id>                  # after the latest step
//   bun run eval/scripts/accept.ts --arm=full --bundle=<id> --after=change-2 # after a given step
//   bun run eval/scripts/accept.ts --arm=full --bundle=<id> --rep=2 --feature=5
//
// The app must be installed on the booted iOS simulator and running the tree that step
// left, one arm at a time. Writes eval/runs/<arm>[-r<k>]/accept-<step>.json after each
// feature, and the evidence of every step under accept/<step>/<feature>/.
//
// The interfaces differ across arms, so the driver is a model, from the judge's family
// and never the builder's. claude.ts runs it from an empty directory holding one
// command, ./ad, which is this file again in --device mode: an allow-list over
// agent-device, a step counter and the evidence log in one. The driver is told a
// feature's line and its tests, and nothing else: no source, no arm, no bundle id.
//
// What the driver answers is not taken on trust. A pass or a fail has to cite a step it
// actually took, and the step's command and output, recorded by ./ad rather than
// reported by the driver, are the evidence.

import { appendFileSync, chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { exec, snapshotState } from "./app.ts";
import {
  armOption,
  type Arm,
  changeStep,
  CHECKS,
  fromRoot,
  option,
  type Rep,
  repOption,
  readJson,
  runFile,
  STEPS,
  writeAtomic,
  writeJson,
} from "./arms.ts";
import { claude, JUDGE } from "./claude.ts";

const ACCEPT = CHECKS.acceptance;

// ----- ./ad, the only command the driver can run

// agent-device commands that drive or read the open app. Nothing that lists, installs,
// opens or closes apps, reads logs or changes the device: those would show the bundle
// id or reach past the app.
const DRIVE = new Set([
  "help",
  "snapshot",
  "press",
  "click",
  "fill",
  "type",
  "longpress",
  "scroll",
  "swipe",
  "back",
  "wait",
  "find",
  "get",
  "is",
  "keyboard",
  "gesture",
  "alert",
  "network",
]);

type DeviceConfig = { bundle: string; budget: number; log: string; evidence: string };

const commandsFor = (config: DeviceConfig, step: number, [verb = "", ...rest]: string[]): string[][] | string => {
  const offline = { on: process.env.ACCEPT_OFFLINE_ON, off: process.env.ACCEPT_OFFLINE_OFF }[rest[0] ?? ""];
  if (verb === "relaunch") return [["agent-device", "open", config.bundle, "--relaunch"]];
  if (verb === "appearance" && (rest[0] === "light" || rest[0] === "dark"))
    return [["agent-device", "settings", "appearance", rest[0]]];
  if (verb === "offline")
    return offline === undefined || offline === ""
      ? "offline is not available on this machine: whatever needs it is unreachable"
      : [["sh", "-c", offline]];
  if (verb === "screenshot") {
    const flags = rest.filter(arg => arg.startsWith("--") && arg !== "--out");
    return [["agent-device", "screenshot", "--out", join(config.evidence, `step-${step}.png`), ...flags]];
  }
  if (DRIVE.has(verb)) return [["agent-device", verb, ...rest]];
  return `./ad ${verb} is not available. Run ./ad help for agent-device's commands; relaunch, appearance and offline are the helpers.`;
};

const device = async (args: string[]) => {
  const config = JSON.parse(readFileSync(process.env.ACCEPT_CONFIG ?? "", "utf8")) as DeviceConfig;
  const step = (existsSync(config.log) ? readFileSync(config.log, "utf8").split("\n").filter(Boolean).length : 0) + 1;
  if (step > config.budget) {
    console.log(`The step budget is spent: ${config.budget} of ${config.budget}. Answer now.`);
    process.exit(2);
  }
  const commands = commandsFor(config, step, args);
  let code = 1;
  let output = typeof commands === "string" ? commands : "";
  for (const command of typeof commands === "string" ? [] : commands) {
    const result = await exec(command, config.evidence);
    code = result.code;
    output += `${result.stdout}${result.stderr}`;
  }
  // The bundle id can name the arm, so it never reaches the driver.
  output = output.replaceAll(config.bundle, "the-app").trim();
  appendFileSync(config.log, `${JSON.stringify({ step, command: `./ad ${args.join(" ")}`, code, output })}\n`);
  console.log(`step ${step} of ${config.budget}\n${output.slice(0, 12_000)}`);
  process.exit(code);
};

// ----- grading

type Group = { id: string; title: string; driven: string[]; measured: string[] };
type Result = { feature: string; test: string; pass: boolean | "unreachable" | "measured elsewhere"; evidence: string };
type Graded = { id: string; title: string; passed: boolean; tests: Result[] };
export type Acceptance = {
  arm: Arm;
  rep: Rep;
  after: string;
  driver: string;
  tree: { head: string | null; dirty: boolean | null; expected: string | null };
  groups: Graded[];
};

const isMeasured = (test: string) => Object.hasOwn(ACCEPT.measuredElsewhere, test);

// Everything the app should do once a step has run: the features of every request up to
// it, and every change request up to it.
const groupsAfter = (after: string): Group[] => {
  const reached = (step: string) => STEPS.indexOf(step) <= STEPS.indexOf(after);
  return [
    ...CHECKS.features
      .filter(f => reached(f.request))
      .map(f => ({
        id: `feature-${f.id}`,
        title: f.feature,
        driven: [...f.tests.filter(t => !isMeasured(t)), ...(ACCEPT.standIns[String(f.id)] ?? [])],
        measured: f.tests.filter(isMeasured),
      })),
    ...CHECKS.changes.requests
      .filter(c => reached(changeStep(c.id)))
      .map(c => ({ id: changeStep(c.id), title: c.request, driven: c.tests, measured: [] })),
  ];
};

const promptFor = (
  group: Group,
  budget: number
) => `You are checking whether a phone app does what its owner asked for. It is open on an iPhone simulator,
freshly started with nothing saved.

You act on it only through ./ad, which runs agent-device commands against the open app:

  ./ad snapshot -i                    what is on screen, with @refs to act on
  ./ad press @e3 --settle             also click, longpress, fill @e5 "text" --settle, type "text"
  ./ad scroll down --settle           also swipe, back --settle, keyboard dismiss
  ./ad wait text "Saved"              also find, get, is, alert
  ./ad screenshot                     saved under evidence/, which you may Read
  ./ad network dump                   the app's recent requests, where its build records them
  ./ad help <command>                 the exact shape of a command

and three helpers: ./ad relaunch force-quits the app and opens it again, keeping what it saved; ./ad appearance dark
or light; ./ad offline on or off cuts or restores the app's network, and says so when this machine cannot.

Every ./ad call is one step, numbered in its output. You have ${budget} steps for the ${group.driven.length} checks below,
about ${ACCEPT.stepsPerTest} each, and ./ad refuses once they are spent.

What the owner asked for: ${group.title}

The checks:
${group.driven.map((test, i) => `${i + 1}. ${test}`).join("\n")}

For each check decide one of:
- pass: you saw the app do it. Cite the step whose output shows it.
- fail: you saw the app not do it, or do something else. Cite the step whose output shows that.
- unreachable: you could not get the app into a state where the check can be made, or the steps ran out. Never guess.

Judge only what the app does, never how it might be built. In each note say in one sentence what you saw.`;

const SCHEMA = {
  type: "object",
  properties: {
    checks: {
      type: "array",
      items: {
        type: "object",
        properties: {
          check: { type: "integer" },
          result: { enum: ["pass", "fail", "unreachable"] },
          step: { type: ["integer", "null"] },
          screenshot: { type: ["string", "null"] },
          note: { type: "string" },
        },
        required: ["check", "result", "step", "note"],
      },
    },
  },
  required: ["checks"],
};

type Answer = { checks?: { check?: number; result?: string; step?: number | null; note?: string }[] };
type Logged = { step: number; command: string; code: number; output: string };

// The same starting point for every feature: no saved state, a fresh launch, light
// appearance and the network on.
const reset = async (bundle: string) => {
  await exec(["agent-device", "settings", "clear-app-state", bundle]);
  const open = await exec(["agent-device", "open", bundle, "--relaunch"]);
  if (open.code !== 0) throw new Error(`agent-device could not open the app: ${open.stderr.slice(0, 300)}`);
  await exec(["agent-device", "settings", "appearance", "light"]);
  const online = process.env.ACCEPT_OFFLINE_OFF;
  if (online !== undefined && online !== "") await exec(["sh", "-c", online]);
};

const grade = async (group: Group, bundle: string, keep: string): Promise<Graded> => {
  // A reset that fails means the app is not there to drive, which ends the run rather
  // than grading every test unreachable.
  await reset(bundle);
  const budget = ACCEPT.stepsPerTest * group.driven.length;
  const cwd = mkdtempSync(join(tmpdir(), "accept-"));
  const outside = mkdtempSync(join(tmpdir(), "ad-"));
  const evidence = join(cwd, "evidence");
  const log = join(outside, "steps.jsonl");
  mkdirSync(evidence);
  const config = join(outside, "config.json");
  writeJson(config, { bundle, budget, log, evidence } satisfies DeviceConfig);
  writeAtomic(join(cwd, "ad"), '#!/bin/sh\nexec bun "$ACCEPT_SELF" --device "$@"\n');
  chmodSync(join(cwd, "ad"), 0o755);

  let answer: Answer = {};
  let failure = "";
  try {
    answer = (await claude({
      prompt: promptFor(group, budget),
      cwd,
      tools: "Bash,Read",
      allowedTools: ["Bash(./ad:*)", "Read(./evidence/**)"],
      schema: SCHEMA,
      env: { ACCEPT_SELF: import.meta.path, ACCEPT_CONFIG: config },
      timeoutMs: ACCEPT.minutesPerFeature * 60_000,
    })) as Answer;
  } catch (error) {
    failure = `the driver gave no answer: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`;
  }

  const steps = existsSync(log)
    ? readFileSync(log, "utf8")
        .split("\n")
        .filter(Boolean)
        .map(line => JSON.parse(line) as Logged)
    : [];
  rmSync(keep, { recursive: true, force: true });
  mkdirSync(keep, { recursive: true });
  cpSync(evidence, keep, { recursive: true });
  if (existsSync(log)) cpSync(log, join(keep, "steps.jsonl"));
  rmSync(cwd, { recursive: true, force: true });
  rmSync(outside, { recursive: true, force: true });

  const driven = group.driven.map((test, i): Result => {
    const said = (answer.checks ?? []).find(c => c.check === i + 1);
    const cited = steps.find(s => s.step === said?.step);
    const unreachable = (why: string) => ({ feature: group.id, test, pass: "unreachable" as const, evidence: why });
    if (said === undefined) return unreachable(failure || "not answered");
    if (said.result === "unreachable") return unreachable(said.note ?? "");
    if (cited === undefined)
      return unreachable(`answered ${said.result} citing step ${said.step}, which it never took`);
    const shot = join(keep, `step-${cited.step}.png`);
    return {
      feature: group.id,
      test,
      pass: said.result === "pass",
      evidence:
        `step ${cited.step}: ${cited.command} -> ${cited.output.slice(0, 400)}` +
        (existsSync(shot) ? ` [${fromRoot(shot)}]` : "") +
        ` — ${said.note ?? ""}`,
    };
  });
  const measured = group.measured.map((test): Result => ({
    feature: group.id,
    test,
    pass: "measured elsewhere",
    evidence: ACCEPT.measuredElsewhere[test] ?? "",
  }));
  return {
    id: group.id,
    title: group.title,
    passed: driven.length > 0 && driven.every(r => r.pass === true),
    tests: [...driven, ...measured],
  };
};

const main = async () => {
  const arm = armOption();
  const rep = repOption();
  const bundle = option("bundle");
  if (bundle === null) throw new Error("--bundle=<the app's bundle id on the simulator> is required");
  const finished = STEPS.filter(step => existsSync(runFile(arm, `${step}.meta.json`, rep)));
  const after = option("after") ?? finished.at(-1) ?? "";
  if (!finished.includes(after)) throw new Error(`${arm} r${rep} has not finished ${after || "any step"}`);

  const only = option("feature");
  const groups = groupsAfter(after).filter(g => only === null || g.id === only || g.id === `feature-${only}`);
  const out = runFile(arm, `accept-${after}.json`, rep);
  const order = groupsAfter(after).map(g => g.id);
  const expected =
    readJson<{ snapshots: { after: string } }>(runFile(arm, `${after}.change.json`, rep))?.snapshots.after ?? null;
  const tree = { ...(await snapshotState(arm, rep)), expected };
  if (expected !== null && (tree.head !== expected || tree.dirty === true))
    console.error(`the app on disk is not the tree ${after} left; reload it before trusting this run`);

  let graded = readJson<Acceptance>(out)?.groups ?? [];
  // One simulator, so the features run one after another. Written after each, so a run
  // that stops part way keeps what it graded.
  for (const group of groups) {
    console.log(`${arm} r${rep} after ${after}: ${group.id}, ${group.driven.length} driven tests`);
    const result = await grade(group, bundle, runFile(arm, join("accept", after, group.id), rep));
    for (const r of result.tests) console.log(`  ${String(r.pass).padEnd(18)} ${r.test}`);
    graded = [...graded.filter(g => g.id !== group.id), result].sort(
      (a, b) => order.indexOf(a.id) - order.indexOf(b.id)
    );
    writeJson(out, { arm, rep, after, driver: JUDGE, tree, groups: graded } satisfies Acceptance);
  }
  const features = graded.filter(g => g.id.startsWith("feature-"));
  const tests = graded.flatMap(g => g.tests).filter(t => t.pass !== "measured elsewhere");
  console.log(
    `\n${arm} r${rep} after ${after}: features ${features.filter(g => g.passed).length} of ${features.length}, ` +
      `tests ${tests.filter(t => t.pass === true).length} of ${tests.length}, ` +
      `${tests.filter(t => t.pass === "unreachable").length} unreachable`
  );
};

if (process.argv[2] === "--device") await device(process.argv.slice(3));
else await main();
