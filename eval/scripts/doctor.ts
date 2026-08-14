// Reads the react-doctor reports and splits every finding by who wrote the file.
//
//   bun run eval/scripts/doctor.ts
//
// The split exists because the raw totals are not comparable, and the reason is
// structural rather than anybody's fault. react-doctor scans a whole source tree.
// bare's tree is almost entirely agent-written, because create-expo-app's demo app
// was replaced. full's tree is the agent's code sitting on top of a request layer,
// a theme, primitives and a shipped example folder that the scaffold provides and
// the agent never opened. Charging full for findings in files it did not write
// measures the scaffold's example code, not the code the request produced.
//
// So both numbers are printed: every finding, and the findings in files that arm's
// transcripts actually created or edited. The second is the comparable one and the
// first is what someone running the tool on the repo would see.
//
// The rule is mechanical and identical for both arms: a file counts as the agent's
// if a Write or an Edit call in that arm's transcripts names it. Nothing here
// decides what "the scaffold's fault" means by hand.

import { readFileSync } from "node:fs";
import { join, relative } from "node:path";

const RUNS = join(import.meta.dir, "..", "runs");
const ARMS = ["full", "bare"] as const;
type Arm = (typeof ARMS)[number];

type Row = {
  type?: string;
  message?: { content?: { type?: string; name?: string; input?: Record<string, unknown> }[] };
};

// Every file this arm's agent wrote or edited, across every turn it ran.
const authored = (arm: Arm) => {
  const out = new Set<string>();
  const meta = JSON.parse(readFileSync(join(RUNS, `${arm}.meta.json`), "utf8")) as { workspace: string };
  const root = meta.workspace;

  for (const turn of ["", "-two", "-chores"]) {
    let text: string;
    try {
      text = readFileSync(join(RUNS, `${arm}${turn}.jsonl`), "utf8");
    } catch {
      continue;
    }
    for (const line of text.split("\n")) {
      if (line === "") continue;
      let row: Row;
      try {
        row = JSON.parse(line) as Row;
      } catch {
        continue;
      }
      if (row.type !== "assistant") continue;
      for (const part of row.message?.content ?? []) {
        if (part.type !== "tool_use") continue;
        if (part.name !== "Write" && part.name !== "Edit") continue;
        const path = String(part.input?.file_path ?? "");
        if (path.startsWith(`${root}/`)) out.add(relative(root, path));
      }
    }
  }
  return { root, files: out };
};

type Diagnostic = { filePath?: string; file?: string; severity?: string; message?: string; ruleId?: string };
type Report = {
  summary: { errorCount: number; warningCount: number; totalDiagnosticCount: number };
  diagnostics?: Diagnostic[];
};

const report = (name: string) => JSON.parse(readFileSync(join(RUNS, "doctor", `${name}.json`), "utf8")) as Report;

// The rule id is not always at the top level of a diagnostic, so the first line of
// the message stands in for it when it is missing. Grouping is for reading, not
// for a number.
const labelOf = (d: Diagnostic) => d.ruleId ?? (d.message ?? "?").split(/[.:]/)[0]?.slice(0, 64) ?? "?";

const pathOf = (d: Diagnostic, root: string) => {
  const raw = d.filePath ?? d.file ?? "";
  return raw.startsWith(root) ? relative(root, raw) : raw.replace(/^\.\//, "");
};

// Both configurations, on both arms, because they answer different questions and
// neither is a substitute for the other.
//
// `shipped` is the scaffold's own doctor.config.jsonc, and it is the primary
// comparison: it is tailored to this stack, and several of its exemptions are React
// Native facts rather than opinions, such as Legend List measuring rows itself.
// Using it on bare is defensible for one specific reason: it turns 14 rules and
// dead-code detection OFF and turns nothing on, so it can only remove findings from
// either arm and can never manufacture one against the arm that did not choose it.
// Where it silences a rule that matters, the rule is covered elsewhere; manual
// memoisation is exempted here because oxlint gates it at error, and it has a
// counted row of its own.
//
// `defaults` is a third party's untailored standard that neither arm chose. It is
// kept because a config written by the author of one arm is worth checking against
// one written by nobody here.
const CONFIGS = [
  { key: "shipped-config", label: "the scaffold's shipped doctor.config.jsonc, applied to both arms" },
  { key: "defaults", label: "react-doctor's own defaults, chosen by neither arm" },
] as const;

console.log("react-doctor 0.9.2, supply-chain scan off, no telemetry. Same version and flags for both arms.\n");

for (const config of CONFIGS) {
  console.log(`##### ${config.label}`);
  for (const arm of ARMS) {
    const { root, files } = authored(arm);
    const r = report(`${arm}-${config.key}`);
    const diags = r.diagnostics ?? [];
    const mine = diags.filter(d => files.has(pathOf(d, root)));
    const theirs = diags.filter(d => !files.has(pathOf(d, root)));

    console.log(
      `  ${arm}: ${r.summary.totalDiagnosticCount} findings ` +
        `(${r.summary.errorCount} error, ${r.summary.warningCount} warning), ` +
        `${mine.length} in the ${files.size} files its agent wrote, ${theirs.length} in files it never touched`,
    );
    for (const d of mine) console.log(`      wrote it   ${d.severity ?? "?"}  ${pathOf(d, root)}  ${labelOf(d)}`);
    for (const d of theirs) console.log(`      inherited  ${d.severity ?? "?"}  ${pathOf(d, root)}  ${labelOf(d)}`);
  }
  console.log();
}

// The score out of 100, which is what `bun doctor` prints. It comes from
// react-doctor's score API rather than being computed locally, so producing it
// uploads to a third party. Run on Ali's instruction, with the scaffold's config on
// both arms and every other flag left at its default, so the number is the one that
// command actually shows.
console.log("##### score out of 100, the scaffold's config on both arms, react-doctor's own defaults otherwise");
for (const arm of ARMS) {
  const scored = report(`${arm}-scored`) as Report & {
    summary: { score?: number | null; scoreLabel?: string | null };
  };
  const local = report(`${arm}-shipped-config`);
  const s = scored.summary;
  console.log(
    `  ${arm}: ${s.score ?? "—"} / 100 (${s.scoreLabel ?? "—"}), from ${s.totalDiagnosticCount} findings ` +
      `and ${s.errorCount} error${s.errorCount === 1 ? "" : "s"}`,
  );
  // The scored run leaves the supply-chain scan on, and that scan grades dependency
  // choice, where the arms differ by design. It turns out not to matter, and this
  // line is the evidence rather than a reassurance: the finding count is identical
  // with the scan on and off, so it contributed nothing to either arm's score.
  const same = s.totalDiagnosticCount === local.summary.totalDiagnosticCount;
  console.log(
    `      supply-chain scan: ${same ? "contributed no findings" : "CHANGED the finding count"} ` +
      `(${local.summary.totalDiagnosticCount} with it off, ${s.totalDiagnosticCount} with it on)`,
  );
}
console.log(
  "\n  The score is not a counted row. It is one third party's weighting of its own findings, and the findings " +
    "above are what it is weighting. It is quoted because it is the number `bun doctor` puts on screen.",
);
