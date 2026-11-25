#!/usr/bin/env bun
//
// The process shell. Argv in, exit code out — everything else is `scaffold()`,
// which is where the tests are.

import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { diagnose } from "./diagnose.ts";
import { dryRun } from "./dry-run.ts";
import { nameProblem, parse, usage } from "./flags.ts";
import { CommandFailed, EXPO_TEMPLATE, scaffold } from "./scaffold.ts";
import { ask, banner, bold, dim, failure, heading, note, platforms, task } from "./ui.ts";

const scriptDir = dirname(fileURLToPath(import.meta.url));

// Published, the template sits inside this package; in the repo it is two levels
// up. Checking both keeps `bun run` from the checkout working.
const templateDir = [join(scriptDir, "template"), resolve(scriptDir, "../../template")].find(dir =>
  existsSync(join(dir, "AGENTS.md"))
);

// A declaration, not an arrow const: TypeScript only narrows on a `never` return
// for a declared function, so as an arrow every check below it would still see
// `string | undefined`.
function die(message: string): never {
  failure(message);
  process.exit(1);
}

const parsed = parse(process.argv.slice(2));

banner();

// "default@sdk-57" is the template argument, not something to read. The SDK number
// is the part that means anything on a line about what you are getting.
platforms(`iOS and Android, Expo ${EXPO_TEMPLATE.split("@")[1]?.replace("sdk-", "SDK ") ?? ""}`);

if (!parsed.ok) die(parsed.message);

// Opt-in, never automatic. `minimumReleaseAge` is a supply-chain guard someone
// turned on deliberately, so the most this flag does is let them say "yes, this
// once" without editing their bunfig.
const allowRecentPackages = parsed.flags.has("allow-recent-packages");

// Everything the real run does except touch the network or your disk, so the
// output can be looked at without committing to a project.
const isDryRun = parsed.flags.has("dry-run");

// Asked rather than required, because the audience here is someone who has not
// typed a terminal argument before. Re-asking beats dying on a typo when the
// only cost of a bad answer is one more line, and a rehearsal offers a name so
// pressing enter is a complete answer.
const askForName = (fallback: string | undefined): string => {
  const suffix = fallback === undefined ? "" : ` (${fallback})`;

  for (let attempt = 0; attempt < 3; attempt++) {
    const answer = ask(`What should the app be called?${suffix}`);
    // No terminal to ask, or the person pressed Ctrl-D.
    if (answer === null) return fallback ?? die(usage());
    if (answer === "") {
      if (fallback !== undefined) return fallback;
      continue;
    }

    const problem = nameProblem(answer);
    if (problem === null) return answer;
    failure(problem);
  }

  return fallback ?? die("No usable name after three tries.");
};

const name = parsed.name ?? askForName(isDryRun ? "my-react-agent-app" : undefined);

const target = resolve(process.cwd(), name);
if (!isDryRun && existsSync(target)) die(`${target} already exists.`);
if (!templateDir) die("Could not find the template directory next to this script.");

if (isDryRun) {
  note("Dry run — nothing is downloaded, installed, or written here.\n");
  await dryRun(name, templateDir, task);
  heading(`${name} would be ready.`);
  note("Run it without --dry-run to build the project for real.");
  console.log("");
  process.exit(0);
}

let uncommitted: string | null = null;

try {
  ({ uncommitted } = await scaffold({ name, target, templateDir, allowRecentPackages, report: task }));
} catch (error) {
  // Either a project or nothing. A run that stops halfway leaves a directory that
  // starts, looks like a real app, and is mostly Expo's demo — which is worse than
  // no directory for someone who cannot read the failure. Safe to remove: this
  // command refuses to start when the path already exists, so everything here
  // arrived in the last few seconds.
  await rm(target, { recursive: true, force: true });

  if (!(error instanceof CommandFailed)) throw error;

  const advice = diagnose(error.output, { name, expoTemplate: EXPO_TEMPLATE });
  if (advice) {
    console.error(`\n${dim(error.output)}`);
    die(advice.lines.map(line => (line.startsWith("create-react-agent") ? bold(line) : line)).join("\n  "));
  }

  console.error(`\n${error.output}\n`);
  die(`${name} was not finished. The output above is the reason.`);
}

heading(`${name} is ready.`);
// A project that could not be committed is still a project. Said once, without
// advice: whoever sees this knows what git wants better than this line does.
if (uncommitted !== null) note(`Not committed: ${uncommitted}`);
note(`cd ${name}`);
note("bun ios        build and run on a device");
note("bun verify     lint, format, types, tests, config, patches, docs, legend, compiler");
console.log(`\n  ${dim("Point your agent at AGENTS.md. It reads agent-docs/index.md from there.")}\n`);
