import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { $ } from "bun";

import { planFile } from "./plan";

const PACKAGE = "@ashstack/create-react-agent";
const SKILLS_CLI = "skills@1.9.0";
const OWNED = ["agent-docs", ".claude/skills", ".agents/skills"];
const CLIS = ["agent-device", "genie-react", "@genie-react/cli"];

const readIfPresent = (path: string) => (existsSync(path) ? readFileSync(path, "utf8") : undefined);

const vendored = new Set(Object.keys((await Bun.file("skills-lock.json").json()).skills));
const isVendored = (file: string) => {
  const [, parent, skill = ""] = file.split("/");
  return parent === "skills" && vendored.has(skill);
};

const listOwned = (root: string) =>
  OWNED.flatMap(dir =>
    existsSync(join(root, dir))
      ? [...new Bun.Glob("**/*").scanSync({ cwd: join(root, dir), dot: true })].map(file => join(dir, file))
      : []
  ).filter(file => !isVendored(file));

const fetchTemplate = async (version: string) => {
  const dir = mkdtempSync(join(tmpdir(), "agent-update-"));
  await $`npm pack ${PACKAGE}@${version} --pack-destination ${dir}`.quiet();
  const tarball = readdirSync(dir).find(file => file.endsWith(".tgz")) ?? "";
  await $`tar -xzf ${join(dir, tarball)} -C ${dir}`.quiet();
  return join(dir, "package", "template");
};

const packageJson = await Bun.file("package.json").json();
const scaffoldedVersion: string | undefined = packageJson.ashstack?.version;
const latestVersion = (await $`npm view ${PACKAGE} version`.text()).trim();

const [latest, scaffolded] = await Promise.all([
  fetchTemplate(latestVersion),
  scaffoldedVersion === undefined ? undefined : fetchTemplate(scaffoldedVersion),
]);

const files = new Set([...listOwned(latest), ...(scaffolded === undefined ? [] : listOwned(scaffolded))]);
const kept: string[] = [];
let changed = 0;

for (const file of files) {
  const next = readIfPresent(join(latest, file));
  const step = planFile(readIfPresent(file), scaffolded && readIfPresent(join(scaffolded, file)), next);
  if (step === "keep") kept.push(file);
  if (step === "remove") rmSync(file);
  if (step === "replace" && next !== undefined) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, next);
  }
  if (step === "remove" || step === "replace") changed++;
}

await $`bunx ${SKILLS_CLI} update -p -y`;

const pinsOf = async (template: string | undefined): Promise<Record<string, string>> =>
  template === undefined ? {} : (await Bun.file(join(template, "package.json")).json()).devDependencies;
const [latestPins, scaffoldedPins] = await Promise.all([pinsOf(latest), pinsOf(scaffolded)]);
const myPins: Record<string, string> = packageJson.devDependencies ?? {};

const cliSteps = CLIS.filter(cli => latestPins[cli] !== undefined).map(cli => ({
  cli,
  step: planFile(myPins[cli], scaffoldedPins[cli], latestPins[cli]),
}));
const bumps = cliSteps.filter(({ step }) => step === "replace").map(({ cli }) => `${cli}@${latestPins[cli]}`);
kept.push(...cliSteps.filter(({ step }) => step === "keep").map(({ cli }) => cli));
if (bumps.length > 0) await $`bun add -d ${bumps}`;

const updated = await Bun.file("package.json").json();
updated.ashstack = { version: latestVersion };
await Bun.write("package.json", `${JSON.stringify(updated, null, 2)}\n`);

console.log(`\nagent:update: ${scaffoldedVersion ?? "unknown"} → ${latestVersion}, ${changed} files updated.`);
if (kept.length > 0) {
  console.log(`Left alone because they were edited here — merge by hand if you want upstream's version:`);
  for (const file of kept) console.log(`  ${file}`);
}
