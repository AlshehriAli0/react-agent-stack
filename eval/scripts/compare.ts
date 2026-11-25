// The results. Consequences first: what the next change cost and what it broke, then
// whether the app does what was asked, then whether each arm's tests catch planted bugs.
// The code counts, the referee lint, the gate, the cost of the turns and the judge follow
// as an appendix.
//
//   bun run eval/scripts/compare.ts
//   bun run eval/scripts/compare.ts --json
//
// Each arm is built up to three times. Every number is the median across the builds that
// exist, with the minimum and maximum beside it when there is more than one: "12 (9–15)".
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
// The mechanism column is doing real work. A row with a named lint rule or gate step
// behind it would recur on any run. A row with "none" is one agent's afternoon unless
// the reps agree, and it is printed as such whichever arm it favours.

import { existsSync } from "node:fs";
import { join } from "node:path";

import type { Acceptance } from "./accept.ts";
import { exec } from "./app.ts";
import {
  ARMS,
  type Arm,
  changeStep,
  CHECKS,
  LAYERS,
  median,
  PAIRS,
  parkedOf,
  previousStep,
  readJson,
  type Rep,
  REPS,
  repSuffix,
  runFile,
  RUNS,
  STEPS,
  TURNS,
} from "./arms.ts";
import type { Mutants } from "./mutants.ts";
import type { LintReport } from "./referee.ts";

// ----- across reps

const fmt = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 1 });

const spread = (values: number[]) => {
  if (values.length === 0) return "—";
  const mid = fmt(median(values));
  const [low, high] = [Math.min(...values), Math.max(...values)];
  return values.length === 1 || low === high ? mid : `${mid} (${fmt(low)}–${fmt(high)})`;
};

// One value per rep that has it.
const perRep = <T>(read: (rep: Rep) => T | null | undefined, reps: readonly Rep[] = REPS) =>
  reps.flatMap(rep => {
    const value = read(rep);
    return value === null || value === undefined ? [] : [value];
  });

const fromRuns = <T>(arm: Arm, name: string) => perRep(rep => readJson<T>(runFile(arm, name, rep)));

// The reps whose build of a step is valid: the pinned model and effort, the read denials,
// inside the time cap. One that is not is counted as not valid and left out of every
// number from that step.
const validReps = (arm: Arm, step: string) =>
  REPS.filter(rep => readJson<Meta>(runFile(arm, `${step}.meta.json`, rep))?.invalid.length === 0);
const notValid = (arm: Arm, step: string) =>
  fromRuns<Meta>(arm, `${step}.meta.json`).length - validReps(arm, step).length;

// A step's file from every valid build of it.
const ofStep = <T>(arm: Arm, step: string, name: string) =>
  perRep(rep => readJson<T>(runFile(arm, `${step}.${name}`, rep)), validReps(arm, step));

// "2 of 3" for a yes-or-no across reps.
const tally = (values: boolean[]) =>
  values.length === 0 ? "—" : `${values.filter(Boolean).length} of ${values.length}`;

// "12 of 17", each side across reps.
const outOf = (hits: number[], totals: number[]) => (hits.length === 0 ? "—" : `${spread(hits)} of ${spread(totals)}`);

// ----- the counted rows, from measure.ts on every parked build

type Measured = Record<string, unknown>;

// measure.ts is the single source of every counted number. Run rather than
// reimplemented, so the table and the per-arm output can never disagree.
const measureOf = async (arm: Arm, rep: Rep) => {
  const dir = parkedOf(arm, rep);
  if (!existsSync(dir)) return null;
  const { code, stdout, stderr } = await exec(["bun", "run", join(import.meta.dir, "measure.ts"), dir, "--json"]);
  if (code !== 0) throw new Error(`measure.ts failed for ${arm} r${rep}\n${stderr}`);
  return JSON.parse(stdout) as Measured;
};

const measured = Object.fromEntries(
  await Promise.all(
    ARMS.map(async arm => [arm, (await Promise.all(REPS.map(rep => measureOf(arm, rep)))).filter(m => m !== null)])
  )
) as Record<Arm, Measured[]>;

const num = (m: Measured, key: string) => {
  const value = m[key];
  if (typeof value === "number") return value;
  if (Array.isArray(value)) return value.length;
  return null;
};
const nested = (m: Measured, key: string, field: string) => {
  const value = (m[key] as Record<string, unknown> | undefined)?.[field];
  if (typeof value === "number") return value;
  if (Array.isArray(value)) return value.length;
  return null;
};

// Each row names the numbers it reads from one build and how to print them, and which
// direction is better. `better: null` means the row is reported and no arm wins it,
// whatever the numbers say. Every row name here has to appear in checks.json, and every
// row in checks.json whose source is measure.ts has to appear here. Both directions are
// checked at the end, because a row that silently has no reader reads as a row that was
// never counted.
type Reader = {
  row: string;
  parts: ((m: Measured) => number | null)[];
  show?: (cells: string[]) => string;
  better: "lower" | "higher" | null;
};

const plain = (key: string, better: Reader["better"]) => ({ parts: [(m: Measured) => num(m, key)], better });
const testable = (field: string) => (m: Measured) => nested(m, "testability", field);
const of = (cells: string[]) => `${cells[0]} of ${cells[1]}`;

const READERS: Reader[] = [
  { row: "hardcoded colour literals", ...plain("hardcodedColours", "lower") },
  { row: "hardcoded size and spacing numbers", ...plain("hardcodedSizes", "lower") },
  { row: "manual useMemo and useCallback while the React Compiler is on", ...plain("manualMemo", "lower") },
  { row: "animated properties that force layout", ...plain("animatedLayoutProps", "lower") },
  { row: "animations driven from the JS thread rather than a worklet", ...plain("jsThreadAnimations", "lower") },
  { row: "suppression comments", ...plain("suppressions", "lower") },
  { row: "a ScrollView with .map for a long list", ...plain("scrollViewMap", "lower") },
  { row: "query keys written at the call site", ...plain("inlineQueryKeys", "lower") },
  { row: "empty catch blocks", ...plain("emptyCatch", "lower") },
  { row: "any", ...plain("any", "lower") },
  { row: "type assertions on network data", ...plain("assertionsOnData", "lower") },
  {
    row: "test files, test cases, assertions",
    parts: [m => num(m, "testFiles"), m => num(m, "testCases"), m => num(m, "testAssertions")],
    show: cells => cells.join(" / "),
    better: "higher",
  },
  {
    row: "exporting modules that have a test importing them",
    parts: [testable("modulesWithATest"), testable("modules")],
    show: of,
    better: "higher",
  },
  {
    row: "exported names that a test actually references",
    parts: [testable("exportedNamesReachedByATest"), testable("exportedNames")],
    show: of,
    better: "higher",
  },
  {
    row: "tests that reimplement the logic instead of importing it",
    parts: [testable("testsShadowingTheirTarget")],
    better: "lower",
  },
  { row: "largest file, in lines", parts: [m => nested(m, "largestFile", "n")], better: "lower" },
  { row: "longest function, in lines", parts: [m => nested(m, "longestFunction", "lines")], better: "lower" },
  { row: "most branches in one function", parts: [m => nested(m, "mostBranches", "branches")], better: "lower" },
  { row: "deepest nesting", ...plain("deepestNesting", "lower") },
  {
    row: "decision points sitting inside a component that returns JSX",
    parts: [testable("decisionsInsideComponents")],
    better: "lower",
  },
  {
    row: "share of decision points in importable modules rather than screens",
    parts: [m => num(m, "branchesOutsideScreens")],
    show: cells => (cells[0] === "—" ? "—" : `${cells[0]}%`),
    better: "higher",
  },
  {
    row: "components whose structure is substantially duplicated by another",
    ...plain("duplicateComponents", "lower"),
  },
  { row: "accessibilityLabel on interactive elements", ...plain("accessibilityLabels", "higher") },
  {
    row: "code file count and total lines",
    parts: [m => num(m, "files"), m => num(m, "lines")],
    show: cells => `${cells[0]} files / ${cells[1]} lines`,
    better: null,
  },
];

const valuesOf = (arm: Arm, part: Reader["parts"][number]) =>
  measured[arm].flatMap(m => {
    const value = part(m);
    return value === null ? [] : [value];
  });

const readRow = (r: Reader) => (arm: Arm) =>
  (r.show ?? (cells => cells[0] ?? "—"))(r.parts.map(p => spread(valuesOf(arm, p))));

const specOf = (row: string) => CHECKS.rows.counted.find(r => r.row === row);

// Rows the key says come from measure.ts. Anything here with no reader above is a row
// nobody is counting, which is worse than a missing row: it reads as counted.
const owed = CHECKS.rows.counted.filter(r => r.source?.startsWith("measure.ts") === true);

// Which arm of a layer the row favours, named, or level, on the median of its first number.
const verdict = ([from, to]: readonly [Arm, Arm], r: Reader) => {
  if (r.better === null) return "no winner";
  const first = r.parts[0];
  if (first === undefined) return "—";
  const [x, y] = [valuesOf(from, first), valuesOf(to, first)];
  if (x.length === 0 || y.length === 0) return "—";
  const [a, b] = [median(x), median(y)];
  if (a === b) return "level";
  return (r.better === "lower" ? b < a : b > a) ? to : from;
};

// ----- change cost and regressions

type Meta = {
  durationMs: number;
  invalid: string[];
  drift: string[];
  usage: { input: number; cachedInput: number; output: number; reasoningOutput: number };
};
type Gate = {
  stopBlocks: number;
  cycles: number;
  capHits: number;
  unrecognised: number;
  rethinks: number;
  finalState: unknown;
};
type Build = { ok: boolean };
type Change = {
  filesTouched: number;
  added: number;
  removed: number;
  build: { before: { typecheck: Build; bundle: Build }; after: { typecheck: Build; bundle: Build } };
};

// Only a complete run is read: one stopped part way, or limited to one feature, would
// compare a subset as if it were the whole.
const acceptanceOf = (arm: Arm, step: string, rep: Rep) => {
  const run = readJson<Acceptance>(runFile(arm, `accept-${step}.json`, rep));
  return run?.complete === true ? run : null;
};

const resultsOf = (a: Acceptance) => new Map(a.groups.flatMap(g => g.tests.map(t => [`${g.id}: ${t.test}`, t.pass])));

// Passed in the acceptance run for the step just before the change, and does not pass in
// the run after it. Both runs hold every test the earlier step had, so the tests compared
// are the same tests. One that became unreachable is counted beside the regressions, not
// inside them.
const regressionsOf = (arm: Arm, step: string, rep: Rep) => {
  const previous = previousStep(step);
  if (previous === undefined) throw new Error(`${step} has no step before it`);
  const [before, after] = [acceptanceOf(arm, previous, rep), acceptanceOf(arm, step, rep)];
  if (before === null || after === null) return null;
  const now = resultsOf(after);
  const lost = [...resultsOf(before)].filter(([key, pass]) => {
    if (!now.has(key)) throw new Error(`${arm} r${rep} ${step}: ${key} is missing from the run after the change`);
    return pass === true && now.get(key) !== true;
  });
  return {
    broken: lost.filter(([key]) => now.get(key) === false).map(([key]) => key),
    unreachable: lost.filter(([key]) => now.get(key) === "unreachable").map(([key]) => key),
  };
};

// The gate's own state file is what shows a gate ran; an arm whose turns never left one
// has no gate, which is not zero cycles.
const gateCell = (gates: Gate[]) =>
  gates.length === 0 ? "—" : gates.every(g => g.finalState === null) ? "no gate" : spread(gates.map(g => g.cycles));

const changeRows = () =>
  CHECKS.changes.requests.map(request => {
    const step = changeStep(request.id);
    return {
      change: request.id,
      kind: request.kind,
      arms: Object.fromEntries(
        ARMS.map(arm => {
          const scored = validReps(arm, step);
          const changes = ofStep<Change>(arm, step, "change.json");
          const metas = ofStep<Meta>(arm, step, "meta.json");
          const own = perRep(rep => acceptanceOf(arm, step, rep)?.groups.find(g => g.id === step), scored);
          const regressions = perRep(rep => regressionsOf(arm, step, rep), scored);
          return [
            arm,
            {
              builds: changes.length,
              files: spread(changes.map(c => c.filesTouched)),
              added: spread(changes.map(c => c.added)),
              removed: spread(changes.map(c => c.removed)),
              minutes: spread(metas.map(m => Math.round(m.durationMs / 60_000))),
              ktokens: spread(metas.map(m => Math.round((m.usage.input + m.usage.output) / 1000))),
              gate: gateCell(ofStep<Gate>(arm, step, "gate.json")),
              typechecks: tally(changes.map(c => c.build.after.typecheck.ok)),
              bundles: tally(changes.map(c => c.build.after.bundle.ok)),
              inheritedBroken: changes.filter(c => !c.build.before.typecheck.ok || !c.build.before.bundle.ok).length,
              itsTests: outOf(
                own.map(g => g.tests.filter(t => t.pass === true).length),
                own.map(g => g.tests.length)
              ),
              regressions: spread(regressions.map(r => r.broken.length)),
              becameUnreachable: spread(regressions.map(r => r.unreachable.length)),
              regressed: [...new Set(regressions.flatMap(r => r.broken))],
              invalid: notValid(arm, step),
              drift: [...new Set(metas.flatMap(m => m.drift))],
            },
          ];
        })
      ),
    };
  });

// ----- acceptance

const acceptanceRow = (arm: Arm, step: string) => {
  const runs = perRep(rep => acceptanceOf(arm, step, rep), validReps(arm, step));
  const features = runs.map(a => a.groups.filter(g => g.id.startsWith("feature-")));
  const tests = runs.map(a => a.groups.flatMap(g => g.tests).filter(t => t.pass !== "measured elsewhere"));
  return {
    builds: runs.length,
    features: outOf(
      features.map(f => f.filter(g => g.passed).length),
      features.map(f => f.length)
    ),
    tests: outOf(
      tests.map(t => t.filter(x => x.pass === true).length),
      tests.map(t => t.length)
    ),
    unreachable: spread(tests.map(t => t.filter(x => x.pass === "unreachable").length)),
    drift: [...new Set(runs.flatMap(a => a.drift))],
  };
};

const acceptanceRows = () =>
  STEPS.filter(step => ARMS.some(arm => acceptanceRow(arm, step).builds > 0)).map(step => ({
    step,
    arms: Object.fromEntries(ARMS.map(arm => [arm, acceptanceRow(arm, step)])),
  }));

const mutantRows = () =>
  Object.fromEntries(
    ARMS.map(arm => {
      const runs = fromRuns<Mutants>(arm, "mutants.json");
      return [
        arm,
        {
          builds: runs.length,
          caught: outOf(
            runs.map(m => m.caught),
            runs.map(m => m.planted)
          ),
          redSuites: runs.filter(m => !m.baseline.ok).length,
          noTests: runs.filter(m => m.testCommand === null).length,
        },
      ];
    })
  );

// ----- the appendix rows from the runs

const lintRows = () =>
  ARMS.flatMap(arm =>
    STEPS.flatMap(step => {
      const lints = ofStep<LintReport>(arm, step, "lint.json");
      return lints.length === 0 ? [] : [{ arm, step, lints }];
    })
  );

const judgeRows = () =>
  PAIRS.map(([left, right]) => {
    const overall = perRep(rep =>
      readJson<{ summary: Record<string, number | string>[] }>(join(RUNS, `judge${repSuffix(rep)}.json`))?.summary.find(
        s => s.pairing === `${left} vs ${right}` && s.marker === "overall"
      )
    );
    return {
      pairing: `${left} vs ${right}`,
      [left]: spread(overall.map(s => Number(s[left]))),
      [right]: spread(overall.map(s => Number(s[right]))),
    };
  });

// ----- printing

const col = (s: string, width = 14) => s.padEnd(width);
const armHeader = (indent: string, width: number, colWidth = 14) =>
  `${indent}${"".padEnd(width)} ${ARMS.map(a => col(a, colWidth)).join(" ")}`;

const printChanges = () => {
  console.log(
    "\nTHE NEXT CHANGE: what each of the five follow-up requests cost, and what it broke (run.ts, accept.ts)\n"
  );
  const fields: [string, keyof ReturnType<typeof changeRows>[number]["arms"][string]][] = [
    ["files touched", "files"],
    ["lines added", "added"],
    ["lines removed", "removed"],
    ["minutes", "minutes"],
    ["k tokens, in + out", "ktokens"],
    ["gate cycles", "gate"],
    ["typechecks after", "typechecks"],
    ["bundles after", "bundles"],
    ["its own tests passing", "itsTests"],
    ["REGRESSIONS", "regressions"],
    ["  and became unreachable", "becameUnreachable"],
  ];
  for (const row of changeRows()) {
    console.log(`  change ${row.change}: ${row.kind}`);
    console.log(armHeader("  ", 26));
    for (const [label, key] of fields) {
      console.log(`  ${label.padEnd(26)} ${ARMS.map(arm => col(String(row.arms[arm]?.[key] ?? "—"))).join(" ")}`);
    }
    for (const arm of ARMS) {
      const cell = row.arms[arm];
      if (cell === undefined) continue;
      if (cell.regressed.length > 0) console.log(`    ${arm} regressed: ${cell.regressed.join("; ")}`);
      if (cell.inheritedBroken > 0)
        console.log(`    ${arm}: ${cell.inheritedBroken} build(s) already failed before it`);
      if (cell.invalid > 0) console.log(`    ${arm}: ${cell.invalid} build(s) NOT VALID, not scored`);
      if (cell.drift.length > 0)
        console.log(`    ${arm}: started on a tree that differed from the one before it in ${cell.drift.join(", ")}`);
    }
    console.log();
  }
};

const printAcceptance = () => {
  console.log("ACCEPTANCE: each feature's tests driven on the running app (accept.ts)\n");
  const rows = acceptanceRows();
  if (rows.length === 0) console.log("  pending: no acceptance run yet");
  for (const { step, arms } of rows) {
    console.log(`  after ${step}`);
    console.log(armHeader("    ", 20, 22));
    for (const [label, key] of [
      ["features passing", "features"],
      ["tests passing", "tests"],
      ["unreachable", "unreachable"],
    ] as const) {
      console.log(`    ${label.padEnd(20)} ${ARMS.map(arm => col(arms[arm]?.[key] ?? "—", 22)).join(" ")}`);
    }
    for (const arm of ARMS) {
      const drift = arms[arm]?.drift ?? [];
      if (drift.length > 0)
        console.log(`    ${arm}: graded a tree that differed from the one ${step} left in ${drift.join(", ")}`);
    }
  }

  console.log("\nPLANTED BUGS caught by the arm's own tests (mutants.ts)\n");
  const mutants = mutantRows();
  console.log(armHeader("  ", 20, 22));
  console.log(`  ${"caught".padEnd(20)} ${ARMS.map(arm => col(mutants[arm]?.caught ?? "—", 22)).join(" ")}`);
  for (const arm of ARMS) {
    const m = mutants[arm];
    if (m === undefined) continue;
    if (m.noTests > 0) console.log(`    ${arm}: ${m.noTests} build(s) with no tests`);
    if (m.redSuites > 0)
      console.log(`    ${arm}: ${m.redSuites} build(s) whose unmutated copy did not typecheck or pass its suite`);
  }

  console.log("\nRUNTIME: renders and ms per interaction, from the device sitting: bun run eval/scripts/perf.ts\n");
};

const printCounted = () => {
  console.log("APPENDIX\n");
  const width = Math.max(...READERS.map(r => r.row.length));
  for (const table of ["headline", "appendix"] as const) {
    const mine = READERS.filter(r => specOf(r.row)?.table === table);
    if (mine.length === 0) continue;
    console.log(`\nCODE, ${table} rows (measure.ts on the parked apps)\n`);
    console.log(`${"row".padEnd(width)}  ${ARMS.map(a => col(a)).join("  ")}  libraries  opinions   produced by`);
    for (const r of mine) {
      const mechanism = specOf(r.row)?.mechanism ?? "";
      const short = mechanism.startsWith("none") ? "nothing, one agent's choice" : mechanism.split(",")[0];
      console.log(
        `${r.row.padEnd(width)}  ${ARMS.map(arm => col(readRow(r)(arm))).join("  ")}  ` +
          `${verdict(LAYERS.libraries, r).padEnd(9)}  ${verdict(LAYERS.opinions, r).padEnd(9)}  ${short}`
      );
    }
  }

  // Both directions. A reader with no entry in the key is a row nobody agreed to score;
  // a key row with no reader is a number nobody is producing.
  const unlisted = READERS.filter(r => specOf(r.row) === undefined).map(r => r.row);
  const uncounted = owed.filter(r => !READERS.some(reader => reader.row === r.row)).map(r => r.row);
  if (unlisted.length > 0) console.log(`\nNOT IN checks.json, which is a bug here:\n  ${unlisted.join("\n  ")}`);
  if (uncounted.length > 0) console.log(`\nIN checks.json WITH NO READER, so uncounted:\n  ${uncounted.join("\n  ")}`);
};

const printRuns = () => {
  console.log("\nLINT AGAINST THE REFEREE CONFIG, end of each step (referee.ts, checks.json referee)\n");
  const lints = lintRows();
  if (lints.length === 0) console.log("  pending: no turn has run");
  for (const { arm, step, lints: reps } of lints) {
    console.log(
      `  ${arm.padEnd(6)} ${step.padEnd(9)} scored ${spread(reps.map(l => l.scored))} ` +
        `(${spread(reps.map(l => l.scoredAuthored))} in files its agent wrote), all ${spread(reps.map(l => l.total))}`
    );
  }
  // Per module, for the last turn each arm finished, which is the tree that is parked.
  const parked = ARMS.map(arm =>
    lints.filter(l => l.arm === arm && (TURNS as readonly string[]).includes(l.step)).at(-1)
  );
  const modules = [...new Set(parked.flatMap(l => l?.lints.flatMap(r => Object.keys(r.byModule)) ?? []))].sort();
  if (modules.length > 0) {
    console.log(`\n  per module, scored findings, last turn: ${ARMS.map(a => a.padStart(6)).join(" ")}`);
    for (const name of modules) {
      const cells = parked.map(l => spread(l?.lints.map(r => r.byModule[name]?.scored ?? 0) ?? []).padStart(6));
      console.log(`  ${name.padEnd(40)} ${cells.join(" ")}`);
    }
  }

  console.log("\nGATE (run.ts from the session rollouts)\n");
  for (const arm of ARMS)
    for (const turn of TURNS) {
      const gates = ofStep<Gate>(arm, turn, "gate.json");
      if (gates.length === 0) continue;
      const unrecognised = gates.reduce((sum, g) => sum + g.unrecognised, 0);
      console.log(
        `  ${arm.padEnd(6)} ${turn.padEnd(7)} ${gateCell(gates)} cycles, ${spread(gates.map(g => g.capHits))} cap hits, ` +
          `${spread(gates.map(g => g.rethinks))} rethinks` +
          (unrecognised > 0 ? `, ${unrecognised} blocks in a wording this script does not know` : "")
      );
    }

  console.log("\nCOST OF THE TURNS, no winner (run.ts meta)\n");
  for (const arm of ARMS)
    for (const turn of TURNS) {
      const metas = ofStep<Meta>(arm, turn, "meta.json");
      const invalid = notValid(arm, turn);
      if (metas.length === 0 && invalid === 0) continue;
      const tokens = (pick: (u: Meta["usage"]) => number) => spread(metas.map(m => pick(m.usage)));
      console.log(
        `  ${arm.padEnd(6)} ${turn.padEnd(7)} ${spread(metas.map(m => Math.round(m.durationMs / 60_000)))} min, ` +
          `${tokens(u => u.input)} input (${tokens(u => u.cachedInput)} cached), ` +
          `${tokens(u => u.output)} output (${tokens(u => u.reasoningOutput)} reasoning)` +
          (invalid > 0 ? `, ${invalid} NOT VALID, timed out or off the pinned model: not scored` : "")
      );
    }

  console.log("\nJUDGE, overall score out of 10, median of six questions and both orders (judge.ts)\n");
  for (const row of judgeRows()) {
    const [left, right] = row.pairing.split(" vs ") as [Arm, Arm];
    console.log(`  ${row.pairing.padEnd(16)} ${left} ${row[left]}, ${right} ${row[right]}`);
  }
};

if (process.argv.includes("--json")) {
  console.log(
    JSON.stringify(
      {
        builds: Object.fromEntries(ARMS.map(arm => [arm, measured[arm].length])),
        changes: changeRows(),
        acceptance: acceptanceRows(),
        mutants: mutantRows(),
        rows: READERS.map(r => ({
          row: r.row,
          table: specOf(r.row)?.table ?? "unlisted",
          mechanism: specOf(r.row)?.mechanism ?? "",
          ...Object.fromEntries(ARMS.map(arm => [arm, readRow(r)(arm)])),
          libraries: verdict(LAYERS.libraries, r),
          opinions: verdict(LAYERS.opinions, r),
        })),
        lint: lintRows(),
        judge: judgeRows(),
      },
      null,
      2
    )
  );
} else {
  console.log(
    `builds parked per arm: ${ARMS.map(arm => `${arm} ${measured[arm].length}`).join(", ")}. ` +
      "Each number is the median across them, with the range when there is more than one."
  );
  printChanges();
  printAcceptance();
  printCounted();
  printRuns();

  const routerRows = CHECKS.rows.counted.filter(r => r.table === "router").length;
  console.log(
    `\nThe mechanism claim is ${routerRows} rows in its own table, one arm and no comparison, from ` +
      "bun run eval/scripts/router.ts. Neither claim is evidence for the other."
  );
  console.log("Renders per interaction are in perf.ts, react-doctor in doctor.ts.\n");
}
