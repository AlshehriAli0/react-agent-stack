// React work per interaction, all three arms, one table each.
//
//   bun run eval/scripts/perf.ts
//
// Reads eval/runs/<arm>/perf/00-react-work.csv, written by eval/scripts/measure-renders.sh.
//
// Two instruments watch each action, so counts and time describe one event:
//
//   genie-react   exact renders, split into updates and mounts, and per-component
//                 peak self time. Run at maximum observation budget: the defaults are
//                 fiberLimit 250 and operationLimit 20,000, a busy commit exhausts
//                 them, and it exhausts them soonest on the arm doing the most work,
//                 so the default lower bounds are asymmetric and can invert a result.
//   agent-device  wall-clock commit durations, summed, and the worst single commit.
//
// The mount split is the finding, not the total. A render is work React did; a mount
// is work it did after throwing the previous result away, along with that component's
// state, its images and anything it had measured.
//
// Commits are recorded and are not the comparison. In eval 2 they pointed the wrong
// way: 8 for full against 10 for bare on the same keystroke, while renders were 124
// against 2,734.

import { existsSync, readFileSync } from "node:fs";

import { ARMS, type Arm, PAIRS, runFile } from "./arms.ts";

type Row = {
  interaction: string;
  renders: number;
  updates: number;
  mounts: number;
  components: number;
  renderTimeMs: number;
  worstCommitMs: number;
  slowestComponent: string;
  slowestPeakMs: number;
  commits: number;
  coverage: string;
};

const read = (arm: Arm) => {
  const path = runFile(arm, "perf/00-react-work.csv", 1);
  const out = new Map<string, Row>();
  if (!existsSync(path)) return out;
  for (const line of readFileSync(path, "utf8").trim().split("\n").slice(1)) {
    const c = line.split(",");
    if (c.length < 11 || c[0] === undefined) continue;
    const row: Row = {
      interaction: c[0],
      renders: Number(c[1]),
      updates: Number(c[2]),
      mounts: Number(c[3]),
      components: Number(c[4]),
      renderTimeMs: Number(c[5]),
      worstCommitMs: Number(c[6]),
      slowestComponent: c[7] ?? "",
      slowestPeakMs: Number(c[8]),
      commits: Number(c[9]),
      coverage: c[10] ?? "",
    };
    // A later line replaces an earlier one only when it carries a measurement: a
    // sitting may be driven one interaction at a time, and repeats replace failed actions.
    const held = out.get(row.interaction);
    if (held === undefined || (held.renders === 0 && held.components === 0)) out.set(row.interaction, row);
  }
  return out;
};

const data = Object.fromEntries(ARMS.map(arm => [arm, read(arm)])) as Record<Arm, Map<string, Row>>;

// Turn one's interactions, then turn two's. The second group is what eval 3 adds: the
// three features about state agreeing with itself, measured where they happen.
const ORDER = [
  "one-keystroke",
  "clear-search",
  "scroll-40-rows",
  "switch-to-grid",
  "open-detail",
  "keep-one-item",
  "back-to-feed",
  "keep-from-similar",
  "open-kept-list",
  "remove-from-panel",
  "scroll-inside-panel",
  "drag-reorder",
];

const WHY: Record<string, string> = {
  "one-keystroke": "The interaction that repeats. Every character a person types costs this.",
  "clear-search": "Whether the list is restored or rebuilt.",
  "scroll-40-rows": "Whether rows are recycled or re-rendered.",
  "switch-to-grid": "Whether the same data in a new layout remounts.",
  "open-detail": "What it costs to put a screen on top of the feed.",
  "keep-one-item": "One boolean flips. This is the synchronisation number.",
  "back-to-feed": "Whether the feed is restored or rebuilt on return.",
  "keep-from-similar": "Turn two, feature 14: one keep from the similar list has to show everywhere at once.",
  "open-kept-list": "Putting the kept list on top of the feed.",
  "remove-from-panel": "Turn two, feature 15: the panel and the list under it have to agree in the same frame.",
  "scroll-inside-panel": "Two scrollables, one inside the other.",
  "drag-reorder": "Feature 6, and the animation claim: a gesture that should never touch the JS thread.",
};

// Rows where two arms are not doing the same thing, so a ratio would mislead. Filled in
// from the parked source after the sitting and before the numbers are written up, with
// the file and construct that makes the row unfair, as eval 2 did for three of its rows.
const NOT_LIKE_FOR_LIKE: Record<string, string> = {};

// A zero is a measurement when the action was seen to happen, and printing it as "not
// measured" would hide a real result behind the words used for a failed action.
const measured = (r: Row | undefined): r is Row =>
  r !== undefined && (r.renders > 0 || r.components > 0 || r.coverage === "verified-zero");
const fmt = (n: number) => n.toLocaleString("en-GB");

const cell = (r: Row | undefined, pick: (row: Row) => string) => (measured(r) ? pick(r) : "not measured");

// genie could not observe some rows; where agent-device did, the instrument is named in
// the coverage column and the genie-only fields are left blank rather than zeroed.
const genie = (r: Row | undefined, pick: (row: Row) => string) => {
  if (!measured(r)) return "not measured";
  if (r.coverage === "agent-device-only") return "genie could not observe";
  return pick(r);
};

const line = (label: string, values: string[]) => console.log(`| ${label} | ${values.join(" | ")} |`);

console.log("# React work per interaction\n");
console.log("iPhone 17 Pro simulator, one build per arm. genie-react at maximum observation budget for the");
console.log("counts, agent-device for wall-clock commit time.\n");

const skipped: string[] = [];

for (const name of ORDER) {
  const rows = ARMS.map(arm => data[arm].get(name));
  if (!rows.some(measured)) {
    skipped.push(name);
    continue;
  }
  console.log(`## ${name}\n`);
  console.log(`${WHY[name] ?? ""}\n`);
  console.log(`| | ${ARMS.join(" | ")} |`);
  console.log(`|---|${ARMS.map(() => "---").join("|")}|`);
  line(
    "**renders**",
    rows.map(r => genie(r, x => fmt(x.renders)))
  );
  line(
    "updates",
    rows.map(r => genie(r, x => fmt(x.updates)))
  );
  line(
    "**mounts**",
    rows.map(r => genie(r, x => fmt(x.mounts)))
  );
  line(
    "components touched",
    rows.map(r => cell(r, x => fmt(x.components)))
  );
  line(
    "**render time**",
    rows.map(r => cell(r, x => `${x.renderTimeMs}ms`))
  );
  line(
    "worst single commit",
    rows.map(r => cell(r, x => `${x.worstCommitMs}ms`))
  );
  line(
    "slowest component",
    rows.map(r => cell(r, x => `${x.slowestComponent} ${x.slowestPeakMs}ms`))
  );
  line(
    "commits",
    rows.map(r => cell(r, x => String(x.commits)))
  );
  line(
    "coverage",
    rows.map(r => cell(r, x => x.coverage))
  );

  const unfair = NOT_LIKE_FOR_LIKE[name];
  if (unfair !== undefined) {
    console.log(`\n**Not a like-for-like comparison.** ${unfair}`);
    console.log();
    continue;
  }
  // One sentence per pairing that both sides measured. Each adjacent pairing isolates a
  // layer, so the ratio says what that layer did to this interaction.
  const lines: string[] = [];
  for (const [a, b] of PAIRS) {
    const x = data[a].get(name);
    const y = data[b].get(name);
    if (!measured(x) || !measured(y) || x.renders === 0 || y.renders === 0) continue;
    const [fewer, more] = x.renders <= y.renders ? [a, b] : [b, a];
    const ratio = Math.max(x.renders, y.renders) / Math.min(x.renders, y.renders);
    lines.push(`${a} to ${b}: ${fewer} does ${ratio.toFixed(1)}x fewer renders than ${more}.`);
  }
  if (lines.length > 0) console.log(`\n${lines.join(" ")}`);
  console.log();
}

if (skipped.length > 0) {
  console.log("## Skipped\n");
  console.log(`No arm could be driven through these, so they are not measured: ${skipped.join(", ")}.\n`);
}

console.log("## Reading the coverage column\n");
console.log("| value | meaning |");
console.log("|---|---|");
console.log("| exact | genie reported a count, not a lower bound, with nothing skipped |");
console.log(
  "| verified-zero | React did no work, and the action was seen to happen. A real zero, not a failed action |"
);
console.log("| lower-bound | genie exceeded a limit at its maximum setting, so the true figure is higher |");
console.log(
  "| agent-device-only | genie returns zero across this navigation, so only wall-clock time and component count |"
);
console.log("| not-drivable | the control is not in driver.env or the action was seen not to happen |");
