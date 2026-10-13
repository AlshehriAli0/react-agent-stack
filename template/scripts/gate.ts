import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BLOCK_BUDGET = 5;
const STATE_DIR = join(tmpdir(), "ashstack-gate");

type State = { attempts: number; budget: number; released: boolean; lastPassFingerprint: string | null };

const FRESH: State = { attempts: 0, budget: BLOCK_BUDGET, released: false, lastPassFingerprint: null };

const sessionId = async () => {
  const input: Record<string, unknown> = await Bun.stdin.json().catch(() => ({}));
  const raw = input.session_id ?? input.sessionId;
  return (typeof raw === "string" ? raw : "default").replace(/[^\w-]/g, "");
};

const statePath = (id: string) => join(STATE_DIR, `${id}.json`);

const loadState = (id: string): State => {
  try {
    return { ...FRESH, ...JSON.parse(readFileSync(statePath(id), "utf8")) };
  } catch {
    return { ...FRESH };
  }
};

const saveState = (id: string, state: State) => {
  mkdirSync(STATE_DIR, { recursive: true });
  writeFileSync(statePath(id), JSON.stringify(state));
};

const fileHash = (path: string) => {
  try {
    return Bun.hash(readFileSync(path)).toString(36);
  } catch {
    return "0";
  }
};

const TOO_MANY_TO_HASH = 1000;

const treeFingerprint = () => {
  const proc = Bun.spawnSync(["git", "status", "--porcelain", "-z", "-uall"], { stdout: "pipe", stderr: "pipe" });
  if (proc.exitCode !== 0) return null;

  const entries = proc.stdout.toString().split("\0").filter(Boolean);
  if (entries.length > TOO_MANY_TO_HASH) return null;

  const detail = entries.map(entry => (entry[2] === " " ? `${entry}:${fileHash(entry.slice(3))}` : entry));

  return Bun.hash(detail.join("\n")).toString(36);
};

const allow = () => process.exit(0);

const block = (reason: string) => {
  console.log(JSON.stringify({ decision: "block", reason }));
  process.exit(0);
};

const id = await sessionId();
const state = loadState(id);
const fingerprint = treeFingerprint();

if (fingerprint !== null && fingerprint === state.lastPassFingerprint) allow();

const verify = Bun.spawnSync(["bun", "run", "scripts/verify.ts"], { stdout: "pipe", stderr: "pipe" });

if (verify.exitCode === 0) {
  saveState(id, { ...FRESH, lastPassFingerprint: fingerprint });
  allow();
}

if (state.released) allow();

const output = [verify.stdout.toString(), verify.stderr.toString()].filter(Boolean).join("\n").trim();
const attempts = state.attempts + 1;

if (attempts > state.budget) {
  saveState(id, { ...state, attempts: 0, released: true, lastPassFingerprint: null });
  block(
    [
      `The checks still fail after ${state.budget} attempts, so the gate has stopped blocking.`,
      "",
      "Do not try another fix. Tell the person, in plain language they can act on:",
      "  1. what is broken, described by what they would see rather than by the error text",
      "  2. what you tried",
      "  3. what you would need in order to fix it",
      "",
      "If they ask you to keep going, run `bun rethink` first. That grants three more",
      "attempts, and it is only worth spending on an approach genuinely different from",
      "the ones that already failed.",
      "",
      output,
    ].join("\n")
  );
}

saveState(id, { ...state, attempts, lastPassFingerprint: null });

const remaining = state.budget - attempts;
block(
  [
    `\`bun verify\` failed. Attempt ${attempts} of ${state.budget}${remaining === 0 ? " — this was the last one" : ""}.`,
    "",
    "Fix the cause, not the symptom. Never reach for `as any`, a non-null `!`, an empty",
    "catch, or a suppression: those are themselves errors here, and a rule you cannot",
    "satisfy honestly is one to report rather than dodge.",
    "",
    output,
  ].join("\n")
);
