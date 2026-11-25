// Planted bugs, and whether each arm's own tests catch them.
//
//   bun run eval/scripts/mutants.ts                  # every parked arm
//   bun run eval/scripts/mutants.ts --arm=full --rep=2
//   bun run eval/scripts/mutants.ts --replant        # ask for new edits instead of reusing the kept ones
//
// Per target in checks.json mutants: a planter from the judge's family, shown the parked
// app's code with the tests left out and blinded as the judge's input is, answers with
// one edit that introduces the target's bug. The edit is applied to a copy of the parked
// app beside the arm's installed node_modules, and the arm's own test command runs on
// it. A bug counts if the copy still typechecks and the suite was green without it.
//
// The planter is the only model in this; the edit it chose is kept in
// eval/runs/<arm>[-r<k>]/mutants.json, so the tests can be re-run on the same mutants.

import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { copyApp, isTestFile, runTests, testCommandOf, typecheck } from "./app.ts";
import {
  appOf,
  type Arm,
  armsOption,
  CHECKS,
  type MutantTarget,
  parkedOf,
  type Rep,
  readJson,
  repOption,
  runFile,
  writeJson,
} from "./arms.ts";
import { claude, codeFiles, retried, sourceTree } from "./claude.ts";

type Plant = { target: string; file: string | null; find: string; replace: string; why: string };
type Status = "caught" | "missed" | "absent" | "does not compile" | "baseline red";
export type Mutants = {
  arm: Arm;
  rep: Rep;
  testCommand: string[] | null;
  baseline: { ok: boolean; tail: string };
  plants: Plant[];
  results: { target: string; status: Status; tail: string }[];
  caught: number;
  planted: number;
};

const promptFor = (
  source: string,
  target: MutantTarget
) => `You are planting one bug in a React Native codebase, to find out whether its tests notice. Its tests are not shown.

===== The codebase
${source}

===== The bug
${target.bug}

Find the code that is responsible for this behaviour and choose the smallest edit that introduces exactly this bug, in a
way a user of the app would notice. The edit has to leave the code valid TypeScript. If the codebase has no code for
this behaviour at all, say so rather than inventing a place.

Answer with JSON and nothing else:
{"file": "<path exactly as shown, or null if the codebase has no such code>",
 "find": "<a passage copied exactly from that file, occurring exactly once in it, a few lines at most>",
 "replace": "<what to put in its place>",
 "why": "<one sentence: what the edit breaks>"}`;

// The passage has to be in the real file exactly once, so the edit is unambiguous.
const plant = (dir: string, files: string[], source: string, target: MutantTarget): Promise<Plant> =>
  retried(`plant ${target.id}`, async () => {
    const answer = (await claude({ prompt: promptFor(source, target) })) as Partial<Plant>;
    const why = String(answer.why ?? "");
    if (answer.file === null || answer.file === undefined)
      return { target: target.id, file: null, find: "", replace: "", why };
    const file = answer.file.replace(/^\.?\//, "");
    if (!files.includes(file)) throw new Error(`${answer.file} is not in the codebase`);
    const [find, replace] = [String(answer.find ?? ""), String(answer.replace ?? "")];
    const count = readFileSync(join(dir, file), "utf8").split(find).length - 1;
    if (find === "" || count !== 1) throw new Error(`the passage occurs ${count} times in ${file}, not once`);
    if (replace === find) throw new Error("the replacement is the passage itself");
    return { target: target.id, file, find, replace, why };
  });

// A fresh copy of the parked app for each run, so no mutant can leak into another's.
const inCopy = async <T>(arm: Arm, rep: Rep, use: (copy: string) => Promise<T>) => {
  const copy = copyApp(parkedOf(arm, rep), appOf(arm, rep));
  try {
    return await use(copy);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
};

const tryMutant = (arm: Arm, rep: Rep, command: string[] | null, p: Plant) =>
  inCopy(arm, rep, async copy => {
    const result = (status: Status, tail: string) => ({ target: p.target, status, tail });
    if (p.file === null) return result("absent", p.why);
    const path = join(copy, p.file);
    const text = readFileSync(path, "utf8");
    if (text.split(p.find).length !== 2)
      throw new Error(`${arm} r${rep} ${p.target}: the kept edit no longer applies; run --replant`);
    writeFileSync(path, text.replace(p.find, p.replace));
    const types = await typecheck(arm, copy);
    if (!types.ok) return result("does not compile", types.tail);
    if (command === null) return result("missed", "the arm has no tests");
    const tests = await runTests(copy, command);
    return result(tests.ok ? "missed" : "caught", tests.tail);
  });

const mutate = async (arm: Arm, rep: Rep) => {
  const dir = parkedOf(arm, rep);
  // Each copy borrows the live app's node_modules, which fits the parked source only while
  // both have the same package.json; a change that adds or removes a package breaks that.
  const manifest = (app: string) => readFileSync(join(app, "package.json"), "utf8");
  if (manifest(dir) !== manifest(appOf(arm, rep)))
    throw new Error(`${arm} r${rep}: the parked package.json is not the live app's; run mutants before the changes`);
  const out = runFile(arm, "mutants.json", rep);
  const command = testCommandOf(dir);
  const files = codeFiles(dir).filter(path => !isTestFile(path));
  const source = sourceTree(dir, files);
  const kept = process.argv.includes("--replant") ? null : readJson<Mutants>(out);

  // The unmutated copy has to typecheck and pass its suite, or no mutant can say anything.
  // It and the planting share nothing, so they run at once.
  const unmutated = (copy: string) =>
    typecheck(arm, copy).then(types =>
      !types.ok || command === null
        ? { ok: types.ok, tail: types.ok ? "no tests" : types.tail }
        : runTests(copy, command)
    );
  const [baseline, plants] = await Promise.all([
    inCopy(arm, rep, unmutated),
    Promise.all(
      CHECKS.mutants.targets.map(
        target => kept?.plants.find(p => p.target === target.id) ?? plant(dir, files, source, target)
      )
    ),
  ]);

  // One after another within an arm: a mutant's verdict is a test run, and test runs that
  // compete for the CPU can time out into a catch that no test made.
  const results: Mutants["results"] = [];
  for (const p of plants) {
    const red: Status = p.file === null ? "absent" : "baseline red";
    results.push(baseline.ok ? await tryMutant(arm, rep, command, p) : { target: p.target, status: red, tail: "" });
  }
  const planted = results.filter(r => r.status === "caught" || r.status === "missed").length;
  const caught = results.filter(r => r.status === "caught").length;
  writeJson(out, { arm, rep, testCommand: command, baseline, plants, results, caught, planted } satisfies Mutants);
  console.log(`${arm} r${rep}: planted bugs caught by the arm's own tests: ${caught} of ${planted}`);
  for (const r of results) console.log(`  ${r.target.padEnd(16)} ${r.status}`);
};

const rep = repOption();
// The arms share nothing, so they run at once.
await Promise.all(
  armsOption()
    .filter(arm => existsSync(parkedOf(arm, rep)))
    .map(arm => mutate(arm, rep))
);
