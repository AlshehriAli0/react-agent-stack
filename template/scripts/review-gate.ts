// what: agent hook that holds commit, push and PR commands until `bun reviewed` has seen the tree
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, resolve } from "node:path";

import { contentTree, git, stampPath } from "./tree";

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
  return commandsIn(script).flatMap(words => {
    const start = words.findIndex(word => !PREFIXES.has(word) && !/^\w+=/.test(word));
    const [name = "", ...args] = start < 0 ? [] : words.slice(start);
    const program = basename(name);
    if (program === "cd") dir = enter(dir, args[0] ?? ".");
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

// what: the last commit a remote already has, or the scaffold's own commit when nothing was ever pushed
const publishedTree = (dir: string) => {
  const unpushed = git(dir, ["rev-list", "--first-parent", "--parents", "HEAD", "--not", "--remotes"]).split("\n");
  const [oldest = "", parent = oldest] = unpushed.at(-1)?.split(" ") ?? [];
  return git(dir, ["rev-parse", `${oldest === "" ? "HEAD" : parent}^{tree}`]);
};

const codeChanged = (dir: string, from: string, to: string) =>
  git(dir, ["diff-tree", "-r", "-z", "--name-only", "--no-renames", from, to])
    .split("\0")
    .filter(file => file !== "" && !/\.md$/i.test(file));

const unreviewed = (dir: string) => {
  if (repository(dir) !== repository(import.meta.dir)) return undefined;
  if (git(dir, ["rev-list", "-n1", "--all"]) === "") return undefined;

  const tree = contentTree(dir);
  const published = publishedTree(dir);
  const base = stampedTree(dir) ?? published;
  const unpublished = new Set(codeChanged(dir, published, tree));
  const files = codeChanged(dir, base, tree).filter(file => unpublished.has(file));
  return files.length === 0 ? undefined : { files, diff: `git diff ${base} ${tree}` };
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

try {
  const dirs = typeof command === "string" ? publishDirs(command, input.cwd ?? process.cwd()) : [];
  const work = [...new Set(dirs)].map(unreviewed).find(found => found !== undefined);
  if (work === undefined) allow();
  else deny(denial(work));
} catch (error) {
  allow(`Review gate skipped, so this command ran unchecked. ${String(error)}`);
}
