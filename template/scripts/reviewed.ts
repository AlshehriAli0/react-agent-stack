// what: runs the full verify and, only when green, records the tree it ran on as reviewed
import { writeFileSync } from "node:fs";

import { contentTree, stampPath } from "./tree";

const tree = contentTree(".");
const verify = Bun.spawnSync(["bun", "run", "scripts/verify.ts"], { stdout: "inherit", stderr: "inherit" });

if (verify.exitCode !== 0) {
  console.error("\nreviewed: nothing recorded. Fix the failing checks, review the fix, then run `bun reviewed` again.");
  process.exit(1);
}

writeFileSync(stampPath("."), tree);
console.log("\nreviewed: this tree is recorded. Commit, push and PR commands pass until the code changes.");
