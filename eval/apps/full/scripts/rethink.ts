// Grants three more gate attempts after the five have run out.
//
// Three, not more, because Claude Code overrides a Stop hook after 8 consecutive
// blocks and 5 + 3 is exactly that ceiling. There is no room above it.
//
// Run by the agent only when the person has asked it to keep going, and only for
// an approach genuinely different from the ones that already failed.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const STATE_DIR = join(tmpdir(), "rn-agent-stack-gate");
const EXTRA = 3;

mkdirSync(STATE_DIR, { recursive: true });

const files = readdirSync(STATE_DIR).filter((f: string) => f.endsWith(".json"));
if (files.length === 0) {
  console.log("Nothing to grant: the gate has not exhausted its attempts.");
  process.exit(0);
}

for (const file of files) {
  const path = join(STATE_DIR, file);
  const state = JSON.parse(readFileSync(path, "utf8"));
  writeFileSync(path, JSON.stringify({ ...state, attempts: 0, budget: EXTRA, released: false }));
}

console.log(
  `${EXTRA} more attempts granted. Change the approach — repeating a fix that already failed is not a new attempt.`,
);
