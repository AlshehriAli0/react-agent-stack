// The Stop hook. Runs when a turn ends, on Claude Code and on Codex.
//
// Both harnesses accept the same output shape — {"decision":"block","reason":...}
// on stdout, exit 0 — so one script serves both.
//
// The attempt counter is OURS on purpose. Claude Code overrides the hook after 8
// consecutive blocks; Codex sets stop_hook_active once and never resets it, with
// no ceiling at all. Neither gives the 5-plus-3 shape, so we count ourselves,
// keyed on session id.
//
// Nothing here is referenced by the hook declaration except this path, which is
// what keeps Codex's trust hash stable while this file changes freely.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BLOCK_BUDGET = 5;
const STATE_DIR = join(tmpdir(), "react-agent-stack-gate");

// `released` is what stops the loop from restarting. Once the gate has given up
// and told the person, it must not re-arm on its own — otherwise the next turn
// begins a fresh five blocks and the cap has bought nothing.
type State = { attempts: number; budget: number; released: boolean; lastPassFingerprint: string | null };

const FRESH: State = { attempts: 0, budget: BLOCK_BUDGET, released: false, lastPassFingerprint: null };

const readInput = async (): Promise<Record<string, unknown>> => {
  try {
    return JSON.parse(await Bun.stdin.text());
  } catch {
    return {};
  }
};

// The input is whatever the harness sent, so the id is `unknown` and stringifying
// it blind turns an object into the literal "[object Object]" — one shared state
// file for every session rather than one each.
const sessionId = (input: Record<string, unknown>) => {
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

// A turn that changed no file cannot have broken anything, and answering a
// question is a turn like that. Skipping those is the difference between the
// gate costing 8s every turn and costing 8s only when it can find something.
//
// The status lines alone are not enough. They carry the path and the status
// code, never the contents, so a file edited on two turns running prints the
// same line both times and the turn that broke it would skip verify. Hashing
// costs ~1ms for a turn's worth of files, against a verify measured in seconds.
//
// `-z` because git quotes any path holding a space or a non-ASCII character,
// and `-uall` because an untracked directory otherwise collapses to one entry
// that does not change when a file inside it does.
//
// Not a git repo, or git unavailable: always run.
const fileHash = (path: string) => {
  try {
    return Bun.hash(readFileSync(path)).toString(36);
  } catch {
    return "0"; // deleted: the status line already changed
  }
};

// A change set this size is a missing .gitignore, not a turn's work. Reading it
// would cost 250ms and grow with the mistake, so skip the shortcut and run the
// checks — which is what the gate did before the fingerprint existed.
const TOO_MANY_TO_HASH = 1000;

const treeFingerprint = () => {
  const proc = Bun.spawnSync(["git", "status", "--porcelain", "-z", "-uall"], { stdout: "pipe", stderr: "pipe" });
  if (proc.exitCode !== 0) return null;

  const entries = proc.stdout.toString().split("\0").filter(Boolean);
  if (entries.length > TOO_MANY_TO_HASH) return null;

  // A rename prints its old path as a bare entry after the status line. That
  // entry has no status code, and the new path already carries the contents.
  const detail = entries.map(entry => (entry[2] === " " ? `${entry}:${fileHash(entry.slice(3))}` : entry));

  // Hashed down to one value because nothing reads this but the comparison on
  // the next turn. The state file stays 13 characters whatever the change set.
  return Bun.hash(detail.join("\n")).toString(36);
};

const allow = () => process.exit(0);

const block = (reason: string) => {
  console.log(JSON.stringify({ decision: "block", reason }));
  process.exit(0);
};

const input = await readInput();
const id = sessionId(input);
const state = loadState(id);
const fingerprint = treeFingerprint();

if (fingerprint !== null && fingerprint === state.lastPassFingerprint) allow();

const verify = Bun.spawnSync(["bun", "run", "scripts/verify.ts"], { stdout: "pipe", stderr: "pipe" });

if (verify.exitCode === 0) {
  saveState(id, { ...FRESH, lastPassFingerprint: fingerprint });
  allow();
}

// Already given up on this one. Stay quiet: the person has been told, and it is
// their call now. `bun rethink` is what puts the gate back.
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
    ].join("\n"),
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
  ].join("\n"),
);
