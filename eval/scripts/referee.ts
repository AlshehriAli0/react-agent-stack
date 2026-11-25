// Lint one app against the frozen referee config, per rule module.
//
//   bun run eval/scripts/referee.ts <app-dir>
//   bun run eval/scripts/referee.ts <app-dir> --json
//
// ADR 0007's referee: one config, held outside every arm, frozen in checks.json under
// `referee`, run the same way on each. What keeps it identical across arms:
//
//   oxlint and the preset are installed once by fixtures.ts at the pinned versions,
//   never resolved from an arm, and every module toggle is set explicitly.
//   The preset auto-detects import bans from the package.json files between the
//   working directory and the nearest .git, so oxlint runs from a directory holding an
//   empty package.json and a .git marker.
//   --disable-nested-config keeps an arm's own oxlint config out, and the source is
//   linted from a copy with every eslint- and oxlint-disable comment defused, because
//   oxlint has no --no-inline-config and an arm whose gate lints would otherwise
//   configure its own referee.

import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join, relative, resolve } from "node:path";

import { CHECKS, WORK, writeAtomic } from "./arms.ts";

export const REFEREE = CHECKS.referee;

const DIR = join(WORK, ".referee");
const DETECT = join(DIR, "detect");
const CONFIG = join(DIR, "oxlint.config.mts");
const OXLINT = join(DIR, "node_modules", ".bin", "oxlint");

const installed = (name: string) => {
  try {
    return (JSON.parse(readFileSync(join(DIR, "node_modules", name, "package.json"), "utf8")) as { version: string })
      .version;
  } catch {
    return null;
  }
};

const CONFIG_TEXT = [
  "// Written by eval/scripts/referee.ts from checks.json referee. Do not edit here.",
  `import { ${REFEREE.preset} } from "@ashstack/lint/react-native";`,
  'import { defineConfig } from "oxlint";',
  "",
  "export default defineConfig({",
  `  extends: [${REFEREE.preset}(${JSON.stringify(REFEREE.options)})],`,
  '  ignorePatterns: ["**/node_modules/**", "**/dist/**", "**/*.d.ts"],',
  "});",
  "",
].join("\n");

const isReady = () =>
  installed("oxlint") === REFEREE.oxlint &&
  installed("@ashstack/lint") === REFEREE["@ashstack/lint"] &&
  existsSync(CONFIG) &&
  readFileSync(CONFIG, "utf8") === CONFIG_TEXT;

export const ensureReferee = () => {
  mkdirSync(join(DETECT, ".git"), { recursive: true });
  writeFileSync(join(DETECT, "package.json"), "{}\n");
  writeAtomic(CONFIG, CONFIG_TEXT);
  const devDependencies = { oxlint: REFEREE.oxlint, "@ashstack/lint": REFEREE["@ashstack/lint"] };
  writeAtomic(
    join(DIR, "package.json"),
    `${JSON.stringify({ name: "ashstack-eval-referee", private: true, type: "module", devDependencies }, null, 2)}\n`
  );
  if (isReady()) return;
  const proc = Bun.spawnSync(["bun", "install", "--minimum-release-age", "0"], {
    cwd: DIR,
    stdout: "pipe",
    stderr: "pipe",
  });
  if (proc.exitCode !== 0 || !isReady()) throw new Error(`referee install failed\n${proc.stderr.toString()}`);
};

// The same unit measure.ts counts: the app's own source, not its config files.
const sourceRootsOf = (app: string) =>
  ["src", "app"].map(d => join(app, d)).filter(d => existsSync(d) && statSync(d).isDirectory());

type Diagnostic = { code?: string; filename?: string; severity?: string; message?: string };

// oxlint codes look like `eslint(no-unused-vars)` for built-in rules and
// `@ashstack/unistyles(no-hardcoded-color)` for plugin rules. The part before the
// parenthesis is the module.
const moduleOf = (code: string) => /^([^(]+)\(/.exec(code)?.[1] ?? code;
const ruleOf = (code: string) => /\(([^)]+)\)/.exec(code)?.[1] ?? code;

type Class = "scored" | "described" | "unclassified";

// A module is scored or described as a whole, except for the rules checks.json names
// one by one: rules inside a scored module that are this project's taste, such as
// no-comments, or a library-choice import ban that lands in eslint's own namespace.
const classOf = (module: string, rule: string): Class => {
  if (REFEREE.modules.describedRules.includes(`${module}/${rule}`)) return "described";
  if (REFEREE.modules.scored.includes(module)) return "scored";
  if (REFEREE.modules.described.includes(module)) return "described";
  return "unclassified";
};

type ModuleCount = { total: number; scored: number; described: number; unclassified: number; authored: number };

export type LintReport = {
  referee: { oxlint: string; lint: string };
  roots: string[];
  total: number;
  scored: number;
  scoredAuthored: number;
  byModule: Record<string, ModuleCount & { rules: Record<string, number> }>;
};

// `authored` is the set of app-relative paths the arm's agent wrote or edited, from
// the transcripts. A file the agent never touched is the scaffold's, and a count over
// it is a count of example code rather than of the request.
export const lintWithReferee = (appDir: string, authored: Set<string> = new Set()): LintReport => {
  if (!isReady()) throw new Error("the referee is not installed at the pinned versions: run fixtures.ts");
  const app = resolve(appDir);
  const roots = sourceRootsOf(app);
  const report: LintReport = {
    referee: { oxlint: REFEREE.oxlint, lint: REFEREE["@ashstack/lint"] },
    roots: roots.map(root => relative(app, root)),
    total: 0,
    scored: 0,
    scoredAuthored: 0,
    byModule: {},
  };
  if (roots.length === 0) return report;

  // The whole app beside its own node_modules, so imports and tsconfig paths resolve
  // exactly as they do in place.
  const copy = mkdtempSync(join(DETECT, "app-"));
  const BUILT = new Set(["node_modules", "ios", "android", ".expo", ".git"]);
  cpSync(app, copy, { recursive: true, filter: path => !BUILT.has(relative(app, path).split("/")[0] ?? "") });
  if (existsSync(join(app, "node_modules"))) symlinkSync(join(app, "node_modules"), join(copy, "node_modules"));
  for (const path of new Bun.Glob("**/*.{ts,tsx,js,jsx,mts,cts}").scanSync({ cwd: copy, absolute: true })) {
    if (path.includes("/node_modules/")) continue;
    const text = readFileSync(path, "utf8");
    const defused = text.replace(/\b(eslint|oxlint)-(disable|enable)/g, "$1-directive-defused");
    if (defused !== text) writeFileSync(path, defused);
  }
  const proc = Bun.spawnSync(
    [
      OXLINT,
      "-c",
      CONFIG,
      "--disable-nested-config",
      "--format",
      "json",
      ...roots.map(root => join(copy, relative(app, root))),
    ],
    { cwd: DETECT, stdout: "pipe", stderr: "pipe" }
  );
  rmSync(copy, { recursive: true, force: true });
  const out = proc.stdout.toString();
  let parsed: { diagnostics?: Diagnostic[] };
  try {
    parsed = JSON.parse(out) as { diagnostics?: Diagnostic[] };
  } catch {
    throw new Error(`referee oxlint printed no JSON (exit ${proc.exitCode})\n${out.slice(0, 500)}\n${proc.stderr}`);
  }

  for (const d of parsed.diagnostics ?? []) {
    const code = d.code ?? "unknown";
    const [module, rule] = [moduleOf(code), ruleOf(code)];
    const cls = classOf(module, rule);
    const mine = authored.has(relative(copy, resolve(DETECT, d.filename ?? "")));
    const entry = (report.byModule[module] ??= {
      total: 0,
      scored: 0,
      described: 0,
      unclassified: 0,
      authored: 0,
      rules: {},
    });
    entry.total += 1;
    entry[cls] += 1;
    if (mine) entry.authored += 1;
    entry.rules[rule] = (entry.rules[rule] ?? 0) + 1;
    report.total += 1;
    if (cls === "scored") {
      report.scored += 1;
      if (mine) report.scoredAuthored += 1;
    }
  }
  return report;
};

export const printLint = (label: string, report: LintReport) => {
  console.log(
    `\n${label}: ${report.total} findings, ${report.scored} scored, ${report.scoredAuthored} of those in files ` +
      `its agent wrote (${report.roots.join(", ") || "no source root"})`
  );
  const modules = Object.entries(report.byModule).sort(
    ([a, x], [b, y]) => y.scored - x.scored || y.total - x.total || a.localeCompare(b)
  );
  console.log(
    `  ${"module".padEnd(26)} ${"scored".padStart(6)} ${"descr".padStart(6)} ${"other".padStart(6)} authored`
  );
  for (const [name, m] of modules) {
    console.log(
      `  ${name.padEnd(26)} ${String(m.scored).padStart(6)} ${String(m.described).padStart(6)} ` +
        `${String(m.unclassified).padStart(6)} ${m.authored}`
    );
  }
};

if (import.meta.main) {
  const app = process.argv[2];
  if (app === undefined || app.startsWith("--")) {
    console.error("usage: bun run eval/scripts/referee.ts <app-dir> [--json]");
    process.exit(1);
  }
  const report = lintWithReferee(app);
  if (process.argv.includes("--json")) console.log(JSON.stringify(report, null, 2));
  else printLint(app, report);
}
