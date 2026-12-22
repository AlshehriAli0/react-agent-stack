import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { $ } from "bun";

import { planFile, planPin } from "./plan";

const PACKAGE = "@ashstack/create-react-agent";
const SKILLS_CLI = "skills@1.12.2";
const OWNED = [
  "AGENTS.md",
  "agent-docs/**/*",
  ".claude/skills/**/*",
  ".agents/skills/**/*",
  "scripts/**/*",
  ".claude/settings.json",
  ".codex/hooks.json",
  ".cursor/hooks.json",
];
const TOOLS = ["agent-device", "genie-react", "@genie-react/cli", "@ashstack/lint", "@ashstack/fmt"];

const readIfPresent = (path: string) => (existsSync(path) ? readFileSync(path, "utf8") : undefined);

const vendored = new Set(Object.keys((await Bun.file("skills-lock.json").json()).skills));
const isVendored = (file: string) => {
  const [, parent, skill = ""] = file.split("/");
  return parent === "skills" && vendored.has(skill);
};

const listOwned = (root: string) =>
  OWNED.flatMap(pattern => Array.from(new Bun.Glob(pattern).scanSync({ cwd: root, dot: true }))).filter(
    file => !isVendored(file)
  );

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

interface Manifest {
  scripts: Record<string, string>;
  devDependencies: Record<string, string>;
}

const manifestOf = async (template: string | undefined): Promise<Manifest> =>
  template === undefined ? { scripts: {}, devDependencies: {} } : await Bun.file(join(template, "package.json")).json();
const [latestManifest, scaffoldedManifest] = await Promise.all([manifestOf(latest), manifestOf(scaffolded)]);
const latestPins = latestManifest.devDependencies;
const scaffoldedPins = scaffoldedManifest.devDependencies;
const myPins: Record<string, string> = packageJson.devDependencies ?? {};

const toolSteps = TOOLS.filter(tool => latestPins[tool] !== undefined).map(tool => ({
  tool,
  step: planPin(myPins[tool], scaffoldedPins[tool], latestPins[tool]),
}));
const bumps = toolSteps.filter(({ step }) => step === "replace").map(({ tool }) => `${tool}@${latestPins[tool]}`);
kept.push(...toolSteps.filter(({ step }) => step === "keep").map(({ tool }) => tool));
if (bumps.length > 0) await $`bun add -d ${bumps}`;

const updated = await Bun.file("package.json").json();
for (const [name, command] of Object.entries(latestManifest.scripts)) {
  const step = planFile(updated.scripts[name], scaffoldedManifest.scripts[name], command);
  if (step === "replace") updated.scripts[name] = command;
  if (step === "keep") kept.push(`package.json script "${name}"`);
}
updated.ashstack = { version: latestVersion };
await Bun.write("package.json", `${JSON.stringify(updated, null, 2)}\n`);

console.log(`\nagent:update: ${scaffoldedVersion ?? "unknown"} → ${latestVersion}, ${changed} files updated.`);
if (kept.length > 0) {
  console.log(`Left alone because they were edited here — merge by hand if you want upstream's version:`);
  for (const file of kept) console.log(`  ${file}`);
}
