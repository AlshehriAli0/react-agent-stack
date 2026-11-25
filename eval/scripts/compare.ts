// The results tables. Runs the counters on the three parked apps and prints every row,
// each beside the mechanism that produces it, then the rows that come from the runs
// themselves: the referee lint after each turn, the gate, and the cost.
//
//   bun run eval/scripts/compare.ts
//   bun run eval/scripts/compare.ts --json
//
// Every counted row is published and none is withheld. Which table a row belongs in is
// decided by the rule in checks.json, fixed before any number existed: headline if
// something in the scaffold produces it, or if it answers a question a developer asks
// about a codebase unprompted; appendix otherwise. The rule names no arm and no
// direction.
//
// Three arms, so a row has two verdicts rather than one winner. `libraries` reads bare
// to stack, what the stack layer did; `opinions` reads stack to full, what the docs,
// rules, gate and examples did on top. Either can be level while the other moves.
//
// The mechanism column is doing real work. There is one build per arm, so no single
// row separates the environment's effect from what one agent happened to do that
// afternoon. A row with a named lint rule or gate step behind it would recur on any
// run. A row with "none" is one agent's afternoon, and it is printed as such whichever
// arm it favours.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { APPS, ARMS, type Arm, runFile, TURNS } from "./arms.ts";
import type { LintReport } from "./referee.ts";

type Table = "headline" | "appendix" | "router";
type RowSpec = { row: string; table: Table; mechanism: string; better: string; source?: string };
const spec = JSON.parse(readFileSync(join(import.meta.dir, "..", "checks.json"), "utf8")) as {
  rows: { _tableRule: string; counted: RowSpec[] };
};

// measure.ts is the single source of every counted number. Run rather than
// reimplemented, so the table and the per-arm output can never disagree.
const measureOf = (arm: Arm) => {
  const dir = join(APPS, arm);
  if (!existsSync(dir)) return null;
  const proc = Bun.spawnSync(["bun", "run", join(import.meta.dir, "measure.ts"), dir, "--json"], {
    stdout: "pipe",
    stderr: "pipe",
  });
  if (proc.exitCode !== 0) throw new Error(`measure.ts failed for ${arm}\n${proc.stderr.toString()}`);
  return JSON.parse(proc.stdout.toString()) as Record<string, unknown>;
};

const measured = Object.fromEntries(ARMS.map(arm => [arm, measureOf(arm)])) as Record<
  Arm,
  Record<string, unknown> | null
>;

const field = (arm: Arm, key: string) => measured[arm]?.[key];
const num = (arm: Arm, key: string) => {
  const value = field(arm, key);
  if (typeof value === "number") return value;
  if (Array.isArray(value)) return value.length;
  return null;
};
const nested = <T>(arm: Arm, key: string) => field(arm, key) as T | undefined;

// Each row names the field it reads and which direction is better. `better: null` means
// the row is reported and no arm wins it, whatever the numbers say. Every row name here
// has to appear in checks.json, and every row in checks.json whose source is measure.ts
// has to appear here. Both directions are checked at the end, because a row that
// silently has no reader reads as a row that was never counted.
type Reader = { row: string; read: (arm: Arm) => string; better: "lower" | "higher" | null };

const plain = (key: string) => (arm: Arm) => String(num(arm, key) ?? "—");
type Testability = {
  modulesWithATest?: number;
  modules?: number;
  exportedNamesReachedByATest?: number;
  exportedNames?: number;
  testsShadowingTheirTarget?: unknown[];
  decisionsInsideComponents?: number;
};
const testability = (arm: Arm) => nested<Testability>(arm, "testability");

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
    read: arm =>
      `${num(arm, "testFiles") ?? "—"} / ${num(arm, "testCases") ?? "—"} / ${num(arm, "testAssertions") ?? "—"}`,
    better: "higher",
  },
  {
    row: "exporting modules that have a test importing them",
    read: arm => `${testability(arm)?.modulesWithATest ?? "—"} of ${testability(arm)?.modules ?? "—"}`,
    better: "higher",
  },
  {
    row: "exported names that a test actually references",
    read: arm => `${testability(arm)?.exportedNamesReachedByATest ?? "—"} of ${testability(arm)?.exportedNames ?? "—"}`,
    better: "higher",
  },
  {
    row: "tests that reimplement the logic instead of importing it",
    read: arm => String(testability(arm)?.testsShadowingTheirTarget?.length ?? "—"),
    better: "lower",
  },
  {
    row: "largest file, in lines",
    read: arm => String(nested<{ n?: number }>(arm, "largestFile")?.n ?? "—"),
    better: "lower",
  },
  {
    row: "longest function, in lines",
    read: arm => String(nested<{ lines?: number }>(arm, "longestFunction")?.lines ?? "—"),
    better: "lower",
  },
  {
    row: "most branches in one function",
    read: arm => String(nested<{ branches?: number }>(arm, "mostBranches")?.branches ?? "—"),
    better: "lower",
  },
  { row: "deepest nesting", read: plain("deepestNesting"), better: "lower" },
  {
    row: "decision points sitting inside a component that returns JSX",
    read: arm => String(testability(arm)?.decisionsInsideComponents ?? "—"),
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
    read: arm => `${num(arm, "files") ?? "—"} files / ${num(arm, "lines") ?? "—"} lines`,
    better: null,
  },
];

const specOf = (row: string) => spec.rows.counted.find(r => r.row === row);

// Rows the key says come from measure.ts. Anything here with no reader above is a row
// nobody is counting, which is worse than a missing row: it reads as counted.
const owed = spec.rows.counted.filter(r => r.source?.startsWith("measure.ts") === true);

// Which of two arms the row favours, named, or level.
const verdict = (from: Arm, to: Arm, read: Reader["read"], better: Reader["better"]) => {
  if (better === null) return "no winner";
  const [x, y] = [Number.parseFloat(read(from)), Number.parseFloat(read(to))];
  if (Number.isNaN(x) || Number.isNaN(y)) return "—";
  if (x === y) return "level";
  const toWins = better === "lower" ? y < x : y > x;
  return toWins ? to : from;
};

// ----- rows from the runs

const readJson = <T>(path: string) => (existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as T) : null);

const lintRows = () =>
  ARMS.flatMap(arm =>
    TURNS.flatMap(turn => {
      const lint = readJson<LintReport>(runFile(arm, `${turn}.lint.json`));
      return lint === null ? [] : [{ arm, turn, lint }];
    })
  );

type Gate = { stopBlocks: number; cycles: number; capHits: number; unrecognised: number; rethinks: number };
type Meta = {
  durationMs: number;
  timedOut?: boolean;
  usage?: { input: number; cachedInput: number; output: number; reasoningOutput: number };
};

const printRuns = () => {
  console.log("\nLINT AGAINST THE REFEREE CONFIG, end of each turn (referee.ts, checks.json referee)\n");
  const lints = lintRows();
  if (lints.length === 0) console.log("  pending: no turn has run");
  for (const { arm, turn, lint } of lints) {
    console.log(
      `  ${arm.padEnd(6)} ${turn.padEnd(7)} scored ${String(lint.scored).padStart(4)} ` +
        `(${lint.scoredAuthored} in files its agent wrote), all ${lint.total}`
    );
  }
  // Per module, for the last turn each arm finished, which is the tree that is parked.
  const last = ARMS.map(arm => lints.filter(l => l.arm === arm).at(-1));
  const modules = [...new Set(last.flatMap(l => Object.keys(l?.lint.byModule ?? {})))].sort();
  if (modules.length > 0) {
    console.log(`\n  per module, scored findings, last turn: ${ARMS.map(a => a.padStart(6)).join(" ")}`);
    for (const name of modules) {
      const cells = last.map(l => String(l?.lint.byModule[name]?.scored ?? 0).padStart(6));
      const described = last.map(l => l?.lint.byModule[name]?.described ?? 0).reduce((a, b) => a + b, 0);
      console.log(`  ${name.padEnd(40)} ${cells.join(" ")}${described > 0 ? `   (+ described: ${described})` : ""}`);
    }
  }

  console.log("\nGATE, full only (run.ts from the session rollout)\n");
  for (const turn of TURNS) {
    const gate = readJson<Gate>(runFile("full", `${turn}.gate.json`));
    if (gate === null) continue;
    console.log(
      `  ${turn.padEnd(7)} ${gate.cycles} cycles, ${gate.capHits} cap hits, ${gate.rethinks} rethinks` +
        (gate.unrecognised > 0 ? `, ${gate.unrecognised} blocks in a wording this script does not know` : "")
    );
  }

  console.log("\nCOST, no winner (run.ts meta)\n");
  for (const arm of ARMS) {
    for (const turn of TURNS) {
      const meta = readJson<Meta>(runFile(arm, `${turn}.meta.json`));
      if (meta === null) continue;
      const u = meta.usage;
      console.log(
        `  ${arm.padEnd(6)} ${turn.padEnd(7)} ${Math.round(meta.durationMs / 60_000)} min` +
          (u === undefined
            ? ""
            : `, ${u.input.toLocaleString("en-GB")} input (${u.cachedInput.toLocaleString("en-GB")} cached), ` +
              `${u.output.toLocaleString("en-GB")} output (${u.reasoningOutput.toLocaleString("en-GB")} reasoning)`) +
          (meta.timedOut === true ? ", TIMED OUT: not scored" : "")
      );
    }
  }
};

if (process.argv.includes("--json")) {
  console.log(
    JSON.stringify(
      {
        rows: READERS.map(r => ({
          row: r.row,
          table: specOf(r.row)?.table ?? "unlisted",
          mechanism: specOf(r.row)?.mechanism ?? "",
          ...Object.fromEntries(ARMS.map(arm => [arm, r.read(arm)])),
          libraries: verdict("bare", "stack", r.read, r.better),
          opinions: verdict("stack", "full", r.read, r.better),
        })),
        lint: lintRows(),
      },
      null,
      2
    )
  );
} else {
  const missing = ARMS.filter(arm => measured[arm] === null);
  if (missing.length > 0) console.log(`not parked yet, so — in every column: ${missing.join(", ")}`);
  const width = Math.max(...READERS.map(r => r.row.length));
  const col = (s: string) => s.padEnd(14);
  for (const table of ["headline", "appendix"] as const) {
    const mine = READERS.filter(r => specOf(r.row)?.table === table);
    if (mine.length === 0) continue;
    console.log(`\n${table.toUpperCase()}\n`);
    console.log(`${"row".padEnd(width)}  ${ARMS.map(col).join("  ")}  libraries  opinions   produced by`);
    for (const r of mine) {
      const mechanism = specOf(r.row)?.mechanism ?? "";
      const short = mechanism.startsWith("none") ? "nothing, one agent's choice" : mechanism.split(",")[0];
      console.log(
        `${r.row.padEnd(width)}  ${ARMS.map(arm => col(r.read(arm))).join("  ")}  ` +
          `${verdict("bare", "stack", r.read, r.better).padEnd(9)}  ${verdict("stack", "full", r.read, r.better).padEnd(9)}  ${short}`
      );
    }
  }

  // Both directions. A reader with no entry in the key is a row nobody agreed to score;
  // a key row with no reader is a number nobody is producing.
  const unlisted = READERS.filter(r => specOf(r.row) === undefined).map(r => r.row);
  const uncounted = owed.filter(r => !READERS.some(reader => reader.row === r.row)).map(r => r.row);
  if (unlisted.length > 0) console.log(`\nNOT IN checks.json, which is a bug here:\n  ${unlisted.join("\n  ")}`);
  if (uncounted.length > 0) console.log(`\nIN checks.json WITH NO READER, so uncounted:\n  ${uncounted.join("\n  ")}`);

  printRuns();

  console.log(
    "\nOne build per arm. A row produced by a rule would recur; a row produced by nothing is one agent's afternoon."
  );
  const routerRows = spec.rows.counted.filter(r => r.table === "router").length;
  console.log(
    `This is the quality claim. The mechanism claim is ${routerRows} rows in its own table, one arm and no ` +
      "comparison, from bun run eval/scripts/router.ts. Neither claim is evidence for the other."
  );
  console.log("Renders per interaction are in perf.ts, react-doctor in doctor.ts, the judge in judge.ts.\n");
}
