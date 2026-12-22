const hasTests = [...new Bun.Glob("{src,scripts}/**/*.{test,spec}.{ts,tsx}").scanSync(".")].length > 0;

const STEPS = [
  { name: "lint", cmd: ["oxlint", "--type-aware"] },
  { name: "format", cmd: ["oxfmt", "--check"] },
  { name: "types", cmd: ["tsrs", "--noEmit"] },
  ...(hasTests ? [{ name: "tests", cmd: ["bun", "test", "src/", "scripts/"] }] : []),
  { name: "config", cmd: ["expo", "config", "--type", "prebuild"] },
  { name: "patches", cmd: ["bun", "run", "scripts/check-patches.ts"] },
  { name: "docs", cmd: ["bun", "run", "scripts/check-docs.ts"] },
  { name: "legend", cmd: ["legend-doctor", "src", "--actionable", "--fail-on", "change"] },
  {
    name: "compiler",
    cmd: ["react-compiler-marker", "src", "--babel-plugin-path", "node_modules/babel-plugin-react-compiler"],
  },
] as const;

const requested = process.argv.slice(2);

const missing = requested.filter(name => !STEPS.some(step => step.name === name));
if (missing.length > 0) {
  console.error(`verify: no such step: ${missing.join(", ")}. Steps: ${STEPS.map(step => step.name).join(", ")}`);
  process.exit(1);
}

const selected = requested.length === 0 ? STEPS : STEPS.filter(step => requested.includes(step.name));

const took = (ms: number) => (ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(1)}s`);
const column = Math.max(...selected.map(step => step.name.length));

const failures: { name: string; output: string }[] = [];
const startedAll = performance.now();

const running = selected.map(async ({ name, cmd }) => {
  const started = performance.now();
  const proc = Bun.spawn(["bunx", ...cmd], {
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env, TSRS_FAST: "1" },
  });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { name, exitCode, stdout, stderr, elapsed: took(performance.now() - started) };
});

for (const { name, exitCode, stdout, stderr, elapsed } of await Promise.all(running)) {
  console.log(`${exitCode === 0 ? "✓" : "✗"} ${name.padEnd(column)}  ${elapsed.padStart(6)}`);
  if (exitCode !== 0) failures.push({ name, output: [stdout, stderr].filter(Boolean).join("\n").trim() });
}

const total = took(performance.now() - startedAll);

if (failures.length === 0) {
  console.log(`\nverify: ok (${selected.length} checks in ${total})`);
  process.exit(0);
}

for (const failure of failures) {
  console.error(`\n─── ${failure.name} ─── rerun this check alone: bun verify ${failure.name}\n${failure.output}`);
}
console.error(`\nverify: ${failures.length} of ${selected.length} checks failed in ${total}.`);
process.exit(1);
