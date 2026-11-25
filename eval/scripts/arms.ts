// The three arms, the pairs the judge compares, and where everything lives. One copy,
// so no script can disagree with another about which arms exist.
//
// Named, not lettered. "arm A beat arm B" is a sentence the reader has to decode.
//
//   bare   create-expo-app as it produces itself
//   stack  bare plus our libraries and their performance configuration
//   full   the scaffold as @ashstack/create-react-agent produces it
//
// bare to stack measures the libraries. stack to full measures the opinions: the docs,
// the rules, the gate and the examples.

import { join, relative } from "node:path";

export const ARMS = ["bare", "stack", "full"] as const;
export type Arm = (typeof ARMS)[number];

export const isArm = (value: string): value is Arm => (ARMS as readonly string[]).includes(value);

// Each adjacent pair isolates one layer, and the outer pair is the whole difference.
export const PAIRS = [
  ["bare", "stack"],
  ["stack", "full"],
  ["bare", "full"],
] as const satisfies readonly (readonly [Arm, Arm])[];

export const TURNS = ["one", "two", "chores"] as const;
export type Turn = (typeof TURNS)[number];

// Builds happen outside this repository. checks.json is the answer key: the required
// doc per feature, the load level and the mutant targets. A build placed under eval/
// has that key one directory above it.
export const WORK = join(process.env.HOME ?? "", "ashstack-react-agent-eval");

export const EVAL = join(import.meta.dir, "..");
export const RUNS = join(EVAL, "runs");
export const APPS = join(EVAL, "apps");

export const runFile = (arm: Arm, name: string) => join(RUNS, arm, name);

// For printing a path inside this repository without the machine it is on.
export const fromRoot = (path: string) => relative(join(EVAL, ".."), path);
