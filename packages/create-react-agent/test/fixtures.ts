// Fixtures for the scaffold tests.
//
// A real directory rather than a filesystem port: `mkdtemp` is already a
// substitutable adapter, and it exercises the actual `cp` and `rm` calls instead
// of a fake of them. The process port is the seam that matters, because the
// ordering constraints are what this module gets wrong.

import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { CommandFailed, type Runner } from "../scaffold.ts";

export const OVERLAY = {
  _comment: "overlay",
  main: "index.ts",
  scripts: { verify: "bun run scripts/verify.ts" },
  devDependencies: { oxlint: "1.76.0" },
  patchedDependencies: { "metro@0.84.5": "patches/metro@0.84.5.patch" },
};

const STRICT_TSCONFIG = '{ "compilerOptions": { "noUncheckedIndexedAccess": true } }';

const roots: string[] = [];

export const cleanUp = () => Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })));

export const makeTemplate = async (tsconfig = STRICT_TSCONFIG) => {
  const root = await mkdtemp(join(tmpdir(), "ashstack-react-agent-test-"));
  roots.push(root);

  const templateDir = join(root, "template");
  await mkdir(join(templateDir, "patches"), { recursive: true });
  await mkdir(join(templateDir, "docs"), { recursive: true });

  // The real template ships src/components and src/hooks, which are also demo
  // paths. They are deleted as Expo's and recreated as ours, and a completion
  // check that cannot tell those apart fails every run — so the fixture has to
  // have them.
  await mkdir(join(templateDir, "src", "components", "ui"), { recursive: true });
  await mkdir(join(templateDir, "src", "hooks"), { recursive: true });
  await mkdir(join(templateDir, "src", "app"), { recursive: true });
  await writeFile(join(templateDir, "src", "components", "ui", "text.tsx"), "export const Text = null;\n");
  await writeFile(join(templateDir, "src", "hooks", "use-theme-sync.ts"), "export const useThemeSync = null;\n");
  await writeFile(join(templateDir, "src", "app", "index.tsx"), "export default () => null;\n");

  await writeFile(join(templateDir, "AGENTS.md"), "# root file\n");
  await writeFile(join(templateDir, "package.json"), JSON.stringify(OVERLAY));
  await writeFile(join(templateDir, "tsconfig.json"), tsconfig);
  await writeFile(join(templateDir, "bunfig.toml"), '[install]\nlinker = "hoisted"\n');
  await writeFile(join(templateDir, "patches", "metro@0.84.5.patch"), "diff\n");
  await writeFile(join(templateDir, "docs", "index.md"), "# Docs index\n");

  return { templateDir, target: join(root, "demo") };
};

export interface Call {
  cmd: string[];
  // Snapshotted at the moment the command ran, which is the only way to assert
  // that something was in place *before* a command rather than after it.
  bunfig: string | null;
  patchesExist: boolean;
}

export interface Failure {
  on: string;
  output: string;
}

// The three states create-expo-app can leave a target in, which is what the commit
// step has to tell apart:
//
//   "commit"  it ran git init and committed its template. The normal case.
//   "unborn"  it ran git init and could not commit, which is a CI runner with no
//             git identity. rev-parse fails, so there is nothing to amend.
//   "none"    it inited nothing, because the target is inside an existing
//             repository. Amending there would rewrite somebody else's commit.
export type GitState = "commit" | "unborn" | "none";

export const makeRunner = (target: string, calls: Call[], failure?: Failure, git: GitState = "commit"): Runner => {
  return async cmd => {
    const bunfig = join(target, "bunfig.toml");
    calls.push({
      cmd,
      bunfig: existsSync(bunfig) ? await readFile(bunfig, "utf8") : null,
      patchesExist: existsSync(join(target, "patches")),
    });

    if (failure && cmd.join(" ").includes(failure.on)) throw new CommandFailed(failure.output);

    // Real git exits non-zero here when no commit exists, and the scaffold reads
    // that exit code rather than parsing anything.
    if (git === "unborn" && cmd.join(" ") === "git rev-parse --verify HEAD") {
      throw new CommandFailed("fatal: Needed a single revision");
    }

    // Stands in for create-expo-app, the only command that produces files the
    // rest of the run depends on.
    if (cmd.includes("create-expo-app@5.0.0")) {
      await mkdir(join(target, "src", "app"), { recursive: true });
      await mkdir(join(target, "src", "components"), { recursive: true });
      await mkdir(join(target, "assets", "images", "tabIcons"), { recursive: true });

      await writeFile(
        join(target, "package.json"),
        JSON.stringify({ name: "demo", version: "1.0.0", dependencies: { expo: "~57.0.9" } })
      );
      await writeFile(join(target, "tsconfig.json"), "{}");
      await writeFile(join(target, ".gitignore"), "node_modules/\n");

      // The demo screens, components and artwork the real template ships.
      await writeFile(join(target, "src", "app", "explore.tsx"), "export default () => null;\n");
      await writeFile(join(target, "src", "components", "themed-text.tsx"), "export const ThemedText = null;\n");
      await writeFile(join(target, "assets", "images", "react-logo.png"), "png");
      await writeFile(join(target, "assets", "images", "tabIcons", "home.png"), "png");

      // Referenced by app.json, so it has to survive.
      await writeFile(join(target, "assets", "images", "icon.png"), "png");

      if (git !== "none") await mkdir(join(target, ".git"), { recursive: true });
    }

    return "";
  };
};

export const commandNamed = (calls: Call[], first: string, second: string) =>
  calls.find(call => call.cmd[0] === first && call.cmd[1] === second);
