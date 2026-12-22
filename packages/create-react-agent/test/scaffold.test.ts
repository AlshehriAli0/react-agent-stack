import { afterEach, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { scaffold } from "../scaffold.ts";
import {
  cleanUp,
  commandNamed,
  makeRunner,
  makeTemplate,
  OVERLAY,
  type Call,
  type Failure,
  type GitState,
} from "./fixtures.ts";

afterEach(cleanUp);

interface Options {
  allowRecentPackages?: boolean;
  tsconfig?: string;
  failure?: Failure;
  git?: GitState;
}

const run = async (options: Options = {}) => {
  const { templateDir, target } = await makeTemplate(options.tsconfig);
  const calls: Call[] = [];

  const finished = scaffold({
    name: "demo",
    target,
    templateDir,
    allowRecentPackages: options.allowRecentPackages ?? false,
    run: makeRunner(target, calls, options.failure, options.git ?? "commit"),
  });

  return { finished, calls, target };
};

describe("scaffold", () => {
  test("runs the commands in the order the constraints require", async () => {
    const { finished, calls } = await run();
    await finished;

    expect(calls.map(call => call.cmd[1] ?? call.cmd[0])).toEqual([
      "create-expo-app@5.0.0",
      "install",
      "expo",
      "run",
      "rev-parse",
      "add",
      "commit",
    ]);
  });

  // The bug this closes: create-expo-app commits its own template first, so without
  // this the project's first `git status` is 36 deletions and 50 untracked files.
  test("the scaffold is committed, so a new project starts on a clean tree", async () => {
    const { finished, calls } = await run();
    const result = await finished;

    const git = calls.filter(call => call.cmd[0] === "git").map(call => call.cmd.join(" "));

    expect(git).toEqual(["git rev-parse --verify HEAD", "git add -A", "git commit --amend --no-edit --no-verify"]);
    expect(result.uncommitted).toBeNull();
  });

  // The CI failure this closes: create-expo-app inits a repository and cannot commit
  // in it, because a fresh runner has no git identity. `--amend` then fails with
  // "You have nothing to amend", which used to delete the finished project.
  test("an unborn HEAD gets a first commit rather than an amend", async () => {
    const { finished, calls } = await run({ git: "unborn" });
    const result = await finished;

    const git = calls.filter(call => call.cmd[0] === "git").map(call => call.cmd.join(" "));

    expect(git).toEqual(["git rev-parse --verify HEAD", "git add -A", "git commit -m Initial commit --no-verify"]);
    expect(result.uncommitted).toBeNull();
  });

  // Inside an existing repository create-expo-app inits nothing, and an amend there
  // would rewrite whatever the caller committed last.
  test("no commit when the project has no repository of its own", async () => {
    const { finished, calls } = await run({ git: "none" });
    const result = await finished;

    expect(calls.filter(call => call.cmd[0] === "git")).toEqual([]);
    expect(result.uncommitted).toBe("no repository here, so nothing was committed");
  });

  // A machine with no git identity must not lose a finished app over a commit: the
  // caller deletes the target when this throws.
  test("a project survives a git that cannot commit", async () => {
    const { finished, target } = await run({
      failure: { on: "git commit", output: "Author identity unknown\n\nfour paragraphs of advice" },
    });
    const result = await finished;

    expect(result.uncommitted).toBe("Author identity unknown");
    expect(existsSync(join(target, "AGENTS.md"))).toBe(true);
  });

  // A commit that ran before the gate would tidy away the tree the failure has to be
  // read from.
  test("a failed gate leaves the tree uncommitted", async () => {
    const { finished, calls } = await run({ failure: { on: "run verify", output: "the gate failed" } });
    await expect(finished).rejects.toThrow("the gate failed");

    expect(calls.filter(call => call.cmd[0] === "git")).toEqual([]);
  });

  test("patches are on disk before the install that applies them", async () => {
    const { finished, calls } = await run();
    await finished;

    expect(commandNamed(calls, "bun", "install")?.patchesExist).toBe(true);
  });

  test("the linker setting is in place for the very first install", async () => {
    const { finished, calls } = await run();
    await finished;

    expect(commandNamed(calls, "bun", "install")?.bunfig).toContain('linker = "hoisted"');
  });

  test("the merged package.json keeps Expo's dependencies and the overlay's scripts", async () => {
    const { finished, target } = await run();
    await finished;

    const merged = JSON.parse(await readFile(join(target, "package.json"), "utf8"));

    expect(merged.dependencies).toEqual({ expo: "~57.0.9" });
    expect(merged.scripts).toEqual(OVERLAY.scripts);
    expect(merged.main).toBe("index.ts");
  });

  test("the overlay is merged, not copied over the result", async () => {
    const { finished, target } = await run();
    await finished;

    const merged = JSON.parse(await readFile(join(target, "package.json"), "utf8"));

    expect(merged).not.toHaveProperty("_comment");
    expect(merged.name).toBe("demo");
  });

  test("the template overwrites Expo's tsconfig rather than landing beside it", async () => {
    const { finished, target } = await run();
    await finished;

    expect(await readFile(join(target, "tsconfig.json"), "utf8")).toContain("noUncheckedIndexedAccess");
  });

  test("the demo screens and components Expo ships are gone", async () => {
    const { finished, target } = await run();
    await finished;

    expect(existsSync(join(target, "src", "app", "explore.tsx"))).toBe(false);
    expect(existsSync(join(target, "src", "components", "themed-text.tsx"))).toBe(false);
  });

  test("a folder we delete and then ship our own version of counts as replaced", async () => {
    const { finished, target } = await run();
    await finished;

    expect(existsSync(join(target, "src", "components", "ui", "text.tsx"))).toBe(true);
    expect(existsSync(join(target, "src", "hooks", "use-theme-sync.ts"))).toBe(true);
  });

  test("the artwork for those demo screens goes with them", async () => {
    const { finished, target } = await run();
    await finished;

    expect(existsSync(join(target, "assets", "images", "react-logo.png"))).toBe(false);
    expect(existsSync(join(target, "assets", "images", "tabIcons"))).toBe(false);
  });

  test("the assets app.json references survive", async () => {
    const { finished, target } = await run();
    await finished;

    expect(existsSync(join(target, "assets", "images", "icon.png"))).toBe(true);
  });

  test("Genie's runtime state is ignored alongside what Expo already ignores", async () => {
    const { finished, target } = await run();
    await finished;

    const ignored = (await readFile(join(target, ".gitignore"), "utf8")).split("\n");

    expect(ignored).toContain("node_modules/");
    expect(ignored).toContain(".genie/");
  });

  test("a template that did not overwrite tsconfig fails the run", async () => {
    const { finished } = await run({ tsconfig: "{}" });

    await expect(finished).rejects.toThrow("did not overwrite tsconfig.json");
  });

  test("everything the template ships arrives, not just the files we assert on", async () => {
    const { finished, target } = await run();
    await finished;

    for (const entry of ["AGENTS.md", "docs", "patches", "bunfig.toml", "tsconfig.json"]) {
      expect(existsSync(join(target, entry))).toBe(true);
    }
  });
});

describe("--allow-recent-packages", () => {
  test("passes the flag inline to bun install", async () => {
    const { finished, calls } = await run({ allowRecentPackages: true });
    await finished;

    expect(commandNamed(calls, "bun", "install")?.cmd).toContain("--minimum-release-age");
  });

  test("overrides bunfig only for the expo install that cannot take a flag", async () => {
    const { finished, calls } = await run({ allowRecentPackages: true });
    await finished;

    expect(commandNamed(calls, "bun", "install")?.bunfig).not.toContain("minimumReleaseAge");
    expect(commandNamed(calls, "bunx", "expo")?.bunfig).toContain("minimumReleaseAge = 0");
  });

  test("restores the template bunfig once the install is done", async () => {
    const { finished, calls } = await run({ allowRecentPackages: true });
    await finished;

    expect(commandNamed(calls, "bun", "run")?.bunfig).not.toContain("minimumReleaseAge");
  });

  test("restores the template bunfig even when the install fails", async () => {
    const { finished, target } = await run({
      allowRecentPackages: true,
      failure: { on: "expo install", output: "boom" },
    });

    await expect(finished).rejects.toThrow();

    expect(await readFile(join(target, "bunfig.toml"), "utf8")).not.toContain("minimumReleaseAge");
  });

  test("leaves bunfig alone when the flag is not passed", async () => {
    const { finished, calls } = await run();
    await finished;

    for (const call of calls) expect(call.bunfig ?? "").not.toContain("minimumReleaseAge");
  });
});
