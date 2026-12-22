// what: agent hook that holds commit, push and PR commands until `bun reviewed` has seen the tree
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, resolve } from "node:path";

import { contentTree, git, gitPath, stampPath } from "./tree";

const LISTED = 15;
const SHELLS = new Set(["bash", "sh", "zsh"]);
const PREFIXES = new Set("! { } command do elif else env exec if nohup sudo then time until while".split(" "));
const GIT_VALUE_FLAGS = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace", "--config-env"]);

const HEREDOC = /(?<!<)<<(?!<)-?[^\S\n]*(["']?)(\w+)\1([^\n]*)\n[\s\S]*?\n[^\S\n]*\2(?![\w-])/g;
const TOKEN =
  /'([^']*)'|"((?:\\[\s\S]|[^"\\])*)"|\\([\s\S])|((?<![^\s;&|()`])#[^\n]*)|(\$\(|[;&|()`\n])|([^\S\n]+)|([\s\S])/g;

const commandsIn = (script: string) => {
  const commands: string[][] = [];
  let words: string[] = [];
  let word: string | undefined;
  const endWord = () => {
    if (word !== undefined) words.push(word);
    word = undefined;
  };
  const endCommand = () => {
    endWord();
    if (words.length > 0) commands.push(words);
    words = [];
  };
  for (const match of script.replace(HEREDOC, "$3").matchAll(TOKEN)) {
    const [, single, double, escaped, comment, separator, space, char] = match;
    if (separator !== undefined) endCommand();
    else if (space !== undefined) endWord();
    else if (comment === undefined && escaped !== "\n") word = (word ?? "") + (single ?? double ?? escaped ?? char);
  }
  endCommand();
  return commands;
};

const enter = (from: string, to: string) => {
  const next = resolve(from, to.replace(/^~(?=$|\/)/, homedir()));
  return existsSync(next) ? next : from;
};

const gitPublishes = (args: string[], cwd: string) => {
  let dir = cwd;
  let at = 0;
  for (let flag = args[at]; flag?.startsWith("-"); flag = args[at]) {
    if (flag === "-C") dir = enter(dir, args[at + 1] ?? ".");
    at += GIT_VALUE_FLAGS.has(flag) ? 2 : 1;
  }
  return args[at] === "commit" || args[at] === "push" ? [dir] : [];
};

const ghPublishes = (args: string[], cwd: string) => {
  const [group, action = ""] = args.filter(
    (arg, at) => !arg.startsWith("-") && !/^(-R|--repo)$/.test(args[at - 1] ?? "")
  );
  return group === "pr" && ["create", "new", "merge"].includes(action) ? [cwd] : [];
};

const publishDirs = (script: string, cwd: string): string[] => {
  let dir = cwd;
  let previous = cwd;
  return commandsIn(script).flatMap(words => {
    const start = words.findIndex(word => !PREFIXES.has(word) && !/^\w+=/.test(word));
    const [name = "", ...args] = start < 0 ? [] : words.slice(start);
    const program = basename(name);
    if (program === "cd") [dir, previous] = [args[0] === "-" ? previous : enter(dir, args[0] ?? "."), dir];
    if (SHELLS.has(program)) {
      const flag = args.findIndex(arg => /^-\w*c$/.test(arg));
      return flag < 0 ? [] : publishDirs(args[flag + 1] ?? "", dir);
    }
    if (args.includes("--dry-run")) return [];
    if (program === "git") return gitPublishes(args, dir);
    return program === "gh" ? ghPublishes(args, dir) : [];
  });
};

const repository = (dir: string) => git(dir, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);

const stampedTree = (dir: string) => {
  try {
    const tree = readFileSync(stampPath(dir), "utf8").trim();
    git(dir, ["cat-file", "-e", `${tree}^{tree}`]);
    return tree;
  } catch {
    return undefined;
  }
};

// what: the commits a remote already has under this tip, or the scaffold's own when nothing was ever pushed
const publishedUnder = (dir: string, tip: string) => {
  const commits = git(dir, ["rev-list", "--topo-order", "--boundary", tip, "--not", "--remotes"])
    .split("\n")
    .filter(Boolean);
  const published = commits.filter(commit => commit.startsWith("-")).map(commit => commit.slice(1));
  return published.length > 0 ? published : [commits.at(-1) ?? tip];
};

const mergingIn = (dir: string) => {
  const file = gitPath(dir, "MERGE_HEAD");
  return existsSync(file) ? readFileSync(file, "utf8").trim().split("\n") : [];
};

const codeChanged = (dir: string, from: string, to: string) =>
  git(dir, ["diff-tree", "-r", "-z", "--name-only", "--no-renames", from, to])
    .split("\0")
    .filter(file => file !== "" && !/\.md$/i.test(file));

const unreviewed = (dir: string) => {
  if (repository(dir) !== repository(import.meta.dir)) return undefined;
  if (git(dir, ["rev-list", "-n1", "--all"]) === "") return undefined;

  const tree = contentTree(dir);
  const under = ["HEAD", ...mergingIn(dir)].flatMap(tip => publishedUnder(dir, tip));
  const published = git(dir, ["merge-base", "--independent", ...under]).split("\n");
  const base = stampedTree(dir) ?? published[0] ?? "HEAD";
  const files = published.reduce(
    (left, commit) => {
      const unpublished = new Set(codeChanged(dir, commit, tree));
      return left.filter(file => unpublished.has(file));
    },
    codeChanged(dir, base, tree)
  );
  return files.length === 0 ? undefined : { files, diff: `bun scripts/diff.ts ${base}` };
};

const denial = ({ files, diff }: { files: string[]; diff: string }) =>
  [
    `Unreviewed work: ${files.length} file(s) changed since the last review.`,
    ...files.slice(0, LISTED).map(file => `  ${file}`),
    ...(files.length > LISTED ? [`  and ${files.length - LISTED} more`] : []),
    "",
    `See it: ${diff}`,
    "Run the `review` skill (.agents/skills/review/SKILL.md) over it. Its last step, `bun reviewed`, records the",
    "tree. Then run this command again, on its own.",
  ].join("\n");

const input = await Bun.stdin.json().catch(() => ({}));
const cursor = input.hook_event_name === "beforeShellExecution";
const command: unknown = cursor ? input.command : input.tool_input?.command;

const reply = (body: object) => console.log(JSON.stringify(body));

const allow = (warning?: string) => {
  if (cursor) reply({ permission: "allow", user_message: warning });
  else if (warning !== undefined) reply({ systemMessage: warning });
};

const deny = (reason: string) =>
  reply(
    cursor
      ? { permission: "deny", user_message: reason, agent_message: reason }
      : {
          hookSpecificOutput: {
            hookEventName: "PreToolUse",
            permissionDecision: "deny",
            permissionDecisionReason: reason,
          },
        }
  );

const inspect = (dir: string) => {
  try {
    return { work: unreviewed(dir) };
  } catch (error) {
    return { skipped: `Review gate skipped, so this command ran unchecked. ${String(error)}` };
  }
};

const dirs = typeof command === "string" ? publishDirs(command, input.cwd ?? process.cwd()) : [];
const results = [...new Set(dirs)].map(inspect);
const work = results.find(result => result.work !== undefined)?.work;

if (work === undefined) allow(results.find(result => result.skipped !== undefined)?.skipped);
else deny(denial(work));
