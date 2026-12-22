// what: one commit holding everything a remote already has under this work, its diverged tips merged as git would
import { existsSync, readFileSync } from "node:fs";

import { git, gitPath } from "./tree";

const IDENTITY = ["-c", "user.name=review-gate", "-c", "user.email=review-gate@localhost"];

const mergingIn = (dir: string) => {
  const file = gitPath(dir, "MERGE_HEAD");
  return existsSync(file) ? readFileSync(file, "utf8").trim().split("\n") : [];
};

const publishedUnder = (dir: string, tip: string) => {
  const commits = git(dir, ["rev-list", "--topo-order", "--boundary", tip, "--not", "--remotes"])
    .split("\n")
    .filter(Boolean);
  const published = commits.filter(commit => commit.startsWith("-")).map(commit => commit.slice(1));
  const scaffold = commits.at(-1);
  return published.length > 0 ? published : [scaffold ?? tip];
};

const merged = (dir: string, ours: string, theirs: string) => {
  // what: merge-tree exits 1 on a conflict and still prints the tree, whose markers match no resolved file
  const { stdout } = Bun.spawnSync(["git", "merge-tree", "--write-tree", "--allow-unrelated-histories", ours, theirs], {
    cwd: dir,
  });
  const [tree = ""] = stdout.toString().split("\n");
  return git(dir, [...IDENTITY, "commit-tree", tree, "-p", ours, "-p", theirs, "-m", "published"]);
};

export const publishedCommit = (dir: string) => {
  const under = ["HEAD", ...mergingIn(dir)].flatMap(tip => publishedUnder(dir, tip));
  return git(dir, ["merge-base", "--independent", ...under])
    .split("\n")
    .reduce((ours, theirs) => merged(dir, ours, theirs));
};
