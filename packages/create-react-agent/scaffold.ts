// Creating an Expo app and tailoring it.
//
// The project itself comes from `create-expo-app`, untouched, so a new SDK is
// picked up by bumping one string rather than by re-deriving a project layout we
// would then have to keep in sync with Expo's. This module only does the three
// things that CLI has no hook for: delete the demo screens, lay our tooling over
// the top, and merge the two package.json files.
//
// Every process call goes through the `run` port. Production passes the spawn
// adapter; tests pass one that records the calls, which is the only way the
// ordering constraints below are checkable without a network and a real build.

import { existsSync } from "node:fs";
import { appendFile, cp, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { mergeOverlay, renderPackageJson, type ExpoPackageJson, type Overlay } from "./overlay.ts";
import { version } from "./package.json";

// Pinned, not `latest`. Without a template argument `create-expo-app` follows a
// moving default, so the SDK you get would depend on the day you ran this.
export const EXPO_TEMPLATE = "default@sdk-58";
export const CREATE_EXPO_APP = "create-expo-app@5.0.0";

// Reviewed releases for Expo 58 / React Native 0.88. Expo checks the native
// packages and registers their config plugins; the versions do not float.
// Exported because the eval's stack arm installs exactly this list.
export const STACK_PACKAGES = [
  "react-native-unistyles@3.9.1",
  "react-native-nitro-modules@0.37.2",
  "@legendapp/state@3.0.0-next.2",
  "@legendapp/list@3.10.0",
  "@tanstack/react-query@5.108.9",
  "@tanstack/react-query-persist-client@5.108.9",
  "react-native-mmkv@4.3.2",
  "react-native-nitro-fetch@1.11.0",
  "react-native-plain-text@0.9.5",
  "react-native-turbo-image@1.24.5",
  "react-native-keyboard-controller@1.25.1",
  "react-native-reanimated@4.8.1",
  "react-native-worklets@0.14.2",
  "react-native-gesture-handler@3.5.1",
  "expo-build-properties@58.0.12",
  "expo-dev-client@58.0.23",
  "expo-updates@58.0.24",
];

// Everything the default template ships to demonstrate itself. All of it is
// replaced by ours or by nothing. Exported because the eval's probe counts these
// removals as part of what separates the full arm from the stack arm.
//
// The asset entries matter as much as the code ones: `app.json` references
// icon.png, splash-icon.png, favicon.png, the three android-icon layers and
// expo.icon, so those stay. Everything else under assets/ is artwork for the
// demo screens that have just been deleted.
export const DEMO_PATHS = [
  "src/components",
  "src/hooks",
  "src/constants",
  "src/global.css",
  "src/app/explore.tsx",
  "scripts/reset-project.js",
  "assets/images/react-logo.png",
  "assets/images/react-logo@2x.png",
  "assets/images/react-logo@3x.png",
  "assets/images/expo-badge.png",
  "assets/images/expo-badge-white.png",
  "assets/images/expo-logo.png",
  "assets/images/logo-glow.png",
  "assets/images/tutorial-web.png",
  "assets/images/tabIcons",
  ".vscode",
  "README.md",
  "LICENSE",
];

// Not copied. `node_modules` in the template is a symlink into the playground
// app, present so the template typechecks in an editor, and `bun.lock` belongs to
// that app too. `package.json` is an overlay, already merged into the real one by
// the time this copy runs, and copying it would undo that merge.
const SKIP = new Set(["node_modules", "bun.lock", "package.json"]);

const RECENT_PACKAGES_BUNFIG = '[install]\nlinker = "hoisted"\nminimumReleaseAge = 0\n';

// The output is the message. Anywhere this is logged by something that does not
// know about `.output` — a stack trace, a test runner — "command failed" says
// nothing and the output says everything.
export class CommandFailed extends Error {
  constructor(readonly output: string) {
    super(output);
    this.name = "CommandFailed";
  }
}

export type Runner = (cmd: string[], cwd: string) => Promise<string>;
export type Reporter = <T>(label: string, work: () => Promise<T>) => Promise<T>;

// Output is captured, not inherited, so the spinner has the line to itself. It is
// kept rather than dropped: on failure it is the only thing worth printing.
export const spawnRunner: Runner = async (cmd, cwd) => {
  const proc = Bun.spawn(cmd, { cwd, stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
  const code = await proc.exited;
  if (code !== 0) throw new CommandFailed([stdout, stderr].filter(Boolean).join("\n").trim());
  return [stdout, stderr].join("\n");
};

export interface ScaffoldOptions {
  name: string;
  target: string;
  templateDir: string;
  allowRecentPackages: boolean;
  run?: Runner;
  report?: Reporter;
}

// `expo install` shells out to bun itself and takes no say in its flags, so a
// config file is the only way to carry the opt-in through it. Owning both halves
// here is the point: written and restored in one operation, so the override
// cannot outlive the command that needed it, on any path out.
const withRecentPackagesAllowed = async <T>(
  enabled: boolean,
  target: string,
  templateDir: string,
  work: () => Promise<T>
): Promise<T> => {
  if (!enabled) return work();

  const bunfig = join(target, "bunfig.toml");
  await writeFile(bunfig, RECENT_PACKAGES_BUNFIG);
  try {
    return await work();
  } finally {
    await cp(join(templateDir, "bunfig.toml"), bunfig);
  }
};

const passthrough: Reporter = (_label, work) => work();

// Exhaustive on purpose. A copy that half-worked produces a project that runs and
// looks like ours while most of it is still Expo's demo, and every previous
// version of this check tested one file and missed exactly that.
const assertTemplateApplied = async (target: string, templateDir: string, entries: string[]) => {
  const missing = entries.filter(entry => !existsSync(join(target, entry)));
  if (missing.length > 0) {
    throw new CommandFailed(`The template did not land. Missing from the new project: ${missing.join(", ")}`);
  }

  // Only the demo paths we do not replace. `src/components` and `src/hooks` are
  // deleted as Expo's and then recreated as ours, so their presence here proves
  // the copy worked rather than that the delete failed.
  const leftovers = DEMO_PATHS.filter(path => !existsSync(join(templateDir, path)) && existsSync(join(target, path)));
  if (leftovers.length > 0) {
    throw new CommandFailed(`Expo's demo files survived: ${leftovers.join(", ")}`);
  }

  // Presence is not enough: `fs.cp` with a filter once landed every new file
  // while silently refusing to overwrite the colliding ones, so this reads a file
  // that exists in both and checks whose version won.
  const tsconfig = await Bun.file(join(target, "tsconfig.json")).text();
  if (!tsconfig.includes("noUncheckedIndexedAccess")) {
    throw new CommandFailed("The template did not overwrite tsconfig.json.");
  }
};

export const scaffold = async (options: ScaffoldOptions) => {
  const { name, target, templateDir, allowRecentPackages } = options;
  const run = options.run ?? spawnRunner;
  const report = options.report ?? passthrough;

  // `--no-agents-md` matters: without it Expo writes its own AGENTS.md, CLAUDE.md
  // and .claude/settings.json over ours.
  await report(`Creating ${name} from Expo ${EXPO_TEMPLATE}`, () =>
    run(
      ["bunx", CREATE_EXPO_APP, name, "--template", EXPO_TEMPLATE, "--no-install", "--no-agents-md", "--yes"],
      // create-expo-app makes the directory, so it runs in the parent.
      join(target, "..")
    )
  );

  await report("Merging package.json", async () => {
    const expo = (await Bun.file(join(target, "package.json")).json()) as ExpoPackageJson;
    const overlay = (await Bun.file(join(templateDir, "package.json")).json()) as Overlay;

    // `ashstack.version` is what `bun agent:update` compares the agent docs against.
    await writeFile(
      join(target, "package.json"),
      renderPackageJson({ ...mergeOverlay(expo, overlay), ashstack: { version } })
    );

    // Both land before the install rather than with the rest of the template.
    // `patchedDependencies` in the merged file points at patches/, and bun applies
    // them while installing; bunfig.toml carries the linker setting, and an
    // install under a different linker from every later one is how you get a tree
    // that resolves now and breaks in metro after the next `bun add`.
    await cp(join(templateDir, "patches"), join(target, "patches"), { recursive: true });
    await cp(join(templateDir, "bunfig.toml"), join(target, "bunfig.toml"));
  });

  const ageFlags = allowRecentPackages ? ["--minimum-release-age", "0"] : [];
  await report("Installing packages", () => run(["bun", "install", ...ageFlags], target));

  // Before the template lands, on purpose. `expo install` registers config plugins
  // by writing to app.json, and it refuses to edit a dynamic config: with
  // app.config.ts already present it prints the JSON for you to paste and exits
  // non-zero. Installing first means the plugins register themselves, and
  // app.config.ts then layers on top of an app.json that is already complete.
  await report("Adding the stack", () =>
    withRecentPackagesAllowed(allowRecentPackages, target, templateDir, () =>
      run(["bunx", "expo", "install", ...STACK_PACKAGES], target)
    )
  );

  await report("Applying the ashStack react-agent template", async () => {
    await Promise.all(DEMO_PATHS.map(path => rm(join(target, path), { recursive: true, force: true })));

    // Copied entry by entry rather than as one tree with a `filter`, because
    // passing a filter to `fs.cp` silently stops it overwriting files that already
    // exist. The new files still land, so the copy looks like it worked while
    // every file that collides with Expo's stays Expo's.
    const entries = (await readdir(templateDir)).filter(entry => !SKIP.has(entry));
    await Promise.all(entries.map(entry => cp(join(templateDir, entry), join(target, entry), { recursive: true })));

    await assertTemplateApplied(target, templateDir, entries);

    // Appended rather than shipped: npm leaves .gitignore out of a tarball, and Expo writes one anyway.
    // Genie's hub keeps its port and pid under .genie/, which is true of one machine for one run.
    await appendFile(join(target, ".gitignore"), "\n# Genie hub runtime state\n.genie/\n");
  });

  await report("Running the gate", () => run(["bun", "run", "verify"], target));

  // `create-expo-app` runs `git init` and commits its own template before anything
  // above has happened, so every delete and every file of ours lands as a pending
  // change: a brand-new project whose `git status` is 36 deletions and 50 untracked
  // files, which is the first thing a `git diff` in that project shows instead of
  // the work. Committing at the end is the fix. Not deleting fewer files: the
  // removals are correct, they just happen after the commit that recorded them.
  //
  // Last, after the gate, so a failed gate leaves the tree to look at rather than a
  // commit that has already tidied it away.
  //
  // Reported rather than thrown. The project is finished by this line, and the
  // caller deletes the whole target when this function throws, so a machine with no
  // git identity would lose a working app over a commit.
  return { uncommitted: await commitScaffold(target, run, report) };
};

// Three cases, and the first version of this handled one of them.
//
//   No `.git`: the project was created inside an existing repository, where
//   create-expo-app inits nothing. An unguarded amend here rewrites the caller's
//   last commit, which is somebody else's work.
//   `.git` with no commit: create-expo-app inits and then cannot commit, which is
//   what happens on a fresh CI runner with no git identity. `--amend` fails with
//   "You have nothing to amend", and ours is the first commit.
//   `.git` with a commit: amend it, so the project starts on one clean commit.
const commitScaffold = async (target: string, run: Runner, report: Reporter): Promise<string | null> => {
  if (!existsSync(join(target, ".git"))) return "no repository here, so nothing was committed";

  return report("Committing the scaffold", async () => {
    try {
      const born = await run(["git", "rev-parse", "--verify", "HEAD"], target).then(
        () => true,
        () => false
      );
      await run(["git", "add", "-A"], target);
      const commit = born
        ? ["git", "commit", "--amend", "--no-edit", "--no-verify"]
        : ["git", "commit", "-m", "Initial commit", "--no-verify"];
      await run(commit, target);
      return null;
    } catch (error) {
      // The first line only. Git's advice block about setting user.email is four
      // paragraphs, and this is a note under a finished project rather than a
      // failure anybody has to act on now.
      const output = error instanceof CommandFailed ? error.output : String(error);
      return (
        output
          .split("\n")
          .find(line => line.trim() !== "")
          ?.trim() ?? "git failed"
      );
    }
  });
};
