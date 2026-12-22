// what: shows every change since a commit or tree, new files included, and leaves the index alone
import { contentTree } from "./tree";

const { exitCode } = Bun.spawnSync(["git", "diff", process.argv[2] ?? "HEAD", contentTree(".")], {
  stdout: "inherit",
  stderr: "inherit",
});
process.exit(exitCode);
