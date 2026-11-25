// Acceptance: each feature's tests, and each change request's, driven on the running app
// and graded pass, fail or unreachable.
//
//   bun run eval/scripts/accept.ts --arm=full --bundle=<id>                  # after the latest step
//   bun run eval/scripts/accept.ts --arm=full --bundle=<id> --after=change-2 # after a given step
//   bun run eval/scripts/accept.ts --arm=full --bundle=<id> --rep=2 --feature=5
//
// The app must be installed on the booted iOS simulator and running the tree that step
// left, one arm at a time; a tree on disk that is not the one the step's meta recorded
// stops the run. Writes eval/runs/<arm>[-r<k>]/accept-<step>.json after each feature,
// and the evidence of every step under accept/<step>/<feature>/.
//
// The interfaces differ across arms, so the driver is a model, from the judge's family
// and never the builder's. claude.ts runs it from an empty directory holding one
// command, ./ad: an allow-list over agent-device, a step counter and the evidence log in
// one. The driver is told a feature's line and its tests, and nothing else: no source,
// no arm, no bundle id, no path outside its directory.
//
// What the driver answers is not taken on trust. A pass or a fail has to cite a step ./ad
// ran, and a pass one that succeeded; the step's command and output, recorded by ./ad
// rather than reported by the driver, are the evidence.

import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { driftFrom, exec } from "./app.ts";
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
  writeJson,
} from "./arms.ts";
import { claude, JUDGE } from "./claude.ts";

const ACCEPT = CHECKS.acceptance;

// ----- ./ad, the only command the driver can run
//
// ./ad is a client of a server this process runs on a Unix socket outside the driver's
// directory. The bundle id, the allow-list, the step counter and the log live in the
// server, so none of them is on disk or in an environment the driver can read, and the
// steps are numbered in one place, in the order they ran.

const AD_CLIENT = `#!/usr/bin/env bun
const body = JSON.stringify(process.argv.slice(2));
const response = await fetch("http://ad/", { unix: process.env.AD_SOCKET, method: "POST", body });
const { code, output } = await response.json();
console.log(output);
process.exit(code);
`;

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

// Flags that shape what a command reads or how long it waits. Every other flag is
// refused: --config reads any file, --session, --device and --platform pick another
// target, --debug prints the app's paths, and an output flag writes outside evidence/.
const FLAGS = new Set([
  "-i",
  "--diff",
  "-d",
  "--depth",
  "-s",
  "--scope",
  "--raw",
  "--actions",
  "--force-full",
  "--timeout",
  "--settle",
  "--first",
  "--last",
  "--include",
  "--pointer-count",
  "--json",
]);

const OFFLINE: Record<string, string | undefined> = {
  on: process.env.ACCEPT_OFFLINE_ON,
  off: process.env.ACCEPT_OFFLINE_OFF,
};

// What one ./ad call runs, or why it is refused.
const commandFor = (bundle: string, shot: string, [verb = "", ...rest]: string[]): string[] | string => {
  if (verb === "relaunch") return ["agent-device", "open", bundle, "--relaunch"];
  if (verb === "appearance" && (rest[0] === "light" || rest[0] === "dark"))
    return ["agent-device", "settings", "appearance", rest[0]];
  if (verb === "offline") {
    const command = OFFLINE[rest[0] ?? ""];
    if (command === undefined || command === "")
      return "offline on or off is not available on this machine: whatever needs it is unreachable";
    return ["sh", "-c", command];
  }
  if (verb === "screenshot") return ["agent-device", "screenshot", "--out", shot];
  if (!DRIVE.has(verb))
    return `./ad ${verb} is not available. Run ./ad help for agent-device's commands; relaunch, appearance and offline are the helpers.`;
  const flag = rest.find(arg => /^-[^\d]/.test(arg) && !FLAGS.has(arg.split("=")[0] ?? ""));
  return flag === undefined ? ["agent-device", verb, ...rest] : `./ad ${verb} does not take ${flag}.`;
};

type Step = { step: number; command: string; ran: boolean; code: number; output: string };

// Serves ./ad for one feature. Calls run one at a time, in the order they arrive, so two
// at once cannot share a step number.
const serveAd = (socket: string, bundle: string, budget: number, evidence: string) => {
  const steps: Step[] = [];
  const take = async (args: string[]) => {
    if (steps.length >= budget)
      return { code: 2, output: `The step budget is spent: ${budget} of ${budget}. Answer now.` };
    const step = steps.length + 1;
    const command = commandFor(bundle, join(evidence, `step-${step}.png`), args);
    const result =
      typeof command === "string" ? { code: 1, stdout: command, stderr: "" } : await exec(command, dirname(socket));
    // The bundle id can name the arm, so it never reaches the driver.
    const output = `${result.stdout}${result.stderr}`.replaceAll(bundle, "the-app").trim();
    steps.push({
      step,
      command: `./ad ${args.join(" ")}`,
      ran: typeof command !== "string",
      code: result.code,
      output,
    });
    return { code: result.code, output: `step ${step} of ${budget}\n${output.slice(0, 12_000)}` };
  };
  let queue: Promise<unknown> = Promise.resolve();
  const server = Bun.serve({
    unix: socket,
    fetch: async request => {
      const args = (await request.json()) as string[];
      const turn = queue.then(() => take(args));
      queue = turn;
      return Response.json(await turn);
    },
  });
  return { steps, stop: () => server.stop(true) };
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
  // The snapshot of the tree the step left, and the files in which the tree graded
  // differed from it.
  tree: string;
  drift: string[];
  // Every group the step should have, so a run stopped part way or limited to one
  // feature is never compared.
  complete: boolean;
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
- pass: you saw the app do it. Cite a step that succeeded and whose output shows it.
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
          note: { type: "string" },
        },
        required: ["check", "result", "step", "note"],
      },
    },
  },
  required: ["checks"],
};

type Answer = { checks?: { check?: number; result?: string; step?: number | null; note?: string }[] };

// The same starting point for every feature: no saved state, a fresh launch, light
// appearance and the network on. A step of it that fails means the feature would inherit
// another's state, or the app is not there to drive, so it ends the run.
const reset = async (bundle: string) => {
  const online = OFFLINE.off;
  for (const command of [
    ["agent-device", "settings", "clear-app-state", bundle],
    ["agent-device", "open", bundle, "--relaunch"],
    ["agent-device", "settings", "appearance", "light"],
    ...(online === undefined || online === "" ? [] : [["sh", "-c", online]]),
  ]) {
    const result = await exec(command);
    if (result.code !== 0) throw new Error(`the reset failed at ${command.join(" ")}: ${result.stderr.slice(0, 300)}`);
  }
};

const grade = async (group: Group, bundle: string, keep: string): Promise<Graded> => {
  await reset(bundle);
  const budget = ACCEPT.stepsPerTest * group.driven.length;
  const cwd = mkdtempSync(join(tmpdir(), "accept-"));
  const outside = mkdtempSync(join(tmpdir(), "ad-"));
  const evidence = join(cwd, "evidence");
  mkdirSync(evidence);
  writeFileSync(join(cwd, "ad"), AD_CLIENT, { mode: 0o755 });
  const socket = join(outside, "ad.sock");
  const ad = serveAd(socket, bundle, budget, evidence);

  let answer: Answer = {};
  let failure = "";
  try {
    answer = (await claude({
      prompt: promptFor(group, budget),
      cwd,
      tools: "Bash,Read",
      allowedTools: ["Bash(./ad:*)", "Read(./evidence/**)"],
      schema: SCHEMA,
      env: { AD_SOCKET: socket },
      timeoutMs: ACCEPT.minutesPerFeature * 60_000,
    })) as Answer;
  } catch (error) {
    failure = `the driver gave no answer: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`;
  } finally {
    ad.stop();
  }

  rmSync(keep, { recursive: true, force: true });
  mkdirSync(keep, { recursive: true });
  cpSync(evidence, keep, { recursive: true });
  writeJson(join(keep, "steps.json"), ad.steps);
  rmSync(cwd, { recursive: true, force: true });
  rmSync(outside, { recursive: true, force: true });

  const driven = group.driven.map((test, i): Result => {
    const said = (answer.checks ?? []).find(c => c.check === i + 1);
    const cited = ad.steps.find(s => s.ran && s.step === said?.step);
    const unreachable = (why: string): Result => ({ feature: group.id, test, pass: "unreachable", evidence: why });
    if (said === undefined) return unreachable(failure || "not answered");
    if (said.result === "unreachable") return unreachable(said.note ?? "");
    if (cited === undefined)
      return unreachable(`answered ${said.result} citing step ${said.step}, which ./ad did not run`);
    // A fail may rest on a command that failed, such as a wait that timed out; a pass may not.
    if (said.result === "pass" && cited.code !== 0)
      return unreachable(`answered pass citing step ${cited.step}, which exited ${cited.code}`);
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
  const after = option("after") ?? STEPS.findLast(step => existsSync(runFile(arm, `${step}.meta.json`, rep))) ?? "";
  const meta = STEPS.includes(after) ? readJson<{ tree: string }>(runFile(arm, `${after}.meta.json`, rep)) : null;
  if (meta === null) throw new Error(`${arm} r${rep} has not finished ${after || "any step"}`);
  // The grades belong to the tree the step left. Any file on disk that differs from it is
  // recorded with the grades, and compare.ts prints it beside them.
  const { tree } = meta;
  const drift = await driftFrom(arm, rep, tree);
  if (drift.length > 0) console.error(`the app on disk differs from the tree ${after} left in: ${drift.join(", ")}`);

  const only = option("feature");
  const order = groupsAfter(after).map(g => g.id);
  const groups = groupsAfter(after).filter(g => only === null || g.id === only || g.id === `feature-${only}`);
  const out = runFile(arm, `accept-${after}.json`, rep);
  const kept = readJson<Acceptance>(out);

  // Groups graded on another tree, from before the step was run again or on a tree that
  // differed from it otherwise, are not kept.
  let graded = kept?.tree === tree && Bun.deepEquals(kept.drift, drift) ? kept.groups : [];
  // One simulator, so the features run one after another. Written after each, so a run
  // that stops part way keeps what it graded.
  for (const group of groups) {
    console.log(`${arm} r${rep} after ${after}: ${group.id}, ${group.driven.length} driven tests`);
    const result = await grade(group, bundle, runFile(arm, join("accept", after, group.id), rep));
    for (const r of result.tests) console.log(`  ${String(r.pass).padEnd(18)} ${r.test}`);
    graded = [...graded.filter(g => g.id !== group.id), result].sort(
      (a, b) => order.indexOf(a.id) - order.indexOf(b.id)
    );
    const complete = order.every(id => graded.some(g => g.id === id));
    writeJson(out, { arm, rep, after, driver: JUDGE, tree, drift, complete, groups: graded } satisfies Acceptance);
  }
  const features = graded.filter(g => g.id.startsWith("feature-"));
  const tests = graded.flatMap(g => g.tests).filter(t => t.pass !== "measured elsewhere");
  console.log(
    `\n${arm} r${rep} after ${after}: features ${features.filter(g => g.passed).length} of ${features.length}, ` +
      `tests ${tests.filter(t => t.pass === true).length} of ${tests.length}, ` +
      `${tests.filter(t => t.pass === "unreachable").length} unreachable`
  );
};

await main();
