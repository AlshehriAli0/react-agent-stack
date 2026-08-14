// Builds the two fixtures in ~/react-agent-stack-eval/, outside this repository.
//
//   bun run eval/scripts/fixtures.ts
//
// A fixture is the starting state of an arm and nothing more: no build has run in
// it. A script rather than prose in the README, so that bare cannot drift onto a
// different SDK from full and the starting state of a run is reproducible.

import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "..", "..");
const HOME = process.env.HOME ?? "";
const WORK = join(HOME, "react-agent-stack-eval");

// Read from the scaffold rather than repeated here, so bare cannot silently end
// up on a different SDK from full.
const EXPO_TEMPLATE = /EXPO_TEMPLATE = "([^"]+)"/.exec(
  readFileSync(join(ROOT, "packages/create-react-agent-stack/scaffold.ts"), "utf8"),
)?.[1];

if (EXPO_TEMPLATE === undefined) throw new Error("could not read EXPO_TEMPLATE from scaffold.ts");

// The operator's ~/.bunfig.toml sets minimumReleaseAge, which blocks packages
// Expo's own SDK 57 template pins. Passed inline to each install rather than
// written into a fixture, so no fixture differs from what its scaffold produces.
// full gets the same thing through the CLI's own --allow-recent-packages.
const AGE = ["--minimum-release-age", "0"];

const run = async (cmd: string[], cwd: string) => {
  const proc = Bun.spawn(cmd, { cwd, stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
  if ((await proc.exited) !== 0) throw new Error(`${cmd.join(" ")} failed in ${cwd}\n${stdout}\n${stderr}`);
  return stdout;
};

const buildFull = async () => {
  const dir = join(WORK, "full");
  rmSync(dir, { recursive: true, force: true });
  console.log("full — scaffolding");
  await run(
    ["bun", "run", join(ROOT, "packages/create-react-agent-stack/index.ts"), "full", "--allow-recent-packages"],
    WORK,
  );
  console.log("full — done");
};

const buildBare = async () => {
  const dir = join(WORK, "bare");
  rmSync(dir, { recursive: true, force: true });
  console.log("bare — scaffolding");
  // No --no-agents-md. Expo's own AGENTS.md, CLAUDE.md and demo app are part of
  // what a plain create-expo-app gives you, and that is the arm.
  await run(["bunx", "create-expo-app@latest", "bare", "--template", EXPO_TEMPLATE, "--no-install", "--yes"], WORK);
  await run(["bun", "install", ...AGE], dir);
  console.log("bare — done");
};

const assertFixtures = () => {
  const problems: string[] = [];
  const has = (arm: string, path: string) => existsSync(join(WORK, arm, path));

  if (!has("full", "docs/index.md")) problems.push("full: docs/index.md missing, so there is no router to measure");
  if (!has("full", "tooling")) problems.push("full: tooling/ missing, which is where the rules live");
  if (!has("full", ".claude/skills")) problems.push("full: .claude/skills missing");
  if (!has("bare", "AGENTS.md")) problems.push("bare: Expo's AGENTS.md missing");
  if (has("bare", "docs")) problems.push("bare: has a docs/ directory, so it is not a plain create-expo-app");
  for (const arm of ["full", "bare"]) {
    if (!has(arm, "node_modules")) problems.push(`${arm}: not installed`);
  }

  if (problems.length > 0) {
    for (const problem of problems) console.error(problem);
    process.exit(1);
  }
  console.log(`fixtures: ok (expo ${EXPO_TEMPLATE})`);
};

mkdirSync(WORK, { recursive: true });
await buildFull();
await buildBare();
assertFixtures();
