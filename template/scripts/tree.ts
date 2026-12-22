// what: identifies the working tree by content, so a commit of checked code stays checked and an edit does not
import { copyFileSync, existsSync, mkdtempSync, rmSync, statSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const git = (cwd: string, args: string[], env?: Record<string, string>) => {
  const proc = Bun.spawnSync(["git", ...args], {
    cwd,
    env: { ...process.env, ...env },
    stdout: "pipe",
    stderr: "pipe",
  });
  if (proc.exitCode !== 0) throw new Error(`git ${args.join(" ")}: ${proc.stderr.toString().trim()}`);
  return proc.stdout.toString().trim();
};

export const gitPath = (cwd: string, name: string) =>
  git(cwd, ["rev-parse", "--path-format=absolute", "--git-path", name]);

export const stampPath = (cwd: string) => gitPath(cwd, "ashstack-reviewed");

export const contentTree = (cwd: string) => {
  const index = gitPath(cwd, "index");
  const scratch = mkdtempSync(join(tmpdir(), "ashstack-tree-"));
  const copy = join(scratch, "index");
  try {
    if (existsSync(index)) {
      const { atime, mtime } = statSync(index);
      copyFileSync(index, copy);
      // what: git re-reads files as new as their index, so a fresher copy would hide a same-second edit
      utimesSync(copy, atime, mtime);
    }
    git(cwd, ["add", "-A"], { GIT_INDEX_FILE: copy });
    return git(cwd, ["write-tree"], { GIT_INDEX_FILE: copy });
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
};
