// A rehearsal of the real run.
//
// The same `scaffold()`, the same labels, the same completion check — only the
// process port is replaced, so nothing is downloaded, installed, or left on
// disk. That makes this worth something as a check: it exercises the real
// ordering rather than a script that prints what the ordering is supposed to be.
//
// What it cannot tell you is whether the network, the Expo template or the gate
// work, because those are exactly the parts being stood in for.

import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { CREATE_EXPO_APP, scaffold, type Reporter, type Runner } from "./scaffold.ts";

// Long enough to read. The real commands take between two seconds and two
// minutes, so any single number here is a lie; this one is honest about being a
// placeholder rather than pretending to be a duration.
const STEP_MS = 320;

const pause = () => new Promise(resolve => setTimeout(resolve, STEP_MS));

// Stands in for create-expo-app, the only command whose output the rest of the
// run reads. Everything else only has to not fail.
const simulate =
  (target: string): Runner =>
  async cmd => {
    await pause();
    if (!cmd.includes(CREATE_EXPO_APP)) return "";

    await mkdir(join(target, "src", "app"), { recursive: true });
    await writeFile(
      join(target, "package.json"),
      JSON.stringify({
        name: "dry-run",
        version: "1.0.0",
        dependencies: { expo: "~58.0.0", react: "19.3.0" },
        devDependencies: { "@types/react": "~19.3.0" },
      })
    );
    await writeFile(join(target, "tsconfig.json"), "{}");

    return "";
  };

export const dryRun = async (name: string, templateDir: string, report: Reporter) => {
  const root = await mkdtemp(join(tmpdir(), "ashstack-react-agent-dry-"));
  const target = join(root, name);

  try {
    await scaffold({ name, target, templateDir, allowRecentPackages: false, run: simulate(target), report });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
};
