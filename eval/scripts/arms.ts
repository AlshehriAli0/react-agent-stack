// The arms, the pairs compared, the key and where everything lives.
//
//   bare   create-expo-app as it produces itself
//   stack  bare plus our libraries and their performance configuration
//   full   the scaffold as @ashstack/create-react-agent produces it
//
// Each arm is built up to three times. Rep 1 keeps the paths it always had; rep k
// lives at <arm>-r<k> everywhere a path names an arm.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative } from "node:path";

export const ARMS = ["bare", "stack", "full"] as const;
export type Arm = (typeof ARMS)[number];

export const isArm = (value: string): value is Arm => (ARMS as readonly string[]).includes(value);

// Each layer is the difference between two adjacent arms.
export const LAYERS = {
  libraries: ["bare", "stack"],
  opinions: ["stack", "full"],
} as const satisfies Record<string, readonly [Arm, Arm]>;

// Two pairwise preferences do not add, so the judge also asks the outer pair directly.
export const PAIRS = [LAYERS.libraries, LAYERS.opinions, ["bare", "full"]] as const;

// The one arm difference the harness acts on: each arm's own type checker, run from
// its own node_modules, as its tooling ships it.
export const TYPECHECKER: Record<Arm, string> = { bare: "tsc", stack: "tsc", full: "tsrs" };

export const TURNS = ["one", "two", "chores"] as const;

export const EVAL = join(import.meta.dir, "..");
export const ROOT = join(EVAL, "..");
export const RUNS = join(EVAL, "runs");
export const APPS = join(EVAL, "apps");

export const option = (name: string) =>
  process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? null;

export const armOption = () => {
  const arm = option("arm") ?? "";
  if (!isArm(arm)) throw new Error(`--arm must be one of ${ARMS.join(", ")}`);
  return arm;
};

// --arm=<a> for one arm, or every arm when it is left out.
export const armsOption = (): readonly Arm[] => (option("arm") === null ? ARMS : [armOption()]);

export const REPS = [1, 2, 3] as const;
export type Rep = (typeof REPS)[number];

export const repOption = (): Rep => {
  const rep = REPS.find(r => String(r) === (option("rep") ?? "1"));
  if (rep === undefined) throw new Error(`--rep must be one of ${REPS.join(", ")}`);
  return rep;
};

export const repSuffix = (rep: Rep) => (rep === 1 ? "" : `-r${rep}`);
export const slotOf = (arm: Arm, rep: Rep = 1) => `${arm}${repSuffix(rep)}`;

// Outside this repository, which holds the answer key. Everything one arm owns sits
// under its own root, so the builder can be denied every other arm's in one entry.
// The app directory has the same name in every arm, so create-expo-app writes the
// same project name, slug and scheme into each.
export const WORK = join(homedir(), "ashstack-react-agent-eval");
export const armRoot = (arm: Arm, rep: Rep = 1) => join(WORK, slotOf(arm, rep));
export const appOf = (arm: Arm, rep: Rep = 1) => join(armRoot(arm, rep), "app");
export const APP_NAME = "app";

export const runFile = (arm: Arm, name: string, rep: Rep = 1) => join(RUNS, slotOf(arm, rep), name);
export const parkedOf = (arm: Arm, rep: Rep = 1) => join(APPS, slotOf(arm, rep));

export const fromRoot = (path: string) => relative(ROOT, path);

export type KeyItem = {
  id: number | string;
  request: "one" | "two";
  requiredDoc: string | null;
  namesItsOwnTopic: string | null;
};
type Feature = KeyItem & { id: number; feature: string; tests: string[] };
type ChangeRequest = { id: number; kind: string; request: string; tests: string[] };
export type MutantTarget = { id: string; feature: number; bug: string };
export type RowSpec = { row: string; table: "headline" | "appendix" | "router"; mechanism: string; source?: string };

export const CHECKS = JSON.parse(readFileSync(join(EVAL, "checks.json"), "utf8")) as {
  model: { builder: string; builderEffort: string; builderCli: string; judge: string };
  requests: { one: string; two: string; suffix: string };
  chores: { requests: string[] };
  features: Feature[];
  constraints: KeyItem[];
  validity: { timeoutMinutes: number };
  judge: { pairings: string[][]; markers: string[]; framing: string };
  rows: { counted: RowSpec[] };
  referee: {
    oxlint: string;
    "@ashstack/lint": string;
    preset: string;
    options: Record<string, boolean>;
    modules: { scored: string[]; described: string[]; describedRules: string[] };
  };
  changes: { requests: ChangeRequest[]; diffExcludes: string[] };
  acceptance: {
    stepsPerTest: number;
    minutesPerFeature: number;
    measuredElsewhere: Record<string, string>;
    standIns: Record<string, string[]>;
  };
  mutants: { targets: MutantTarget[] };
};

// Every step an arm's app goes through, in the order they run, each on what the one
// before it left: the two requests, the chores, then the change requests in order.
export const changeStep = (id: number) => `change-${id}`;
export const STEPS: readonly string[] = [...TURNS, ...CHECKS.changes.requests.map(c => changeStep(c.id))];
export const previousStep = (step: string) => STEPS[STEPS.indexOf(step) - 1];

// Written beside the target and renamed over it, so a reader never sees half a file.
export const writeAtomic = (path: string, text: string) => {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.tmp`;
  writeFileSync(temporary, text);
  renameSync(temporary, path);
};

export const writeJson = (path: string, value: unknown) => writeAtomic(path, `${JSON.stringify(value, null, 2)}\n`);

export const readJson = <T>(path: string) => (existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as T) : null);

// Median rather than mean: one outlying build, or one judge order that disagrees, cannot
// move a median past the others.
export const median = (values: number[]) => {
  const sorted = [...values].sort((x, y) => x - y);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length === 0) return 0;
  return sorted.length % 2 === 1 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
};
