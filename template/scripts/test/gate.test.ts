import { expect, test } from "bun:test";
import { join } from "node:path";

import { commit, project, run, scratchDir, write } from "./repo";

const stopHook = (root: string) => {
  const state = { TMPDIR: scratchDir() };
  return async () => (await run(root, ["bun", "scripts/gate.ts"], '{"session_id":"test"}', state)).out;
};

test.concurrent("committing broken code after a pass does not skip verification", async () => {
  const root = await project();
  const stop = stopHook(root);
  expect(await stop()).toBe("");

  write(root, "src/broken.ts", "broken\n");
  await commit(root);

  expect(JSON.parse(await stop()).decision).toBe("block");
});

test.concurrent("a session in a subfolder still finds the project", async () => {
  const root = await project();
  const { out } = await run(join(root, "src"), ["bun", "../scripts/gate.ts"], "{}", { TMPDIR: scratchDir() });
  expect(out).toBe("");
});

test.concurrent("gives up after five blocked attempts, says so once, then lets the turn end", async () => {
  const root = await project();
  write(root, "src/broken.ts", "broken\n");
  const stop = stopHook(root);
  const replies = await Array.fromAsync({ length: 7 }, stop);

  expect(replies.filter(reply => reply.includes("of 5"))).toHaveLength(5);
  expect(replies[5]).toContain("stopped blocking");
  expect(replies[6]).toBe("");
});
