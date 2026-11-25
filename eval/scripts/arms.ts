// The arms, the pairs compared, the key and where everything lives.
//
//   bare   create-expo-app as it produces itself
//   stack  bare plus our libraries and their performance configuration
//   full   the scaffold as @ashstack/create-react-agent produces it

import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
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

export const TURNS = ["one", "two", "chores"] as const;
export type Turn = (typeof TURNS)[number];

export const EVAL = join(import.meta.dir, "..");
export const ROOT = join(EVAL, "..");
export const RUNS = join(EVAL, "runs");
export const APPS = join(EVAL, "apps");

// Outside this repository, which holds the answer key. Everything one arm owns sits
// under its own root, so the builder can be denied every other arm's in one entry.
// The app directory has the same name in every arm, so create-expo-app writes the
// same project name, slug and scheme into each.
export const WORK = join(homedir(), "ashstack-react-agent-eval");
export const armRoot = (arm: Arm) => join(WORK, arm);
export const appOf = (arm: Arm) => join(armRoot(arm), "app");
export const APP_NAME = "app";

export const runFile = (arm: Arm, name: string) => join(RUNS, arm, name);

export const fromRoot = (path: string) => relative(ROOT, path);

export type KeyItem = {
  id: number | string;
  request: "one" | "two";
  requiredDoc: string | null;
  namesItsOwnTopic: string | null;
};
export type RowSpec = { row: string; table: "headline" | "appendix" | "router"; mechanism: string; source?: string };

export const CHECKS = JSON.parse(readFileSync(join(EVAL, "checks.json"), "utf8")) as {
  model: { builder: string; builderEffort: string; builderCli: string; judge: string };
  requests: { one: string; two: string; suffix: string };
  chores: { requests: string[] };
  features: KeyItem[];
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
};

// Written beside the target and renamed over it, so a reader never sees half a file.
export const writeAtomic = (path: string, text: string) => {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.tmp`;
  writeFileSync(temporary, text);
  renameSync(temporary, path);
};

export const writeJson = (path: string, value: unknown) => writeAtomic(path, `${JSON.stringify(value, null, 2)}\n`);
