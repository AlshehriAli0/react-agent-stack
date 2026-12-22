import { beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";

import { commit, project, run, scratchDir, write } from "./repo";

const hook = async (root: string, command: string, cwd = root) => {
  const input = JSON.stringify({ cwd, tool_name: "Bash", tool_input: { command } });
  const { out } = await run(root, ["bun", "scripts/review-gate.ts"], input);
  return out === "" ? {} : JSON.parse(out);
};

const decision = async (root: string, command: string) =>
  (await hook(root, command)).hookSpecificOutput?.permissionDecision ?? "allow";

const review = (root: string) => run(root, ["bun", "scripts/reviewed.ts"]);

const merge = (root: string, from: string) =>
  run(root, ["git", "-c", "user.name=t", "-c", "user.email=t@t", "merge", "-q", "--no-edit", from]);

const edited = async () => {
  const root = await project();
  write(root, "src/app.ts", "export const app = 2;\n");
  return root;
};

describe("with unreviewed code", () => {
  let root = "";
  beforeAll(async () => {
    root = await edited();
  });

  test.concurrent.each([
    "git commit -m x",
    "git -C . commit -m x",
    "cd src && git -c core.editor=true push origin HEAD",
    "npm test && git push",
    "git add -A\ngit commit -m \"$(cat <<'EOF'\nfix: it\nEOF\n)\"",
    'bash -lc "git push"',
    "FOO=1 git commit -m x",
    "if true; then git push; fi",
    "(git push)",
    "gh pr create --fill",
    "gh -R owner/name pr merge 1",
  ])("holds %p", async command => {
    const { hookSpecificOutput } = await hook(root, command);
    expect(hookSpecificOutput.permissionDecision).toBe("deny");
    expect(hookSpecificOutput.permissionDecisionReason).toContain("src/app.ts");
  });

  test.concurrent.each([
    "git log --grep commit",
    'echo "git commit"',
    "git status # git push comes later",
    "git stash push",
    "git push --dry-run",
    "cat > notes.md <<EOF\ngit push\nEOF",
    "gh pr view 1",
  ])("passes %p", async command => {
    expect(await hook(root, command)).toEqual({});
  });

  test.concurrent("passes a commit in another repository", async () => {
    const other = await edited();
    expect(await hook(root, `git -C ${other} commit -m x`)).toEqual({});
  });

  test.concurrent("follows cd into the repository", async () => {
    const { hookSpecificOutput } = await hook(root, `cd ${root} && git push`, scratchDir());
    expect(hookSpecificOutput?.permissionDecision).toBe("deny");
  });

  test.concurrent.each([
    (outside: string) => `git -C ${outside} commit -m x; git push`,
    (outside: string) => `cd ${outside} && ls; cd - && git push`,
  ])("still holds the project after a visit elsewhere (%#)", async command => {
    const { hookSpecificOutput } = await hook(root, command(scratchDir()));
    expect(hookSpecificOutput?.permissionDecision).toBe("deny");
  });

  test.concurrent("answers Cursor in its own shape", async () => {
    const input = JSON.stringify({ hook_event_name: "beforeShellExecution", command: "git push", cwd: root });
    const { out } = await run(root, ["bun", "scripts/review-gate.ts"], input);
    expect(JSON.parse(out).permission).toBe("deny");
  });

  test.concurrent("lets the command run, and says so, when git cannot be read", async () => {
    const answer = await hook(root, "git commit -m x", scratchDir());
    expect(answer.systemMessage).toContain("unchecked");
    expect(answer.hookSpecificOutput).toBeUndefined();
  });
});

test.concurrent("one green review covers the commit and the push, until the code changes", async () => {
  const root = await edited();
  write(root, "src/new.ts", "export const added = 1;\n");
  await review(root);
  expect(await decision(root, "git commit -m x")).toBe("allow");

  await commit(root);
  expect(await decision(root, "git push")).toBe("allow");

  write(root, "src/new.ts", "export const added = 2;\n");
  await commit(root);
  expect(await decision(root, "git push")).toBe("deny");
});

test.concurrent("work committed before any review is held", async () => {
  const root = await edited();
  await commit(root);
  expect(await decision(root, "git push")).toBe("deny");
});

test.concurrent("commits a remote already has need no review", async () => {
  const root = await edited();
  await commit(root);
  await run(root, ["git", "update-ref", "refs/remotes/origin/main", "HEAD"]);
  expect(await decision(root, "gh pr create --fill")).toBe("allow");

  write(root, "src/new.ts", "export const added = 1;\n");
  const { hookSpecificOutput } = await hook(root, "git commit -m x");
  expect(hookSpecificOutput.permissionDecisionReason).toContain("src/new.ts");
  expect(hookSpecificOutput.permissionDecisionReason).not.toContain("src/app.ts");
});

test.concurrent("merging work a remote already has holds only what is new here", async () => {
  const root = await edited();
  await run(root, ["git", "branch", "teammate"]);
  await review(root);
  await commit(root);
  await run(root, ["git", "switch", "-q", "teammate"]);
  write(root, "src/teammate.ts", "export const theirs = 1;\n");
  await commit(root);
  await run(root, ["git", "update-ref", "refs/remotes/origin/main", "teammate"]);
  await run(root, ["git", "switch", "-q", "-"]);

  await run(root, ["git", "merge", "--no-commit", "origin/main"]);
  expect(await decision(root, "git commit -m merge")).toBe("allow");
  await commit(root);
  expect(await decision(root, "git push")).toBe("allow");

  write(root, "src/new.ts", "export const added = 1;\n");
  const { hookSpecificOutput } = await hook(root, "git push");
  expect(hookSpecificOutput.permissionDecisionReason).toContain("1 file(s)");
});

test.concurrent.each([
  ["never pushed", false],
  ["already pushed", true],
])("undoing a teammate's published work after merging it into a branch %s is held", async (_, pushed) => {
  const root = await project();
  await run(root, ["git", "switch", "-qc", "teammate"]);
  write(root, "src/teammate.ts", "export const theirs = 1;\n");
  write(root, "src/app.ts", "export const app = 2;\n");
  await commit(root);
  await run(root, ["git", "update-ref", "refs/remotes/origin/main", "HEAD"]);
  await run(root, ["git", "switch", "-qc", "mine", "HEAD~1"]);
  write(root, "src/mine.ts", "export const mine = 1;\n");
  await review(root);
  await commit(root);
  if (pushed) await run(root, ["git", "update-ref", "refs/remotes/origin/mine", "HEAD"]);
  await merge(root, "origin/main");
  expect(await decision(root, "git push")).toBe("allow");

  await review(root);
  await run(root, ["rm", "src/teammate.ts"]);
  write(root, "src/app.ts", "export const app = 1;\n");
  const { hookSpecificOutput } = await hook(root, "git commit -m x");
  expect(hookSpecificOutput?.permissionDecisionReason).toContain("src/teammate.ts");
  expect(hookSpecificOutput?.permissionDecisionReason).toContain("src/app.ts");
});

test.concurrent("the diff it prints is live, has new files, and leaves a conflict unresolved", async () => {
  const root = await edited();
  await commit(root);
  await run(root, ["git", "switch", "-qc", "other", "HEAD~1"]);
  write(root, "src/app.ts", "export const app = 3;\n");
  await commit(root);
  await merge(root, "-");
  const { hookSpecificOutput } = await hook(root, "git commit -m x");
  const printed = /^See it: (.+)$/m.exec(hookSpecificOutput.permissionDecisionReason)?.[1] ?? "";

  write(root, "src/app.ts", "export const app = 4;\n");
  write(root, "src/new.ts", "export const added = 1;\n");
  const { out } = await run(join(root, "src"), ["sh", "-c", printed]);
  expect(out).toContain("app = 4");
  expect(out).toContain("src/new.ts");
  expect((await run(root, ["git", "status", "--porcelain", "src/app.ts"])).out).toBe("UU src/app.ts");
});

test.concurrent("a failing verify records nothing", async () => {
  const root = await edited();
  write(root, "src/broken.ts", "broken\n");
  expect((await review(root)).code).not.toBe(0);
  expect(await decision(root, "git commit -m x")).toBe("deny");
});

test.concurrent("Markdown-only changes need no review", async () => {
  const root = await project();
  write(root, "docs/notes.md", "# notes\n");
  expect(await decision(root, "git commit -m x")).toBe("allow");
});
