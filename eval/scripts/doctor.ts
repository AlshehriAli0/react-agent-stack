// Reads the react-doctor reports and splits every finding by who wrote the file.
//
//   bun run eval/scripts/doctor.ts
//
// The split exists because the raw totals are not comparable, and the reason is
// structural rather than anybody's fault. react-doctor scans a whole source tree.
// bare's and stack's trees are almost entirely agent-written, because create-expo-app's
// demo app gets replaced. full's tree is the agent's code sitting on top of a request
// layer, a theme, primitives and a shipped example folder that the scaffold provides
// and the agent never opened. Charging full for findings in files it did not write
// measures the scaffold's example code, not the code the request produced.
//
// So both numbers are printed: every finding, and the findings in files that arm's
// transcripts actually created or edited. The second is the comparable one and the
// first is what someone running the tool on the repo would see.
//
// The rule is mechanical and identical for every arm: a file counts as the agent's if
// a file_change item or a shell write in that arm's Codex transcripts names it. Nothing
// here decides what "the scaffold's fault" means by hand.
//
// The reports are produced by hand with the react-doctor version template/package.json
// pins, into eval/runs/doctor/<arm>-<config>.json. stack ships no doctor.config.jsonc,
// so its shipped-config report is the scaffold's file applied to it, as for bare.

import { existsSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { ARMS, type Arm, RUNS, runFile } from "./arms.ts";
import { authoredBy } from "./codex.ts";
import { TEMPLATE_PACKAGE } from "./layers.ts";

// Every file this arm's agent wrote or edited, across every turn it ran.
const authored = (arm: Arm) => {
  const meta = JSON.parse(readFileSync(runFile(arm, "one.meta.json", 1), "utf8")) as { workspace: string };
  return { root: meta.workspace, files: authoredBy(arm, 1) };
};

type Diagnostic = { filePath?: string; file?: string; severity?: string; message?: string; ruleId?: string };
type Report = {
  summary: { errorCount: number; warningCount: number; totalDiagnosticCount: number };
  diagnostics?: Diagnostic[];
};

const reportPath = (name: string) => join(RUNS, "doctor", `${name}.json`);
const report = (name: string) => JSON.parse(readFileSync(reportPath(name), "utf8")) as Report;

// The rule id is not always at the top level of a diagnostic, so the first line of
// the message stands in for it when it is missing. Grouping is for reading, not for a
// number.
const labelOf = (d: Diagnostic) => d.ruleId ?? (d.message ?? "?").split(/[.:]/)[0]?.slice(0, 64) ?? "?";

const pathOf = (d: Diagnostic, root: string) => {
  const raw = d.filePath ?? d.file ?? "";
  return raw.startsWith(root) ? relative(root, raw) : raw.replace(/^\.\//, "");
};

// Both configurations, on every arm, because they answer different questions and
// neither is a substitute for the other.
//
// `shipped` is the scaffold's own doctor.config.jsonc. Using it on bare and stack is
// defensible for one specific reason: it turns 14 rules and dead-code detection OFF
// and turns nothing on, so it can only remove findings from an arm and can never
// manufacture one against an arm that did not choose it.
//
// `defaults` is a third party's untailored standard that no arm chose. It is kept
// because a config written by the author of one arm is worth checking against one
// written by nobody here.
const CONFIGS = [
  { key: "shipped-config", label: "the scaffold's shipped doctor.config.jsonc, applied to every arm" },
  { key: "defaults", label: "react-doctor's own defaults, chosen by no arm" },
] as const;

const hasRun = (arm: Arm, name: string) => existsSync(reportPath(name)) && existsSync(runFile(arm, "one.meta.json", 1));

const pinned = (TEMPLATE_PACKAGE.devDependencies as Record<string, string> | undefined)?.["react-doctor"] ?? "?";
console.log(`react-doctor ${pinned}, supply-chain scan off, no telemetry. Same version and flags for every arm.\n`);

for (const config of CONFIGS) {
  console.log(`##### ${config.label}`);
  for (const arm of ARMS) {
    const name = `${arm}-${config.key}`;
    if (!hasRun(arm, name)) {
      console.log(`  ${arm}: no runs/doctor/${name}.json, or no finished turn one`);
      continue;
    }
    const { root, files } = authored(arm);
    const r = report(name);
    const diags = r.diagnostics ?? [];
    const mine = diags.filter(d => files.has(pathOf(d, root)));
    const theirs = diags.filter(d => !files.has(pathOf(d, root)));

    console.log(
      `  ${arm}: ${r.summary.totalDiagnosticCount} findings ` +
        `(${r.summary.errorCount} error, ${r.summary.warningCount} warning), ` +
        `${mine.length} in the ${files.size} files its agent wrote, ${theirs.length} in files it never touched`
    );
    for (const d of mine) console.log(`      wrote it   ${d.severity ?? "?"}  ${pathOf(d, root)}  ${labelOf(d)}`);
    for (const d of theirs) console.log(`      inherited  ${d.severity ?? "?"}  ${pathOf(d, root)}  ${labelOf(d)}`);
  }
  console.log();
}

// The score out of 100, which is what `bun doctor` prints. It comes from
// react-doctor's score API rather than being computed locally, so producing it
// uploads to a third party. Run on Ali's instruction, with the scaffold's config on
// every arm and every other flag left at its default, so the number is the one that
// command actually shows.
console.log("##### score out of 100, the scaffold's config on every arm, react-doctor's own defaults otherwise");
for (const arm of ARMS) {
  if (!existsSync(reportPath(`${arm}-scored`)) || !existsSync(reportPath(`${arm}-shipped-config`))) {
    console.log(`  ${arm}: no scored report`);
    continue;
  }
  const scored = report(`${arm}-scored`) as Report & {
    summary: { score?: number | null; scoreLabel?: string | null };
  };
  const local = report(`${arm}-shipped-config`);
  const s = scored.summary;
  console.log(
    `  ${arm}: ${s.score ?? "—"} / 100 (${s.scoreLabel ?? "—"}), from ${s.totalDiagnosticCount} findings ` +
      `and ${s.errorCount} error${s.errorCount === 1 ? "" : "s"}`
  );
  // The scored run leaves the supply-chain scan on, and that scan grades dependency
  // choice, where the arms differ by design. This line is the evidence of whether it
  // mattered rather than a reassurance.
  const same = s.totalDiagnosticCount === local.summary.totalDiagnosticCount;
  console.log(
    `      supply-chain scan: ${same ? "contributed no findings" : "CHANGED the finding count"} ` +
      `(${local.summary.totalDiagnosticCount} with it off, ${s.totalDiagnosticCount} with it on)`
  );
}
console.log(
  "\n  The score is not a counted row. It is one third party's weighting of its own findings, and the findings " +
    "above are what it is weighting. It is quoted because it is the number `bun doctor` puts on screen."
);
