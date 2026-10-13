import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const STATE_DIR = join(tmpdir(), "ashstack-gate");
const EXTRA = 3;

mkdirSync(STATE_DIR, { recursive: true });

const files = readdirSync(STATE_DIR).filter(file => file.endsWith(".json"));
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
  `${EXTRA} more attempts granted. Change the approach — repeating a fix that already failed is not a new attempt.`
);
