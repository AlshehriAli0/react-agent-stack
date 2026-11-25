// Builds the three fixtures, each arm's app in ~/ashstack-react-agent-eval/<arm>/app,
// and the referee lint install beside them. probe.ts then checks the trees against
// layers.ts.
//
//   bun run eval/scripts/fixtures.ts
//   bun run eval/scripts/fixtures.ts --arm=stack     # one arm only
//
//   bare   create-expo-app, as produced
//   stack  the same, plus the stack layer from layers.ts
//   full   the local CLI, the way `bun run playground` runs it

import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { CREATE_EXPO_APP, EXPO_TEMPLATE, STACK_PACKAGES } from "../../packages/create-react-agent/scaffold.ts";
import { APP_NAME, appOf, ARMS, type Arm, armRoot, isArm, ROOT } from "./arms.ts";
import { STACK_PATHS, stackBunfig, TEMPLATE, withStackBlocks } from "./layers.ts";
import { ensureReferee } from "./referee.ts";

// The operator's ~/.bunfig.toml sets minimumReleaseAge, which blocks packages Expo's
// own SDK template pins. Passed inline rather than written into a fixture; full gets
// the same through the CLI's --allow-recent-packages.
const AGE = ["--minimum-release-age", "0"];

const run = async (cmd: string[], cwd: string) => {
  const proc = Bun.spawn(cmd, { cwd, stdout: "pipe", stderr: "pipe", stdin: "ignore" });
  const [stdout, stderr] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
  if ((await proc.exited) !== 0) throw new Error(`${cmd.join(" ")} failed in ${cwd}\n${stdout}\n${stderr}`);
  return stdout;
};

// Expo's own AGENTS.md and demo app are part of what create-expo-app gives you, so
// no --no-agents-md.
const createExpoApp = (arm: Arm) =>
  run(["bunx", CREATE_EXPO_APP, APP_NAME, "--template", EXPO_TEMPLATE, "--no-install", "--yes"], armRoot(arm));

// create-expo-app commits before anything is installed, and the scaffold amends its
// own commit, so every arm starts on one clean commit.
const commitFixture = async (dir: string) => {
  await run(["git", "add", "-A"], dir);
  await run(["git", "commit", "--amend", "--no-edit", "--no-verify", "--allow-empty"], dir);
};

// The scaffold's order: package.json blocks, patches and the linker before the first
// install, because bun applies patchedDependencies while installing; then `expo
// install`, which registers config plugins into app.json; then the config files.
const addStackLayer = async (dir: string) => {
  const expoPackage = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as Record<string, unknown>;
  writeFileSync(join(dir, "package.json"), `${JSON.stringify(withStackBlocks(expoPackage), null, 2)}\n`);
  cpSync(join(TEMPLATE, "patches"), join(dir, "patches"), { recursive: true });
  const bunfig = stackBunfig();
  writeFileSync(join(dir, "bunfig.toml"), bunfig);
  await run(["bun", "install", ...AGE], dir);
  // `expo install` shells out to bun and takes no flags for it, so the opt-in rides in
  // bunfig.toml for this one command, as the scaffold does it.
  writeFileSync(join(dir, "bunfig.toml"), `${bunfig}minimumReleaseAge = 0\n`);
  try {
    await run(["bunx", "expo", "install", ...STACK_PACKAGES], dir);
  } finally {
    writeFileSync(join(dir, "bunfig.toml"), bunfig);
  }
  for (const path of STACK_PATHS) cpSync(join(TEMPLATE, path), join(dir, path), { recursive: true });
};

const BUILD: Record<Arm, (arm: Arm) => Promise<unknown>> = {
  bare: async arm => {
    await createExpoApp(arm);
    await run(["bun", "install", ...AGE], appOf(arm));
    await commitFixture(appOf(arm));
  },
  stack: async arm => {
    await createExpoApp(arm);
    await addStackLayer(appOf(arm));
    await commitFixture(appOf(arm));
  },
  full: arm =>
    run(
      ["bun", "run", join(ROOT, "packages/create-react-agent/index.ts"), APP_NAME, "--allow-recent-packages"],
      armRoot(arm)
    ),
};

const timed = async (arm: Arm) => {
  rmSync(appOf(arm), { recursive: true, force: true });
  mkdirSync(armRoot(arm), { recursive: true });
  const started = Date.now();
  await BUILD[arm](arm);
  return `${arm} ${Math.round((Date.now() - started) / 1000)}s`;
};

const problemsOf = (arm: Arm) => {
  const status = Bun.spawnSync(["git", "status", "--porcelain"], { cwd: appOf(arm), stdout: "pipe" });
  return [
    ...(existsSync(join(appOf(arm), "node_modules")) ? [] : [`${arm}: not installed`]),
    ...(status.exitCode === 0 && status.stdout.toString().trim() === "" ? [] : [`${arm}: not on a clean commit`]),
  ];
};

const only = process.argv.find(a => a.startsWith("--arm="))?.slice("--arm=".length);
if (only !== undefined && !isArm(only)) throw new Error(`--arm must be one of ${ARMS.join(", ")}`);
const arms = only === undefined ? ARMS : [only];

const started = Date.now();
// The builds share nothing but bun's cache.
const times = await Promise.all(arms.map(timed));
ensureReferee();
const problems = arms.flatMap(problemsOf);
for (const problem of problems) console.error(problem);
console.log(`timings: ${times.join(", ")}; wall clock ${Math.round((Date.now() - started) / 1000)}s`);
if (problems.length > 0) process.exit(1);
console.log(`fixtures: ok (expo ${EXPO_TEMPLATE}, ${arms.join(", ")}); run probe.ts to check the layers`);
