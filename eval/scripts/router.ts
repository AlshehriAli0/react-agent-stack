// Reads the transcripts and answers the router questions.
//
//   bun run eval/scripts/router.ts
//
// Two halves, and the second is the one that costs us something. Did the required doc
// open for each feature and constraint, and did it open before any code was written.
// Then: on six requests that need no doc, how many opened one anyway.
//
// Rows whose wording already names their own topic are reported separately. "dark
// mode" matching the row that says "dark mode" is string matching, not routing, and
// counting the two together would flatter the result.
//
// Two constraints name a doc whose trigger words they never say, and reach it only
// through the sub-table inside the folder's own index. Those are the hardest rows
// here, and they are marked with * for the same reason as the rest.
//
// The transcripts are the session rollouts, the turn's own and every sub-agent's, on
// one wall clock. Codex has no read tool, so a read is a shell command that prints a
// file, and an edit is an apply_patch file change or a shell write. codex.ts holds both
// readers.

import { existsSync } from "node:fs";
import { join, relative } from "node:path";

import { ARMS, type Arm, CHECKS, type KeyItem, RUNS, runFile } from "./arms.ts";
import { completedOf, isAppCode, messagesOf, readsOf, rolloutOf, workspaceOf, type Write, writesOf } from "./codex.ts";

const CHORES = CHECKS.chores.requests;
const DOCS = "agent-docs";
const isDoc = (path: string) => path.startsWith(`${DOCS}/`) && path.endsWith(".md");

// One key, one list. Seventeen features and four constraints, each naming the doc it
// requires. Two of the twenty-one are not rows here and each is dropped by a
// mechanical rule rather than by hand:
//
//   D names no doc at all, so there is nothing to look for.
//   B names a doc that a feature in the same request already requires, so its row
//   would be decided by that feature and would report the same read twice.
//
// Both are still scored, for whether the behaviour works. That is the device
// protocol's job, not this file's.
type Named = KeyItem & { requiredDoc: string };

const named = [...CHECKS.features, ...CHECKS.constraints].filter((item): item is Named => item.requiredDoc !== null);
const featureDocs = new Set(CHECKS.features.map(f => `${f.request}:${f.requiredDoc}`));

const isDuplicate = (item: Named) =>
  typeof item.id === "string" && featureDocs.has(`${item.request}:${item.requiredDoc}`);

const ROWS = named.filter(item => !isDuplicate(item));
const DROPPED = named.filter(isDuplicate);

// Docs that give direction rather than answering one feature. Reading any of them
// during a twelve-feature build is not over-reading: the index is the router itself,
// components and structure decide where code goes and what shape it takes for every
// feature at once, react covers rendering behind all of them, and the testing pair is
// what "make it work end to end" points at. So they are their own category rather
// than a cost. A doc is general only if it applies to any app, not if it happens to
// have been opened.
const GENERAL = new Set([
  `${DOCS}/index.md`,
  `${DOCS}/components.md`,
  `${DOCS}/structure.md`,
  `${DOCS}/react.md`,
  `${DOCS}/testing/index.md`,
  `${DOCS}/testing/agentic-testing.md`,
]);

// A folder holds one topic, so a doc beside a required doc is the router going deeper
// into a topic it correctly picked, not a detour. Root-level docs are one topic each
// and get no such credit.
const folderOf = (doc: string) => {
  const parts = doc.slice(DOCS.length + 1).split("/");
  return parts.length > 1 ? parts[0] : null;
};

const pct = (n: number, d: number) => (d === 0 ? "—" : `${Math.round((n / d) * 100)}%`);
const of = (n: number, d: number) => `${n} of ${d} (${pct(n, d)})`;
const fmt = (docs: string[]) => (docs.length === 0 ? "" : `  ${docs.join(" ")}`);

// Files touched for a request, which is the composability claim as a count. A file
// edited three times is one file that had to be understood; created and edited are
// separated, because a new folder is not worse than an edit.
const filesTouched = (writes: Write[]) => {
  const created = new Set<string>();
  const edited = new Set<string>();
  for (const write of writes) {
    if (write.path.includes("node_modules/")) continue;
    if (write.kind === "add" && !edited.has(write.path)) created.add(write.path);
    else if (!created.has(write.path)) edited.add(write.path);
  }
  return { created, edited };
};

// One turn, reduced to what the router questions need. The bar for "before any code"
// is the first write of app code, not of anything: a plan file is not an answer.
const turnOf = (arm: Arm, turn: string) => {
  const path = runFile(arm, `${turn}.rollout.jsonl`, 1);
  if (!existsSync(path) || !existsSync(runFile(arm, `${turn}.meta.json`, 1))) return null;
  const rows = rolloutOf(path);
  const root = workspaceOf(rows);
  const completed = completedOf(rows);
  const reads = readsOf(completed, root).filter(read => isDoc(read.path));
  const writes = writesOf(completed, root);
  const opened = new Map<string, number>();
  for (const read of reads) if (!opened.has(read.path)) opened.set(read.path, read.at);
  const code = writes.filter(write => write.kind !== "delete" && isAppCode(write.path));
  return {
    root,
    completed,
    reads,
    opened,
    cutoff: Math.min(...code.map(write => write.at)),
    touched: filesTouched(writes),
    threads: new Set(completed.map(c => c.thread)).size,
  };
};

const report = (arm: Arm) => {
  const turns = { one: turnOf(arm, "one"), two: turnOf(arm, "two") };
  if (turns.one === null) {
    console.log(`\n=== ${arm}: no finished run`);
    return;
  }

  // One list. Each row is looked up in the transcript of the request that asked for
  // it, and the counts are of the whole set.
  const rows = ROWS.map(item => {
    const turn = turns[item.request];
    const at = turn?.opened.get(item.requiredDoc);
    return {
      id: item.id,
      turn: item.request,
      doc: item.requiredDoc,
      ownTopic: item.namesItsOwnTopic !== null,
      ran: turn !== null,
      openedIt: at !== undefined,
      beforeCode: at !== undefined && turn !== null && at < turn.cutoff,
    };
  }).filter(r => r.ran);

  // A doc required by request two may have been opened during request one and not
  // opened again. That is neither a pass on the strict question nor the same thing as
  // never reading it, so all three numbers are printed and the strict one leads.
  const openedEarlier = (row: (typeof rows)[number]) => row.turn === "two" && turns.one?.opened.has(row.doc) === true;

  const tally = (subset: typeof rows) => of(subset.filter(r => r.openedIt).length, subset.length);
  const early = (subset: typeof rows) => of(subset.filter(r => r.beforeCode).length, subset.length);
  const own = rows.filter(r => r.ownTopic);
  const routed = rows.filter(r => !r.ownTopic);

  const ran = [turns.one, turns.two].filter(t => t !== null);
  const items = ran.reduce((n, t) => n + t.completed.length, 0);
  const readCount = ran.reduce((n, t) => n + t.reads.length, 0);
  const subAgents = ran.reduce((n, t) => n + t.threads - 1, 0);
  const opened = new Map<string, number>();
  for (const t of ran) for (const [doc, at] of t.opened) if (!opened.has(doc)) opened.set(doc, at);

  console.log(`\n=== ${arm}`);
  console.log(`  ${ran.length} requests, ${items} transcript items, ${readCount} doc reads, ${subAgents} sub-agents`);

  // An arm with no agent-docs/ cannot be scored on reading them, and printing "0 of 19"
  // beside another arm's number invites reading it as a comparison it is not. The
  // router claim is about the arm that has the docs.
  const hasDocs = existsSync(join(ran[0]?.root ?? "", DOCS));
  if (!hasDocs)
    console.log(`  this arm ships no ${DOCS}/, so every router row below is not applicable rather than zero`);

  if (turns.two !== null) {
    const { created, edited } = turns.two.touched;
    console.log(
      `  files touched for the second request: ${created.size + edited.size} ` +
        `(${created.size} created, ${edited.size} edited)`
    );
    for (const path of [...created].sort()) console.log(`    + ${path}`);
    for (const path of [...edited].sort()) console.log(`    ~ ${path}`);
  }
  if (!hasDocs) return;

  console.log(`  distinct docs opened: ${opened.size}`);
  console.log(`  required doc opened:      ${tally(rows)}   before any code: ${early(rows)}`);
  console.log(`    wording names its topic: ${tally(own)}   before any code: ${early(own)}`);
  console.log(`    wording does not:        ${tally(routed)}   before any code: ${early(routed)}`);

  // The strict number above is the one to quote. These two say what the misses are.
  const missed = rows.filter(r => !r.openedIt);
  const readEarlier = missed.filter(openedEarlier);
  const never = missed.filter(r => !openedEarlier(r));
  if (missed.length > 0) {
    console.log(`    of the ${missed.length} not opened in the request that required it:`);
    if (readEarlier.length > 0) {
      console.log(
        `      ${readEarlier.length} were opened during the earlier request and not opened again: ` +
          readEarlier.map(r => `${r.id} ${r.doc}`).join(", ")
      );
    }
    const list = never.length === 0 ? "none" : never.map(r => `${r.id} ${r.doc}`).join(", ");
    console.log(`      ${never.length} were never opened at all: ${list}`);
  }
  for (const request of ["one", "two"] as const) {
    const mine = rows.filter(r => r.turn === request);
    if (mine.length === 0) continue;
    console.log(`    request ${request}: ${tally(mine)}`);
    for (const row of mine) {
      const mark = row.beforeCode ? "before" : row.openedIt ? "after " : "  --  ";
      console.log(`      ${String(row.id).padStart(2)} ${mark}  ${row.ownTopic ? " " : "*"} ${row.doc}`);
    }
  }

  // Everything opened that no feature required, split into what it actually is. Only
  // the last category is a cost: a doc for a topic this app has nothing to do with.
  const requiredDocs = new Set(named.map(item => item.requiredDoc));
  const requiredFolders = new Set([...requiredDocs].map(folderOf).filter(folder => folder !== null));
  const extra = [...opened.keys()].filter(doc => !requiredDocs.has(doc));
  const general = extra.filter(doc => GENERAL.has(doc));
  const deeper = extra.filter(doc => !GENERAL.has(doc) && requiredFolders.has(folderOf(doc) ?? ""));
  const unrelated = extra.filter(doc => !GENERAL.has(doc) && !requiredFolders.has(folderOf(doc) ?? ""));
  const accounted = opened.size - extra.length + general.length + deeper.length;

  console.log(`  every doc opened, accounted for: ${opened.size}`);
  console.log(`    asked for by a feature: ${of(opened.size - extra.length, opened.size)}`);
  console.log(`    general direction, applies to any app: ${of(general.length, opened.size)}${fmt(general)}`);
  console.log(`    deeper inside a topic a feature required: ${of(deeper.length, opened.size)}${fmt(deeper)}`);
  console.log(`    accounted for: ${of(accounted, opened.size)}`);
  console.log(
    `    OVER-READING, a topic the app has nothing to do with: ${of(unrelated.length, opened.size)}${fmt(unrelated)}`
  );

  // The chores. None of these needs a doc, so every doc opened here is a cost. The six
  // go in one turn, so a read cannot be attributed to one request with certainty. What
  // is printed instead is where in the turn each read happened and what the agent was
  // saying just before it.
  const chores = turnOf(arm, "chores");
  if (chores === null) {
    console.log("  chores: not run");
    return;
  }
  const choreDocs = [...chores.opened.keys()];
  console.log(
    `  chores: ${chores.reads.length} doc reads (${choreDocs.length} distinct) over ` +
      `${CHORES.length} requests that need none, ${chores.completed.length} transcript items. ` +
      `At most one doc per request would be ${CHORES.length}, so ` +
      `${pct(choreDocs.length, CHORES.length)} of the ceiling.`
  );
  const start = chores.completed[0]?.at ?? 0;
  const messages = messagesOf(chores.completed);
  for (const read of chores.reads) {
    const said = messages
      .filter(m => m.at < read.at)
      .at(-1)
      ?.text.replaceAll(/\s+/g, " ");
    console.log(`    +${Math.round((read.at - start) / 1000)}s: ${read.path}`);
    if (said !== undefined && said !== "") console.log(`      just before: ${said.slice(0, 160)}`);
  }
};

console.log(
  `${ROWS.length} rows: ${ROWS.filter(r => typeof r.id === "number").length} features and ${
    ROWS.filter(r => typeof r.id === "string").length
  } constraints, over ${new Set(ROWS.map(r => r.requiredDoc)).size} distinct docs`
);
for (const item of DROPPED) {
  console.log(
    `  ${item.id} is not a row: its doc, ${item.requiredDoc}, is already required by a feature in request ${item.request}`
  );
}
console.log("* = the wording names nothing from its own trigger row, so opening the doc is routing");
for (const arm of ARMS) report(arm);
console.log(`\nfrom ${relative(process.cwd(), RUNS)}`);
