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
// The transcripts are `codex exec --json` streams. Codex has no structured read tool:
// a read is a shell command that prints a file, and an edit is a file_change item
// from apply_patch or a shell redirect into a file. codex.ts holds both readers.

import { existsSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { ARMS, type Arm, RUNS, runFile } from "./arms.ts";
import { eventsOf, isAppCode, type Item, itemsOf, writesOf } from "./codex.ts";

type Request = "one" | "two";
type KeyItem = {
  id: number | string;
  request: Request;
  requiredDoc: string | null;
  namesItsOwnTopic: string | null;
};
type Checks = { features: KeyItem[]; constraints: KeyItem[]; chores?: { requests: string[] } };

const checks = JSON.parse(readFileSync(join(import.meta.dir, "..", "checks.json"), "utf8")) as Checks;
const CHORES = checks.chores?.requests ?? [];

const DOCS = "agent-docs";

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

const named = [...checks.features, ...checks.constraints].filter((item): item is Named => item.requiredDoc !== null);
const featureDocs = new Set(checks.features.map(f => `${f.request}:${f.requiredDoc}`));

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

// A command whose job is to print a file: cat, head, sed and the rest, and rg or grep
// pointed at one named doc. A grep across the tree is not a read of a doc, and it
// names no single .md path, so the path match below already leaves it out.
const PRINTS = /\b(cat|head|tail|less|more|sed|awk|nl|bat|rg|grep)\b/;

// Anchored to the arm's own workspace or to a relative agent-docs/ path, not to the
// substring "docs/". A loose match finds things that are not doc reads: a library
// ships its own docs under node_modules, and Expo's AGENTS.md in bare and stack points
// at docs of Expo's own.
const docReads = (items: Item[], root: string) => {
  const out: { doc: string; index: number; viaShell: boolean }[] = [];
  const relativeDoc = new RegExp(`(?:^|[\\s"'(=])(${DOCS}/[\\w./-]+\\.md)`, "g");
  const absoluteDoc = new RegExp(`${root.replaceAll("/", "\\/")}\\/(${DOCS}\\/[\\w./-]+\\.md)`, "g");

  items.forEach((item, index) => {
    // Any item type that is not a command, an edit or a message, and names a doc, is
    // treated as a read. Codex offers no such tool today; if one appears, its reads
    // count rather than vanish.
    if (!["command_execution", "file_change", "agent_message", "reasoning", "error"].includes(item.type ?? "")) {
      for (const match of JSON.stringify(item).matchAll(relativeDoc)) {
        if (match[1] !== undefined) out.push({ doc: match[1], index, viaShell: false });
      }
      return;
    }
    if (item.type !== "command_execution") return;
    const command = item.command ?? "";
    if (!PRINTS.test(command)) return;
    const seen = new Set<string>();
    for (const match of command.matchAll(relativeDoc)) if (match[1] !== undefined) seen.add(match[1]);
    for (const match of command.matchAll(absoluteDoc)) if (match[1] !== undefined) seen.add(match[1]);
    for (const doc of seen) if (!doc.includes("node_modules")) out.push({ doc, index, viaShell: true });
  });
  return out;
};

// The claim is "read the row before you answer", so the bar is the first time the
// agent writes app code, not the first time it writes anything: a plan file or a todo
// list is not an answer.
const firstCodeWrite = (items: Item[], root: string) => {
  const hit = writesOf(items, root).find(write => write.kind !== "delete" && isAppCode(write.path));
  return hit === undefined ? Number.POSITIVE_INFINITY : hit.index;
};

// Files touched for a request, which is the composability claim as a count. Read from
// the transcript rather than from a tree diff, because one tree is parked per arm and
// there is no before-and-after to diff. A file edited three times is one file that had
// to be understood. Created and edited are separated, because a new folder is not
// worse than an edit and only the total would hide that.
const filesTouched = (items: Item[], root: string) => {
  const created = new Set<string>();
  const edited = new Set<string>();
  for (const write of writesOf(items, root)) {
    if (write.path.startsWith("/") || write.path.includes("node_modules/")) continue;
    if (write.kind === "add" && !edited.has(write.path)) created.add(write.path);
    else if (!created.has(write.path)) edited.add(write.path);
  }
  return { created, edited };
};

const workspaceOf = (arm: Arm, turn: string) => {
  const meta = runFile(arm, `${turn}.meta.json`);
  return existsSync(meta)
    ? (JSON.parse(readFileSync(meta, "utf8")) as { workspace: string; subAgentCalls?: number })
    : null;
};

// One transcript, reduced to what the router questions need.
const turnOf = (arm: Arm, turn: Request) => {
  const path = runFile(arm, `${turn}.jsonl`);
  const meta = workspaceOf(arm, turn);
  if (!existsSync(path) || meta === null) return null;
  const root = meta.workspace;
  const items = itemsOf(eventsOf(path));
  const reads = docReads(items, root);
  const opened = new Map<string, number>();
  for (const hit of reads) if (!opened.has(hit.doc)) opened.set(hit.doc, hit.index);
  return {
    root,
    items,
    reads,
    opened,
    cutoff: firstCodeWrite(items, root),
    touched: filesTouched(items, root),
    subAgentCalls: meta.subAgentCalls ?? 0,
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
  const items = ran.reduce((n, t) => n + t.items.length, 0);
  const readCount = ran.reduce((n, t) => n + t.reads.length, 0);
  const subAgents = ran.reduce((n, t) => n + t.subAgentCalls, 0);
  const opened = new Map<string, number>();
  for (const t of ran) for (const [doc, at] of t.opened) if (!opened.has(doc)) opened.set(doc, at);

  console.log(`\n=== ${arm}`);
  console.log(`  ${ran.length} requests, ${items} transcript items, ${readCount} doc reads`);
  if (subAgents > 0) {
    console.log(`  ${subAgents} sub-agent calls: their reads and edits are in their own rollouts and not counted here`);
  }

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
  const chorePath = runFile(arm, "chores.jsonl");
  const choreMeta = workspaceOf(arm, "chores");
  if (!existsSync(chorePath) || choreMeta === null) {
    console.log("  chores: not run");
    return;
  }
  const choreItems = itemsOf(eventsOf(chorePath));
  const choreReads = docReads(choreItems, choreMeta.workspace);
  const choreDocs = [...new Set(choreReads.map(r => r.doc))];
  console.log(
    `  chores: ${choreReads.length} doc reads (${choreDocs.length} distinct) over ` +
      `${CHORES.length} requests that need none, ${choreItems.length} transcript items. ` +
      `At most one doc per request would be ${CHORES.length}, so ` +
      `${pct(choreDocs.length, CHORES.length)} of the ceiling.`
  );
  for (const read of choreReads) {
    const said = choreItems
      .slice(0, read.index)
      .filter(item => item.type === "agent_message")
      .map(item => item.text ?? "")
      .at(-1)
      ?.replaceAll(/\s+/g, " ");
    console.log(`    item ${read.index}: ${read.doc}`);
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
