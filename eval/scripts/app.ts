// What the harness asks of an arm's app tree from outside the sandbox: a snapshot before
// and after a change and the diff between them, whether the tree still typechecks and
// bundles, and the arm's own tests.
//
// No device and no simulator anywhere in here, so all of it is repeatable on the same
// tree.

import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";

import { appOf, type Arm, CHECKS, type Rep, slotOf, TYPECHECKER, WORK, writeAtomic } from "./arms.ts";

type Exec = { env?: Record<string, string | undefined>; timeoutMs?: number };

export const exec = async (cmd: string[], cwd = process.cwd(), { env = process.env, timeoutMs }: Exec = {}) => {
  const proc = Bun.spawn(cmd, { cwd, env, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
  const timer = timeoutMs === undefined ? undefined : setTimeout(() => proc.kill(), timeoutMs);
  const [stdout, stderr] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
  const code = await proc.exited;
  clearTimeout(timer);
  return { code, stdout, stderr };
};

// Build output and installs, never part of a tree being compared or copied.
export const BUILT = new Set(["node_modules", "ios", "android", ".expo", ".git", "dist"]);

export const filesUnder = (root: string, skip: ReadonlySet<string> = BUILT, dir = root, out: string[] = []) => {
  for (const entry of readdirSync(dir)) {
    if (skip.has(entry)) continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) filesUnder(root, skip, path, out);
    else out.push(relative(root, path));
  }
  return out;
};

// ----- snapshots
//
// One git repository per arm build, under WORK/.snapshots: outside every arm root, so
// the builder can neither read nor write it, and the app's own .git is never touched.
// Its work tree is the app. Lockfiles and build output are excluded, so a diff counts
// what a reviewer would read.

const gitIn = (arm: Arm, rep: Rep) => {
  const gitDir = join(WORK, ".snapshots", `${slotOf(arm, rep)}.git`);
  const app = appOf(arm, rep);
  const git = async (...args: string[]) => {
    const result = await exec(
      [
        "git",
        "-c",
        "user.name=eval",
        "-c",
        "user.email=eval@localhost",
        "-c",
        "commit.gpgsign=false",
        "-c",
        "core.hooksPath=/dev/null",
        `--git-dir=${gitDir}`,
        `--work-tree=${app}`,
        ...args,
      ],
      app
    );
    if (result.code !== 0) throw new Error(`git ${args.join(" ")} failed\n${result.stderr}`);
    return result.stdout;
  };
  return { gitDir, git };
};

export const snapshot = async (arm: Arm, rep: Rep, message: string) => {
  const { gitDir, git } = gitIn(arm, rep);
  if (!existsSync(gitDir)) {
    mkdirSync(gitDir, { recursive: true });
    await git("init", "-q");
    writeAtomic(join(gitDir, "info", "exclude"), `${CHECKS.changes.diffExcludes.join("\n")}\n`);
  }
  await git("add", "-A");
  await git("commit", "-q", "--allow-empty", "--no-verify", "-m", message);
  return (await git("rev-parse", "HEAD")).trim();
};

// The files in which the app on disk differs from a snapshot a step recorded. None, unless
// something touched the tree in between, such as a prebuild writing app.json, or a later
// step.
export const driftFrom = async (arm: Arm, rep: Rep, commit: string) => {
  const now = await snapshot(arm, rep, `compared with ${commit}`);
  return (await gitIn(arm, rep).git("diff", "--name-only", commit, now)).split("\n").filter(Boolean);
};

export const diffOf = async (arm: Arm, rep: Rep, from: string, to: string) => {
  const { git } = gitIn(arm, rep);
  const [numstat, patch] = await Promise.all([git("diff", "--numstat", from, to), git("diff", from, to)]);
  // A binary file prints - for both counts: touched, with no lines to count.
  const files = numstat
    .trim()
    .split("\n")
    .filter(Boolean)
    .map(line => {
      const [added = "0", removed = "0", ...path] = line.split("\t");
      return { path: path.join("\t"), added: Number(added) || 0, removed: Number(removed) || 0 };
    });
  return {
    filesTouched: files.length,
    added: files.reduce((sum, f) => sum + f.added, 0),
    removed: files.reduce((sum, f) => sum + f.removed, 0),
    files,
    patch,
  };
};

// ----- build
//
// Every check runs with a TMPDIR of its own, removed after it, so no Metro, Babel or
// Jest cache is shared between arms, reps or mutants, and none outlives the check.

const CHECK_TIMEOUT_MS = 15 * 60_000;

const check = async (cwd: string, command: (tmp: string) => string[]) => {
  const tmp = mkdtempSync(join(tmpdir(), "check-"));
  try {
    const env = { ...process.env, CI: "1", EXPO_NO_TELEMETRY: "1", TMPDIR: tmp };
    const result = await exec(command(tmp), cwd, { env, timeoutMs: CHECK_TIMEOUT_MS });
    const tail = `${result.stdout}\n${result.stderr}`.trim().split("\n").slice(-20).join("\n");
    return { ok: result.code === 0, tail };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
};

const bin = (app: string, name: string) => join(app, "node_modules", ".bin", name);

export const typecheck = async (arm: Arm, app: string) => ({
  ...(await check(app, () => [bin(app, TYPECHECKER[arm]), "--noEmit"])),
  checker: TYPECHECKER[arm],
});

const bundle = (app: string) =>
  check(app, tmp => [
    bin(app, "expo"),
    "export",
    "--platform",
    "ios",
    "--output-dir",
    join(tmp, "dist"),
    "--source-maps",
    "false",
    "--clear",
  ]);

// The arm's own type checker, and a Metro bundle for iOS with a cleared cache. The two
// are independent, so they run at once.
export const buildCheck = async (arm: Arm, app: string) => {
  const [types, bundled] = await Promise.all([typecheck(arm, app), bundle(app)]);
  return { typecheck: types, bundle: bundled };
};

// ----- the arm's own tests

export const isTestFile = (path: string) =>
  /\.(test|spec)\.[jt]sx?$/.test(path) || path.split("/").includes("__tests__");

// scripts.test when the arm defines one, else bun test when the tree holds a test
// file, else nothing: an arm with no tests catches nothing.
export const testCommandOf = (app: string) => {
  const scripts = (JSON.parse(readFileSync(join(app, "package.json"), "utf8")) as { scripts?: Record<string, string> })
    .scripts;
  if (scripts?.test !== undefined) return ["bun", "run", "test"];
  return filesUnder(app).some(isTestFile) ? ["bun", "test"] : null;
};

export const runTests = (app: string, command: string[]) => check(app, () => command);

// A source tree copied beside an installed one's node_modules, so imports, tsconfig
// paths and test setup resolve exactly as they do in place.
export const copyApp = (source: string, installed: string) => {
  const dir = mkdtempSync(join(tmpdir(), "app-"));
  cpSync(source, dir, { recursive: true, filter: path => !BUILT.has(relative(source, path).split("/")[0] ?? "") });
  symlinkSync(join(installed, "node_modules"), join(dir, "node_modules"));
  return dir;
};
