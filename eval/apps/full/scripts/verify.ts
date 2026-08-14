// The gate. Runs on every turn end via the Stop hook, and by hand as `bun verify`.
//
// A shell chain would be shorter, but this exists for three reasons a chain
// cannot give: output is suppressed on success (the gate's output goes to an
// agent, so noise costs context), failures are reported together instead of
// stopping at the first, and it behaves the same on Windows, where `> /dev/null`
// does not.

// `bun test` exits 1 when its filter matches nothing, and a project with no tests
// yet is the normal state of a new one. Without this the gate would block every
// turn from the first, which teaches the agent that the gate is noise.
const hasTests = [...new Bun.Glob("src/**/*.{test,spec}.{ts,tsx}").scanSync(".")].length > 0;

const STEPS = [
  { name: "lint", cmd: ["oxlint", "--type-aware"] },
  { name: "format", cmd: ["oxfmt", "--check"] },
  { name: "types", cmd: ["tsc", "--noEmit", "--incremental", "false"] },
  ...(hasTests ? [{ name: "tests", cmd: ["bun", "test", "src/"] }] : []),
  // Catches a broken app.config.ts or an unresolvable config plugin, which lint
  // and tsc cannot see. Hermetic: reads the config, writes nothing.
  { name: "config", cmd: ["expo", "config", "--type", "prebuild"] },
  // A pointer to nothing is the one way the doc set fails silently.
  { name: "docs", cmd: ["bun", "run", "scripts/check-docs.ts"] },
  // React Compiler bails silently and per component. This is the only check that
  // sees it, and it catches every bailout shape rather than a known list.
  {
    name: "compiler",
    cmd: ["react-compiler-marker", "src", "--babel-plugin-path", "node_modules/babel-plugin-react-compiler"],
  },
] as const;

// Named steps run just those, which is what the package.json scripts use. That
// keeps a command and its flags written down once: `bun types:check` and the
// gate's own types step cannot drift apart, because they are the same row.
const requested = process.argv.slice(2);
const selected = requested.length === 0 ? STEPS : STEPS.filter(step => requested.includes(step.name));

const missing = requested.filter(name => !STEPS.some(step => step.name === name));
if (missing.length > 0) {
  console.error(`verify: no such step: ${missing.join(", ")}. Steps: ${STEPS.map(step => step.name).join(", ")}`);
  process.exit(1);
}

const failures: { name: string; output: string }[] = [];

for (const step of selected) {
  const proc = Bun.spawnSync(["bunx", ...step.cmd], { stdout: "pipe", stderr: "pipe" });
  if (proc.exitCode === 0) continue;
  const output = [proc.stdout.toString(), proc.stderr.toString()].filter(Boolean).join("\n").trim();
  failures.push({ name: step.name, output });
}

if (failures.length === 0) {
  console.log(`verify: ok (${selected.length} checks)`);
  process.exit(0);
}

for (const failure of failures) {
  console.error(`\n─── ${failure.name} ───\n${failure.output}`);
}
console.error(`\nverify: ${failures.length} of ${selected.length} checks failed.`);
process.exit(1);
