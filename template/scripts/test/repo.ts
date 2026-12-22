// what: a throwaway project with the real hook scripts and a stand-in verify that fails while src/broken.ts exists
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const home = mkdtempSync(join(tmpdir(), "ashstack-test-"));
process.on("exit", () => {
  rmSync(home, { recursive: true, force: true });
});

const inherited = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));
// what: with no identity configured, git guesses one on most Macs and fails on most Linux machines; here it always fails
const isolated = {
  ...inherited,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_COUNT: "1",
  GIT_CONFIG_KEY_0: "user.useConfigOnly",
  GIT_CONFIG_VALUE_0: "true",
};

export const scratchDir = () => mkdtempSync(join(home, "dir-"));

export const write = (root: string, file: string, text: string) => {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), text);
};

export const run = async (cwd: string, cmd: string[], input = "", env: Record<string, string> = {}) => {
  const proc = Bun.spawn(cmd, {
    cwd,
    env: { ...isolated, ...env },
    stdin: new Blob([input]),
    stdout: "pipe",
    stderr: "pipe",
  });
  const [out, code] = await Promise.all([new Response(proc.stdout).text(), proc.exited]);
  return { out: out.trim(), code };
};

export const commit = async (root: string) => {
  await run(root, ["git", "add", "-A"]);
  const { code } = await run(root, ["git", "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "work"]);
  if (code !== 0) throw new Error("the fixture could not commit");
};

export const project = async () => {
  const root = scratchDir();
  cpSync(join(import.meta.dir, ".."), join(root, "scripts"), { recursive: true });
  write(
    root,
    "scripts/verify.ts",
    'import { existsSync } from "node:fs";\nprocess.exit(existsSync("src/broken.ts") ? 1 : 0);\n'
  );
  write(root, "src/app.ts", "export const app = 1;\n");
  await run(root, ["git", "init", "-q"]);
  await commit(root);
  return root;
};
