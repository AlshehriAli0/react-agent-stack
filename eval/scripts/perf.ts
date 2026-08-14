// React work per interaction, both arms, one table each.
//
//   bun run eval/scripts/perf.ts
//
// Reads eval/runs/perf/<arm>/00-react-work.csv, written by eval/scripts/measure-renders.sh.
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
// Commits are recorded and are not the comparison. They were the first thing measured
// here and pointed the wrong way: 8 for full against 10 for bare on the same
// keystroke, while renders were 124 against 2,734.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ARMS = ["full", "bare"] as const;
type Arm = (typeof ARMS)[number];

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
  const path = join(import.meta.dir, "..", "runs", "perf", arm, "00-react-work.csv");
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
    // A later line replaces an earlier one only when it carries a measurement: the
    // sitting was driven one interaction at a time and repeats replace failed actions.
    const held = out.get(row.interaction);
    if (held === undefined || (held.renders === 0 && held.components === 0)) out.set(row.interaction, row);
  }
  return out;
};

const data = { full: read("full"), bare: read("bare") };

const ORDER = [
  "one-keystroke",
  "clear-search",
  "scroll-40-rows",
  "switch-to-grid",
  "open-detail",
  "keep-one-item",
  "back-to-feed",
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
  "open-kept-list": "Putting the kept list on top of the feed.",
  "remove-from-panel": "The agreement case: the panel and the list under it have to agree at once.",
  "scroll-inside-panel": "Two scrollables, one inside the other.",
  "drag-reorder": "Feature 6, and the animation claim: a gesture that should never touch the JS thread.",
};

// Rows where the two arms are not doing the same thing, so a ratio would mislead. Both
// of these were raised as unfair before the numbers were written up, and both are
// unfair, for reasons that are in the source rather than in the measurement.
const NOT_LIKE_FOR_LIKE: Record<string, string> = {
  "drag-reorder":
    "Not drivable, and the reason is a difference worth having. full's row activates only after a 200ms hold — `.activateAfterLongPress(200)` in components/kept/kept-row.tsx — so a finger that moves while scrolling never starts a drag. bare's pan has no such guard and activates on any movement, so its rows can start dragging when someone meant to scroll. agent-device's synthesised pan does not satisfy the hold: tried at 1.5s, 2.5s, 4s and 6s, as a transform, and as longpress-then-pan, with the handle rect read from the accessibility tree rather than guessed. Every attempt reported success and the order never changed. Measuring only bare here would report the arm with no guard and leave the arm that has one blank.",
  "open-detail":
    "Different presentations, so the cost is not comparable. full pushes a native form sheet — `presentation: \"formSheet\"` in src/app/_layout.tsx — which creates native views, runs a real animated transition and brings drag-to-dismiss and detents with it. bare renders `presentation: 'transparentModal'` with `animation: 'none'`, a JavaScript overlay over the screen already on display, with the transition switched off. full's extra work buys native behaviour, and this row should not be read as a performance loss.",
  "switch-to-grid":
    "bare's zero mounts are bought elsewhere, and the bill arrives in the keystroke row. Both of its FlatLists stay mounted for the life of the screen and the inactive one is hidden with `display: 'none'` (styles.hidden in src/app/index.tsx), so changing mode only toggles a style. It also means both lists re-render the same data on every keystroke, which is where 2,408 of its 2,734 keystroke mounts come from. full mounts 270 grid tiles here because it has none mounted until they are needed. One architecture pays on the switch, the other pays on every character typed.",
};

// A zero is a measurement when the action was seen to happen. full scrolls inside its
// panel for no React work at all, and printing that as "not measured" would hide the
// best number in the table behind the same words used for a failed action.
const measured = (r: Row | undefined) =>
  r !== undefined && (r.renders > 0 || r.components > 0 || r.coverage === "verified-zero");
const fmt = (n: number) => n.toLocaleString("en-GB");

const cell = (r: Row | undefined, pick: (row: Row) => string) => {
  if (!measured(r) || r === undefined) return "not measured";
  return pick(r);
};

// genie could not observe some rows; where agent-device did, the instrument is named
// in the coverage column and the genie-only fields are left blank rather than zeroed.
const genie = (r: Row | undefined, pick: (row: Row) => string) => {
  if (!measured(r) || r === undefined) return "not measured";
  if (r.coverage === "agent-device-only") return "genie could not observe";
  return pick(r);
};

console.log("# React work per interaction\n");
console.log("iPhone 17 Pro simulator, one run per arm. genie-react at maximum observation budget for the");
console.log("counts, agent-device for wall-clock commit time.\n");

// An interaction neither arm could be driven through is listed once at the end rather
// than printed as two empty columns. Skipped is not a result and does not deserve a
// table.
const skipped: string[] = [];

for (const name of ORDER) {
  const f = data.full.get(name);
  const b = data.bare.get(name);
  if (!measured(f) && !measured(b)) {
    skipped.push(name);
    continue;
  }
  console.log(`## ${name}\n`);
  console.log(`${WHY[name] ?? ""}\n`);
  console.log("| | full | bare |");
  console.log("|---|---|---|");
  console.log(`| **renders** | ${genie(f, r => fmt(r.renders))} | ${genie(b, r => fmt(r.renders))} |`);
  console.log(`| updates | ${genie(f, r => fmt(r.updates))} | ${genie(b, r => fmt(r.updates))} |`);
  console.log(`| **mounts** | ${genie(f, r => fmt(r.mounts))} | ${genie(b, r => fmt(r.mounts))} |`);
  console.log(`| components touched | ${cell(f, r => fmt(r.components))} | ${cell(b, r => fmt(r.components))} |`);
  console.log(`| **render time** | ${cell(f, r => `${r.renderTimeMs}ms`)} | ${cell(b, r => `${r.renderTimeMs}ms`)} |`);
  console.log(
    `| worst single commit | ${cell(f, r => `${r.worstCommitMs}ms`)} | ${cell(b, r => `${r.worstCommitMs}ms`)} |`,
  );
  console.log(
    `| slowest component | ${cell(f, r => `${r.slowestComponent} ${r.slowestPeakMs}ms`)} | ${cell(b, r => `${r.slowestComponent} ${r.slowestPeakMs}ms`)} |`,
  );
  console.log(`| commits | ${cell(f, r => String(r.commits))} | ${cell(b, r => String(r.commits))} |`);
  console.log(`| coverage | ${cell(f, r => r.coverage)} | ${cell(b, r => r.coverage)} |`);

  const unfair = NOT_LIKE_FOR_LIKE[name];
  if (unfair !== undefined) {
    console.log(`\n**Not a like-for-like comparison.** ${unfair}`);
  } else if (measured(f) && measured(b) && f !== undefined && b !== undefined) {
    const lines: string[] = [];
    if (f.renderTimeMs > 0 && b.renderTimeMs > 0) {
      const [lo, hi] = f.renderTimeMs <= b.renderTimeMs ? [f, b] : [b, f];
      const who = f.renderTimeMs <= b.renderTimeMs ? "full" : "bare";
      lines.push(`**${who} spends ${(hi.renderTimeMs / lo.renderTimeMs).toFixed(1)}x less time rendering.**`);
    }
    if (f.renders > 0 && b.renders > 0) {
      const [lo, hi] = f.renders <= b.renders ? [f, b] : [b, f];
      const who = f.renders <= b.renders ? "full" : "bare";
      lines.push(`${who} does ${(hi.renders / lo.renders).toFixed(1)}x fewer renders.`);
      const [ml, mh] = [Math.min(f.mounts, b.mounts), Math.max(f.mounts, b.mounts)];
      if (mh > 0) lines.push(ml === 0 ? `Mounts: ${fmt(mh)} against none.` : `Mounts: ${(mh / ml).toFixed(1)}x.`);
    }
    if (lines.length > 0) console.log(`\n${lines.join(" ")}`);
  } else {
    const missing = ARMS.filter(a => !measured(data[a].get(name)));
    console.log(`\nNot a comparison: ${missing.join(" and ")} not measured.`);
  }
  console.log();
}

if (skipped.length > 0) {
  console.log("## Skipped\n");
  console.log(`Neither arm could be driven through these, so they are not measured: ${skipped.join(", ")}.`);
  const why = NOT_LIKE_FOR_LIKE["drag-reorder"];
  if (skipped.includes("drag-reorder") && why !== undefined) console.log(`\ndrag-reorder: ${why}`);
  console.log(
    '\nbare\'s panel could not be opened either: the node labelled "Bottom Sheet" opens its detail screen, and its close control stopped responding to presses part way through the sitting.\n',
  );
}

console.log("## Reading the coverage column\n");
console.log("| value | meaning |");
console.log("|---|---|");
console.log("| exact | genie reported a count, not a lower bound, with nothing skipped |");
console.log(
  "| verified-zero | React did no work, and the action was seen to happen: the panel's first visible cell changed. A real zero, not a failed action |",
);
console.log(
  "| lower-bound | genie exceeded a limit at its maximum setting, so the true figure is higher. bare's clear-search dropped 1,408 unmounts past a 20,000 buffer |",
);
console.log(
  "| agent-device-only | genie returns zero across this navigation on every attempt, so only wall-clock time and component count are available |",
);
console.log(
  "| not-drivable | agent-device reports the scroll and bare's first visible cell does not change, from the top or anywhere else, while the identical command moves full's list |",
);
console.log(
  "\nkeep-one-item is measured from the detail screen on both arms. bare's feed row is a single accessibility",
);
console.log("element whose label carries the heart, so it has no keep control of its own to press.\n");
console.log("## What this table does not settle\n");
console.log("Two rows are marked not like-for-like above and neither is a performance verdict. full pays for a");
console.log("native form sheet where bare renders a JavaScript overlay with its animation turned off, and full");
console.log("mounts grid tiles on demand where bare keeps both lists mounted all the time. The second trade is");
console.log("visible in this same table: bare's always-mounted lists are why one keystroke costs it 2,408 mounts.");
console.log("\nThe rows that do compare are the ones where both arms do the same thing to the same screen: a");
console.log("keystroke, clearing the search, keeping an item, and returning to the feed.");
