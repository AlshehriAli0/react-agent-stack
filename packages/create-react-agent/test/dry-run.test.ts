import { afterEach, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { dryRun } from "../dry-run.ts";
import { EXPO_TEMPLATE } from "../scaffold.ts";
import { cleanUp, makeTemplate } from "./fixtures.ts";

afterEach(cleanUp);

const silent = <T>(_label: string, work: () => Promise<T>) => work();

const dryRunDirs = async () => (await readdir(tmpdir())).filter(entry => entry.startsWith("ashstack-react-agent-dry-"));

test("a dry run reports every step the real run has", async () => {
  const { templateDir } = await makeTemplate();
  const labels: string[] = [];

  await dryRun("demo", templateDir, (label, work) => {
    labels.push(label);
    return work();
  });

  expect(labels).toEqual([
    `Creating demo from Expo ${EXPO_TEMPLATE}`,
    "Merging package.json",
    "Installing packages",
    "Adding the stack",
    "Applying the ashStack react-agent template",
    "Running the gate",
  ]);
});

test("a dry run leaves nothing on disk", async () => {
  const { templateDir } = await makeTemplate();
  const before = await dryRunDirs();

  await dryRun("demo", templateDir, silent);

  expect(await dryRunDirs()).toEqual(before);
  expect(existsSync(join(process.cwd(), "demo"))).toBe(false);
});

test("a dry run cleans up even when a step fails", async () => {
  // A template with no tsconfig fails the completion check, which is the
  // closest thing to a mid-run failure that needs no network.
  const { templateDir } = await makeTemplate("{}");
  const before = await dryRunDirs();

  await expect(dryRun("demo", templateDir, silent)).rejects.toThrow();

  expect(await dryRunDirs()).toEqual(before);
});
