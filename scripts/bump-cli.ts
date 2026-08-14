// Bumps the CLI's version and prints the new one.
//
//   bun run scripts/bump-cli.ts patch|minor|major
//
// Not `npm version`. This is a bun workspace, and npm reifies a lockfile it does
// not own on the way past: the release workflow died on "invalid or damaged
// lockfile detected", then on "Cannot destructure property 'package' of
// 'node.target' as it is null", after having already written the new version.
// Editing the one field is the whole job.
//
// bun.lock is left alone on purpose. It records a workspace package's version and
// does not compare it, which is why `bun install --frozen-lockfile` passes today
// with 0.0.0 in the lockfile and 0.1.0 in the manifest.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const LEVELS = ["patch", "minor", "major"] as const;
type Level = (typeof LEVELS)[number];

const isLevel = (value: string | undefined): value is Level => LEVELS.includes(value as Level);

const level = process.argv[2];
if (!isLevel(level)) throw new Error(`the level must be one of ${LEVELS.join(", ")}, got ${String(level)}`);

const path = join(import.meta.dir, "..", "packages", "create-react-agent-stack", "package.json");
const manifest = JSON.parse(readFileSync(path, "utf8")) as { version: string };

const parts = manifest.version.split(".").map(Number);
const [major, minor, patch] = parts;
if (
  parts.length !== 3 ||
  major === undefined ||
  minor === undefined ||
  patch === undefined ||
  parts.some(Number.isNaN)
) {
  throw new Error(`${manifest.version} is not a three-part version`);
}

const next: Record<Level, number[]> = {
  patch: [major, minor, patch + 1],
  minor: [major, minor + 1, 0],
  major: [major + 1, 0, 0],
};

manifest.version = next[level].join(".");
writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(manifest.version);
