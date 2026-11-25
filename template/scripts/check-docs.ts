import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

const DOCS = "agent-docs";
const INDEX = join(DOCS, "index.md");
const TOC_REQUIRED_AT_LINES = 100;

const LINK = /\[([^\]]+)\]\(([^)\s]+)\)/g;

const ROW = /^\|\s*`([^`]+)`\s*\|/;

const problems: string[] = [];
const files = [...new Bun.Glob("**/*.md").scanSync(DOCS)].sort();

for (const file of files) {
  const path = join(DOCS, file);
  const text = readFileSync(path, "utf8");
  const lines = text.split("\n");

  for (const match of text.matchAll(LINK)) {
    const label = match[1] ?? "";
    const href = match[2] ?? "";
    if (href.startsWith("http") || href.startsWith("#")) continue;

    if (!existsSync(resolve(dirname(path), href.split("#")[0] ?? ""))) {
      problems.push(`${file}: link to ${href} does not resolve`);
      continue;
    }

    const looksLikePath = /^`?\.{0,2}[\w./-]+\.md`?$/.test(label);
    if (!looksLikePath) continue;

    const cleaned = label.replaceAll("`", "");
    if (!existsSync(resolve(dirname(path), cleaned)) && !existsSync(join(DOCS, cleaned))) {
      problems.push(`${file}: label \`${cleaned}\` names a file that does not exist (href ${href} is fine)`);
    }
  }

  if (lines.length > TOC_REQUIRED_AT_LINES && !text.includes("\n## Contents\n")) {
    problems.push(`${file}: ${lines.length} lines and no "## Contents" — a partial read cannot see its scope`);
  }

  if (file !== "index.md" && !text.includes("\n## Going deeper\n")) {
    problems.push(`${file}: no "## Going deeper" links to the official documentation`);
  }
}

const linked = new Set<string>();
for (const line of readFileSync(INDEX, "utf8").split("\n")) {
  const match = ROW.exec(line);
  if (match?.[1]) linked.add(match[1].replace(`${DOCS}/`, ""));
}

for (const file of files) {
  if (file === "index.md") continue;
  const isSibling = file.includes("/") && basename(file) !== "index.md";
  if (isSibling) continue;
  if (!linked.has(file)) problems.push(`${file}: no row in agent-docs/index.md, so nothing points at it`);
}

for (const href of linked) {
  if (!existsSync(join(DOCS, href))) problems.push(`index.md: row points at ${href}, which does not exist`);
}

if (problems.length === 0) {
  console.log(`docs: ok (${files.length} files)`);
  process.exit(0);
}

for (const problem of problems) console.error(problem);
console.error(`\ndocs: ${problems.length} problems.`);
process.exit(1);
