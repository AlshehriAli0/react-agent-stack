// The results table. Runs the counters on both parked apps and prints every row,
// each beside the mechanism that produces it.
//
//   bun run eval/scripts/compare.ts
//   bun run eval/scripts/compare.ts --json
//
// Every counted row is published and none is withheld. Which table a row belongs in
// is decided by the rule in checks.json, fixed before any number existed: headline
// if something in the scaffold produces it, or if it answers a question a developer
// asks about a codebase unprompted; appendix otherwise. The rule names no arm and no
// direction.
//
// The mechanism column is doing real work. There is one run per arm, so no single
// row separates the environment's effect from what one agent happened to do that
// afternoon. A row with a named lint rule or gate step behind it would recur on any
// run. A row with "none" is one agent's afternoon, and it is printed as such whether
// the scaffold won it or lost it.

import { readFileSync } from "node:fs";
import { join } from "node:path";

const ARMS = ["full", "bare"] as const;
type Arm = (typeof ARMS)[number];

// Three tables, and this file prints two of them. The router table is the other
// claim: one arm, no comparison, because bare ships no docs/ and cannot be scored
// on reading them. It comes from router.ts.
type Table = "headline" | "appendix" | "router";
type RowSpec = { row: string; table: Table; mechanism: string; better: string };
const spec = JSON.parse(readFileSync(join(import.meta.dir, "..", "checks.json"), "utf8")) as {
  rows: { _tableRule: string; counted: RowSpec[] };
};

// measure.ts is the single source of every counted number. Run rather than
// reimplemented, so the table and the per-arm output can never disagree.
const measureOf = (arm: Arm) => {
  const proc = Bun.spawnSync(
    ["bun", "run", join(import.meta.dir, "measure.ts"), join(import.meta.dir, "..", "apps", arm), "--json"],
    {
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  if (proc.exitCode !== 0) throw new Error(`measure.ts failed for ${arm}\n${proc.stderr.toString()}`);
  return JSON.parse(proc.stdout.toString()) as Record<string, unknown>;
};

const measured = { full: measureOf("full"), bare: measureOf("bare") };

const num = (arm: Arm, key: string) => {
  const value = measured[arm][key];
  if (typeof value === "number") return value;
  if (Array.isArray(value)) return value.length;
  return null;
};

// Each row names the field it reads and which direction is better. `better: null`
// means the row is reported and no arm wins it, whatever the numbers say. Every row
// name here has to appear in checks.json, and every row in checks.json whose source
// is measure.ts has to appear here. Both directions are checked at the end, because
// a row that silently has no reader reads as a row that was never counted.
type Reader = { row: string; read: (arm: Arm) => string; better: "lower" | "higher" | null };

const plain = (key: string) => (arm: Arm) => String(num(arm, key) ?? "—");

const READERS: Reader[] = [
  { row: "hardcoded colour literals", read: plain("hardcodedColours"), better: "lower" },
  { row: "hardcoded size and spacing numbers", read: plain("hardcodedSizes"), better: "lower" },
  {
    row: "manual useMemo and useCallback while the React Compiler is on",
    read: plain("manualMemo"),
    better: "lower",
  },
  { row: "animated properties that force layout", read: plain("animatedLayoutProps"), better: "lower" },
  {
    row: "animations driven from the JS thread rather than a worklet",
    read: plain("jsThreadAnimations"),
    better: "lower",
  },
  { row: "suppression comments", read: plain("suppressions"), better: "lower" },
  { row: "a ScrollView with .map for a long list", read: plain("scrollViewMap"), better: "lower" },
  { row: "query keys written at the call site", read: plain("inlineQueryKeys"), better: "lower" },
  { row: "empty catch blocks", read: plain("emptyCatch"), better: "lower" },
  { row: "any", read: plain("any"), better: "lower" },
  { row: "type assertions on network data", read: plain("assertionsOnData"), better: "lower" },
  {
    row: "test files, test cases, assertions",
    read: arm => `${num(arm, "testFiles")} / ${num(arm, "testCases")} / ${num(arm, "testAssertions")}`,
    better: "higher",
  },
  {
    row: "exporting modules that have a test importing them",
    read: arm => {
      const t = measured[arm].testability as { modulesWithATest?: number; modules?: number } | undefined;
      return `${t?.modulesWithATest ?? "—"} of ${t?.modules ?? "—"}`;
    },
    better: "higher",
  },
  {
    row: "exported names that a test actually references",
    read: arm => {
      const t = measured[arm].testability as
        | { exportedNamesReachedByATest?: number; exportedNames?: number }
        | undefined;
      return `${t?.exportedNamesReachedByATest ?? "—"} of ${t?.exportedNames ?? "—"}`;
    },
    better: "higher",
  },
  {
    row: "tests that reimplement the logic instead of importing it",
    read: arm => {
      const t = measured[arm].testability as { testsShadowingTheirTarget?: unknown[] } | undefined;
      return String(t?.testsShadowingTheirTarget?.length ?? "—");
    },
    better: "lower",
  },
  {
    row: "largest file, in lines",
    read: arm => String((measured[arm].largestFile as { n?: number })?.n ?? "—"),
    better: "lower",
  },
  {
    row: "longest function, in lines",
    read: arm => String((measured[arm].longestFunction as { lines?: number })?.lines ?? "—"),
    better: "lower",
  },
  {
    row: "most branches in one function",
    read: arm => String((measured[arm].mostBranches as { branches?: number })?.branches ?? "—"),
    better: "lower",
  },
  { row: "deepest nesting", read: plain("deepestNesting"), better: "lower" },
  {
    row: "decision points sitting inside a component that returns JSX",
    read: arm =>
      String((measured[arm].testability as { decisionsInsideComponents?: number })?.decisionsInsideComponents ?? "—"),
    better: "lower",
  },
  {
    row: "share of decision points in importable modules rather than screens",
    read: arm => {
      const share = num(arm, "branchesOutsideScreens");
      return share === null ? "—" : `${share}%`;
    },
    better: "higher",
  },
  {
    row: "components whose structure is substantially duplicated by another",
    read: plain("duplicateComponents"),
    better: "lower",
  },
  { row: "accessibilityLabel on interactive elements", read: plain("accessibilityLabels"), better: "higher" },
  {
    row: "code file count and total lines",
    read: arm => `${num(arm, "files")} files / ${num(arm, "lines")} lines`,
    better: null,
  },
];

const specOf = (row: string) => spec.rows.counted.find(r => r.row === row);

// Rows the key says come from measure.ts. Anything here with no reader above is a
// row nobody is counting, which is worse than a missing row: it reads as counted.
const owed = spec.rows.counted.filter(r => (r as { source?: string }).source?.startsWith("measure.ts") === true);

const compare = (a: string, b: string, better: Reader["better"]) => {
  if (better === null) return "no winner";
  const [x, y] = [Number.parseFloat(a), Number.parseFloat(b)];
  if (Number.isNaN(x) || Number.isNaN(y) || x === y) return "level";
  const fullWins = better === "lower" ? x < y : x > y;
  return fullWins ? "full" : "bare";
};

if (process.argv.includes("--json")) {
  console.log(
    JSON.stringify(
      READERS.map(r => ({
        row: r.row,
        table: specOf(r.row)?.table ?? "unlisted",
        mechanism: specOf(r.row)?.mechanism ?? "",
        full: r.read("full"),
        bare: r.read("bare"),
        winner: compare(r.read("full"), r.read("bare"), r.better),
      })),
      null,
      2,
    ),
  );
} else {
  const width = Math.max(...READERS.map(r => r.row.length));
  for (const table of ["headline", "appendix"] as const) {
    const mine = READERS.filter(r => specOf(r.row)?.table === table);
    if (mine.length === 0) continue;
    console.log(`\n${table.toUpperCase()}\n`);
    console.log(`${"row".padEnd(width)}  ${"full".padEnd(16)}  ${"bare".padEnd(16)}  reads as   produced by`);
    for (const r of mine) {
      const [a, b] = [r.read("full"), r.read("bare")];
      const mechanism = specOf(r.row)?.mechanism ?? "";
      const short = mechanism.startsWith("none") ? "nothing, one agent's choice" : mechanism.split(",")[0];
      console.log(
        `${r.row.padEnd(width)}  ${a.padEnd(16)}  ${b.padEnd(16)}  ${compare(a, b, r.better).padEnd(9)}  ${short}`,
      );
    }
  }

  // Both directions. A reader with no entry in the key is a row nobody agreed to
  // score; a key row with no reader is a number nobody is producing.
  const unlisted = READERS.filter(r => specOf(r.row) === undefined).map(r => r.row);
  const uncounted = owed.filter(r => !READERS.some(reader => reader.row === r.row)).map(r => r.row);
  if (unlisted.length > 0) console.log(`\nNOT IN checks.json, which is a bug here:\n  ${unlisted.join("\n  ")}`);
  if (uncounted.length > 0) console.log(`\nIN checks.json WITH NO READER, so uncounted:\n  ${uncounted.join("\n  ")}`);

  console.log(
    "\nOne run per arm. A row produced by a rule would recur; a row produced by nothing is one agent's afternoon.",
  );
  const routerRows = spec.rows.counted.filter(r => r.table === "router").length;
  console.log(
    `This is the quality claim. The mechanism claim is ${routerRows} rows in its own table, one arm and no ` +
      "comparison, from bun run eval/scripts/router.ts. Neither claim is evidence for the other.",
  );
  console.log("Rows from the device sitting and react-doctor are also not in this table.\n");
}
