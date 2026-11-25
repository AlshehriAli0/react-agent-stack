// The judge's model family, run through the Claude Code CLI, for every call that must not
// come from the builder's: the judge, the acceptance driver and the bug planter.
//
// The CLI runs from a directory of its own with project settings only and no MCP server,
// and it is handed exactly the tools a caller names, so nothing reaches it but the
// prompt: not this repository's instructions, not the operator's, and not the parked
// apps on disk, which would give away which arm is which.

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";

import { filesUnder } from "./app.ts";
import { ARMS, CHECKS } from "./arms.ts";

export const JUDGE = CHECKS.model.judge;

// Everything that would let a reader recognise an arm rather than read its code.
// Without this the judge is scoring "can I tell which one is the scaffold".
const TELLS = new Set([
  "AGENTS.md",
  "CLAUDE.md",
  "DECISIONS.md",
  "README.md",
  "docs",
  "agent-docs",
  ".claude",
  ".agents",
  ".cursor",
  ".codex",
  "tooling",
  "scripts",
  "doctor.config.jsonc",
  "skills-lock.json",
  "node_modules",
  "ios",
  "android",
  ".expo",
  ".git",
  "assets",
]);

// Every name this project has had, and the build directory, whose path names the arm.
// Replaced with a word every codebase could contain.
const BUILD_PATH = new RegExp(`[\\w./~-]*ashstack-react-agent-eval/(?:${ARMS.join("|")})(?:-r\\d)?(?:/app)?`, "g");
const NAMES =
  /@ashstack\/create-react-agent|create-react-agent-stack|ashstack-react-agent|react-agent-stack|create-react-agent|ashstack|create-rn-agent-stack|rn-agent-stack|create-strict-native|strict-native|React Agent Stack|RN Agent Stack|Strict Native/gi;
const blind = (text: string) => text.replace(BUILD_PATH, ".").replace(NAMES, "app");

// The code a reader is shown, as paths relative to the tree.
export const codeFiles = (dir: string) =>
  filesUnder(dir, TELLS).filter(path => [".ts", ".tsx", ".json"].includes(extname(path)));

export const sourceTree = (dir: string, paths: string[]) =>
  blind(paths.map(path => `----- ${path}\n${readFileSync(join(dir, path), "utf8")}`).join("\n\n"));

type Call = {
  prompt: string;
  // A working directory the caller prepared and keeps; otherwise an empty one is made
  // and removed.
  cwd?: string;
  tools?: string;
  allowedTools?: string[];
  schema?: object;
  env?: Record<string, string>;
  timeoutMs?: number;
};

// The prompt goes in on stdin: whole source trees are far past what an argument can carry.
export const claude = async ({ prompt, cwd, tools = "", allowedTools = [], schema, env = {}, timeoutMs }: Call) => {
  const dir = cwd ?? mkdtempSync(join(tmpdir(), "judge-"));
  const proc = Bun.spawn(
    [
      "claude",
      "-p",
      "--model",
      JUDGE,
      "--setting-sources",
      "project",
      "--strict-mcp-config",
      "--tools",
      tools,
      ...(allowedTools.length > 0 ? ["--allowedTools", ...allowedTools, "--permission-mode", "dontAsk"] : []),
      ...(schema === undefined ? [] : ["--json-schema", JSON.stringify(schema)]),
      "--no-session-persistence",
      "--output-format",
      "json",
    ],
    {
      cwd: dir,
      stdin: new Blob([prompt]),
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, ...env, CLAUDE_CODE_DISABLE_TELEMETRY: "1" },
    }
  );
  const timer = timeoutMs === undefined ? undefined : setTimeout(() => proc.kill(), timeoutMs);
  const [stdout, stderr] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
  const code = await proc.exited;
  clearTimeout(timer);
  if (cwd === undefined) rmSync(dir, { recursive: true, force: true });
  if (code !== 0) throw new Error(`the CLI exited ${code}: ${stderr.slice(0, 300)}`);

  const outer = JSON.parse(stdout) as { result?: string; structured_output?: unknown; modelUsage?: object };
  // The CLI reports which models answered. A call that silently fell back to another
  // model is not the pinned model, and its answer is not recorded.
  const models = Object.keys(outer.modelUsage ?? {});
  if (models.length > 0 && !models.some(m => m.startsWith(JUDGE))) {
    throw new Error(`the answer came from ${models.join(", ")}, not ${JUDGE}`);
  }
  return outer.structured_output ?? objectIn(outer.result ?? "");
};

// The JSON object in an answer. One malformation is repaired rather than retried: a
// closing brace missing at the very end. Everything the answer contains is present and
// correct up to that point, and appending the closers a balanced scan says are missing
// changes no value. The scan tracks string literals, so a brace inside prose is not
// counted. Nothing else is repaired: guessing at what a model meant is manufacturing
// its answer.
const objectIn = (text: string): unknown => {
  const open = text.indexOf("{");
  const close = text.lastIndexOf("}");
  if (open === -1 || close <= open) throw new Error(`no JSON object in the answer: ${text.slice(0, 300)}`);
  const body = text.slice(open, close + 1);
  try {
    return JSON.parse(body);
  } catch (first) {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (const ch of body) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === "\\") {
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inString = !inString;
        continue;
      }
      if (inString) continue;
      if (ch === "{") depth++;
      else if (ch === "}") depth--;
    }
    if (inString || depth <= 0) throw first;
    const answer = JSON.parse(body + "}".repeat(depth));
    console.log(`  repaired an answer missing ${depth} closing brace${depth === 1 ? "" : "s"}`);
    return answer;
  }
};

// A malformed answer is retried with the same prompt, never a loosened one: a prompt
// softened to parse measures a different question from the one the other calls answered.
const ATTEMPTS = 3;

export const retried = async <T>(label: string, call: () => Promise<T>) => {
  const problems: string[] = [];
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      return await call();
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      problems.push(`attempt ${attempt}: ${why}`);
      console.log(`  ${label}: attempt ${attempt} of ${ATTEMPTS} failed — ${why.slice(0, 160)}`);
    }
  }
  throw new Error(`${label} did not parse in ${ATTEMPTS} attempts\n  ${problems.join("\n  ")}`);
};
