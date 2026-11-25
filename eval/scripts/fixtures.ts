// Builds the three fixtures in ~/ashstack-react-agent-eval/, outside this repository,
// and the referee lint install beside them.
//
//   bun run eval/scripts/fixtures.ts
//   bun run eval/scripts/fixtures.ts --arm=stack     # one arm only
//
// A fixture is the starting state of an arm and nothing more: no build has run in it.
// A script rather than prose in the README, so that bare and stack cannot drift onto
// a different SDK or different library versions from full, and the starting state of
// a run is reproducible.
//
//   bare   create-expo-app, as produced
//   stack  the same, plus the stack layer from layers.ts
//   full   the local CLI, the way `bun run playground` runs it

import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { CREATE_EXPO_APP, EXPO_TEMPLATE } from "../../packages/create-react-agent/scaffold.ts";
import { ARMS, type Arm, isArm, WORK } from "./arms.ts";
import {
  ROOT,
  STACK_DIRS,
  STACK_FILES,
  STACK_PACKAGES,
  stackBunfig,
  TEMPLATE,
  templatePackage,
  withStackBlocks,
} from "./layers.ts";
import { ensureReferee } from "./referee.ts";

// The operator's ~/.bunfig.toml sets minimumReleaseAge, which blocks packages Expo's
// own SDK template pins. Passed inline to each install rather than written into a
// fixture, so no fixture differs from what its recipe produces. full gets the same
// thing through the CLI's own --allow-recent-packages.
const AGE = ["--minimum-release-age", "0"];

const run = async (cmd: string[], cwd: string) => {
  const proc = Bun.spawn(cmd, { cwd, stdout: "pipe", stderr: "pipe", stdin: "ignore" });
  const [stdout, stderr] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
  if ((await proc.exited) !== 0) throw new Error(`${cmd.join(" ")} failed in ${cwd}\n${stdout}\n${stderr}`);
  return stdout;
};

// create-expo-app commits its template before anything is installed, so without this
// bare starts with an untracked bun.lock and stack with its whole layer as pending
// changes, while full starts clean because the scaffold amends. Every arm starts on
// one clean commit; no file's content changes.
const commitFixture = async (dir: string) => {
  await run(["git", "add", "-A"], dir);
  await run(["git", "commit", "--amend", "--no-edit", "--no-verify", "--allow-empty"], dir);
};

const createExpoApp = async (arm: Arm) => {
  // No --no-agents-md. Expo's own AGENTS.md, CLAUDE.md and demo app are part of what
  // a plain create-expo-app gives you, and that is the arm.
  await run(["bunx", CREATE_EXPO_APP, arm, "--template", EXPO_TEMPLATE, "--no-install", "--yes"], WORK);
};

const buildBare = async () => {
  await createExpoApp("bare");
  const dir = join(WORK, "bare");
  await run(["bun", "install", ...AGE], dir);
  await commitFixture(dir);
};

// The same order the scaffold uses: package.json blocks, patches and the linker
// before the install, because bun applies patchedDependencies while installing and an
// install under a different linker from every later one breaks in metro; then
// `expo install`, which registers config plugins into app.json; then the config files.
const buildStack = async () => {
  await createExpoApp("stack");
  const dir = join(WORK, "stack");

  const expoPackage = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as Record<string, unknown>;
  writeFileSync(
    join(dir, "package.json"),
    `${JSON.stringify(withStackBlocks(expoPackage, templatePackage()), null, 2)}\n`
  );
  for (const entry of STACK_DIRS) cpSync(join(TEMPLATE, entry), join(dir, entry), { recursive: true });
  const bunfig = stackBunfig();
  writeFileSync(join(dir, "bunfig.toml"), bunfig);

  await run(["bun", "install", ...AGE], dir);

  // `expo install` shells out to bun and takes no flags for it, so the release-age
  // opt-in rides in bunfig.toml for this one command, as the scaffold does it, and
  // the arm's own bunfig is put back whatever happens.
  writeFileSync(join(dir, "bunfig.toml"), `${bunfig}minimumReleaseAge = 0\n`);
  try {
    await run(["bunx", "expo", "install", ...STACK_PACKAGES], dir);
  } finally {
    writeFileSync(join(dir, "bunfig.toml"), bunfig);
  }

  for (const file of STACK_FILES) cpSync(join(TEMPLATE, file), join(dir, file));
  await commitFixture(dir);
};

const buildFull = async () => {
  await run(
    ["bun", "run", join(ROOT, "packages/create-react-agent/index.ts"), "full", "--allow-recent-packages"],
    WORK
  );
};

const BUILD: Record<Arm, () => Promise<void>> = { bare: buildBare, stack: buildStack, full: buildFull };

const timed = async (arm: Arm) => {
  rmSync(join(WORK, arm), { recursive: true, force: true });
  const started = Date.now();
  console.log(`${arm} — building`);
  await BUILD[arm]();
  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(`${arm} — done in ${seconds}s`);
  return { arm, seconds };
};

const clean = (arm: Arm) => {
  const proc = Bun.spawnSync(["git", "status", "--porcelain"], { cwd: join(WORK, arm), stdout: "pipe" });
  return proc.exitCode === 0 && proc.stdout.toString().trim() === "";
};

const assertFixtures = (arms: readonly Arm[]) => {
  const problems: string[] = [];
  const has = (arm: Arm, path: string) => existsSync(join(WORK, arm, path));
  const same = (arm: Arm, file: string) =>
    has(arm, file) && readFileSync(join(WORK, arm, file), "utf8") === readFileSync(join(TEMPLATE, file), "utf8");

  for (const arm of arms) {
    if (!has(arm, "node_modules")) problems.push(`${arm}: not installed`);
    if (!clean(arm)) problems.push(`${arm}: does not start on a clean commit`);
  }
  if (arms.includes("full")) {
    if (!has("full", "agent-docs/index.md"))
      problems.push("full: agent-docs/index.md missing, so no router to measure");
    if (!has("full", "oxlint.config.mts")) problems.push("full: oxlint.config.mts missing");
    if (!has("full", "node_modules/@ashstack/lint")) problems.push("full: @ashstack/lint missing");
    if (!has("full", ".codex/hooks.json")) problems.push("full: .codex/hooks.json missing, so Codex runs no gate");
    if (!has("full", ".agents/skills")) problems.push("full: .agents/skills missing");
  }
  for (const arm of arms.filter(a => a !== "full")) {
    if (!has(arm, "AGENTS.md")) problems.push(`${arm}: Expo's AGENTS.md missing`);
    if (has(arm, "agent-docs")) problems.push(`${arm}: has agent-docs/, so it carries the opinion layer`);
    if (has(arm, ".codex")) problems.push(`${arm}: has .codex/, so it carries the opinion layer`);
  }
  if (arms.includes("stack")) {
    for (const file of STACK_FILES) if (!same("stack", file)) problems.push(`stack: ${file} is not template's`);
    if (!has("stack", "node_modules/react-native-unistyles")) problems.push("stack: the stack packages are missing");
  }

  if (problems.length > 0) {
    for (const problem of problems) console.error(problem);
    process.exit(1);
  }
  console.log(`fixtures: ok (expo ${EXPO_TEMPLATE}, ${arms.join(", ")})`);
};

const only = process.argv.find(a => a.startsWith("--arm="))?.slice("--arm=".length);
if (only !== undefined && !isArm(only)) throw new Error(`--arm must be one of ${ARMS.join(", ")}`);
const arms = only === undefined ? ARMS : ([only] as const);

mkdirSync(WORK, { recursive: true });
const started = Date.now();
// The three builds share nothing but bun's cache, so they run at once.
const times = await Promise.all(arms.map(timed));
ensureReferee();
assertFixtures(arms);
console.log(
  `timings: ${times.map(t => `${t.arm} ${t.seconds}s`).join(", ")}; ` +
    `wall clock ${Math.round((Date.now() - started) / 1000)}s`
);
