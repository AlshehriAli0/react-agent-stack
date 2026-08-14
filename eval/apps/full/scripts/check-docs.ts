// Docs structure check.
//
// The doc set is only worth anything if a pointer lands. A dead link or a label
// naming a file that does not exist costs the agent a read and then a guess, and
// neither shows up in lint, types or tests. So it is a command that fails.
//
// The label matters as much as the href: the agent follows the href once and
// remembers the label, and a remembered path that does not exist is how a
// pointer to nothing ends up quoted in a later file.

import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";

const DOCS = "docs";
const INDEX = join(DOCS, "index.md");
const TOC_REQUIRED_AT_LINES = 100;

const LINK = /\[([^\]]+)\]\(([^)\s]+)\)/g;

// A row names its doc as a plain backticked path from the project root, not as a
// markdown link. Eval 1 changed that: three runs resolved a link's `native-ui.md`
// against the project root instead of against docs/, so the rows became paths and
// the round-two score went 59 → 75. This regex was not changed with them, matched
// nothing, and every doc then reported "no row in docs/index.md" — the check was
// failing on a fresh scaffold while telling the truth about nothing.
const ROW = /^\|\s*`([^`]+)`\s*\|/;

const problems: string[] = [];
const files = [...new Bun.Glob("**/*.md").scanSync(DOCS)].sort();

const exists = (path: string) => existsSync(path);

const linked = new Set<string>();

for (const file of files) {
  const path = join(DOCS, file);
  const text = readFileSync(path, "utf8");
  const lines = text.split("\n");

  for (const match of text.matchAll(LINK)) {
    const label = match[1] ?? "";
    const href = match[2] ?? "";
    if (href.startsWith("http") || href.startsWith("#")) continue;

    const target = resolve(dirname(path), href.split("#")[0] ?? "");
    if (!exists(relative(process.cwd(), target))) {
      problems.push(`${file}: link to ${href} does not resolve`);
      continue;
    }

    // A label that looks like a path has to name a real doc, because the agent
    // follows the href once and remembers the label. Either convention is fine
    // — relative to this file, or from the docs root — but it has to resolve.
    const looksLikePath = /^`?\.{0,2}[\w./-]+\.md`?$/.test(label);
    if (!looksLikePath) continue;

    const cleaned = label.replaceAll("`", "");
    const fromHere = relative(process.cwd(), resolve(dirname(path), cleaned));
    const fromRoot = join(DOCS, cleaned);
    if (!exists(fromHere) && !exists(fromRoot)) {
      problems.push(`${file}: label \`${cleaned}\` names a file that does not exist (href ${href} is fine)`);
    }
  }

  if (lines.length > TOC_REQUIRED_AT_LINES && !text.includes("\n## Contents\n")) {
    problems.push(`${file}: ${lines.length} lines and no "## Contents" — a partial read cannot see its scope`);
  }

  // The index routes; it does not teach, so it has nothing to send you on to.
  if (file !== "index.md" && !text.includes("\n## Going deeper\n")) {
    problems.push(`${file}: no "## Going deeper" links to the official documentation`);
  }
}

// Every doc is reachable from the index, and every index row points at a doc.
const indexText = readFileSync(INDEX, "utf8");
for (const line of indexText.split("\n")) {
  const match = ROW.exec(line);
  // Rows are written from the project root so an agent can paste one straight into
  // a read. `files` comes from a glob over docs/, so drop the prefix to compare.
  if (match?.[1]) linked.add(match[1].replace(/^docs\//, ""));
}

for (const file of files) {
  if (file === "index.md") continue;
  const isFolderIndex = basename(file) === "index.md";
  const isSibling = file.includes("/") && !isFolderIndex;
  if (isSibling) continue;
  if (!linked.has(file)) problems.push(`${file}: no row in docs/index.md, so nothing points at it`);
}

for (const href of linked) {
  if (!exists(join(DOCS, href))) problems.push(`index.md: row points at ${href}, which does not exist`);
}

if (problems.length === 0) {
  console.log(`docs: ok (${files.length} files)`);
  process.exit(0);
}

for (const problem of problems) console.error(problem);
console.error(`\ndocs: ${problems.length} problems.`);
process.exit(1);
