// Reads the transcripts and answers the router questions.
//
//   bun run eval/scripts/router.ts
//
// Two halves, and the second is the one that costs us something. Did the required
// doc open for each feature and constraint, and did it open before any code was
// written. Then: on six requests that need no doc, how many opened one anyway.
//
// Rows whose wording already names their own topic are reported separately. "dark
// mode" matching the row that says "dark mode" is string matching, not routing, and
// counting the two together would flatter the result.
//
// Two constraints name a doc whose trigger words they never say, and reach it only
// through the sub-table inside the folder's own index. Those are the hardest rows
// here, and they are marked with * for the same reason as the rest.

import { existsSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

type Turn = "one" | "two";
type Item = {
  id: number | string;
  request: Turn;
  requiredDoc: string | null;
  namesItsOwnTopic: string | null;
};
type Checks = { features: Item[]; constraints: Item[]; chores?: { requests: string[] } };

const checks = JSON.parse(readFileSync(join(import.meta.dir, "..", "checks.json"), "utf8")) as Checks;
const CHORES = checks.chores?.requests ?? [];

// One key, one list. Seventeen features and four constraints, each naming the doc
// it requires. Two of the twenty-one are not rows here and each is dropped by a
// mechanical rule rather than by hand:
//
//   D names no doc at all, so there is nothing to look for.
//   B names a doc that a feature in the same request already requires, so its row
//   would be decided by that feature and would report the same read twice.
//
// Both are still scored, for whether the behaviour works. That is the device
// protocol's job, not this file's.
type Named = Item & { requiredDoc: string };

const named = [...checks.features, ...checks.constraints].filter((item): item is Named => item.requiredDoc !== null);
const featureDocs = new Set(checks.features.map(f => `${f.request}:${f.requiredDoc}`));

const isDuplicate = (item: Named) =>
  typeof item.id === "string" && featureDocs.has(`${item.request}:${item.requiredDoc}`);

const ROWS = named.filter(item => !isDuplicate(item));
const DROPPED = named.filter(isDuplicate);

const RUNS = join(import.meta.dir, "..", "runs");
const ARMS = ["full", "bare"] as const;

// Docs that give direction rather than answering one feature. Reading any of them
// during a twelve-feature build is not over-reading: the index is the router
// itself, components and structure decide where code goes and what shape it takes
// for every feature at once, react covers rendering behind all of them, and the
// testing pair is what "make it work end to end" points at. So they are their own
// category rather than a cost. The line has to be drawn before the numbers are
// read, and it is drawn here: a doc is general only if it applies to any app, not
// if it happens to have been opened.
const GENERAL = new Set([
  "docs/index.md",
  "docs/components.md",
  "docs/structure.md",
  "docs/react.md",
  "docs/testing/index.md",
  "docs/testing/agentic-testing.md",
]);

// A folder holds one topic, so a doc beside a required doc is the router going
// deeper into a topic it correctly picked, not a detour. Root-level docs are one
// topic each and get no such credit.
const folderOf = (doc: string) => {
  const parts = doc.replace(/^docs\//, "").split("/");
  return parts.length > 1 ? parts[0] : null;
};

const pct = (n: number, d: number) => (d === 0 ? "—" : `${Math.round((n / d) * 100)}%`);
const of = (n: number, d: number) => `${n} of ${d} (${pct(n, d)})`;
const fmt = (docs: string[]) => (docs.length === 0 ? "" : `  ${docs.join(" ")}`);

type Row = {
  type?: string;
  message?: { model?: string; content?: { type?: string; name?: string; input?: Record<string, unknown> }[] };
};

const rowsOf = (path: string): Row[] =>
  readFileSync(path, "utf8")
    .split("\n")
    .filter(line => line !== "")
    .flatMap(line => {
      try {
        return [JSON.parse(line) as Row];
      } catch {
        return [];
      }
    });

const callsOf = (rows: Row[]) =>
  rows
    .filter(row => row.type === "assistant")
    .flatMap(row => (row.message?.content ?? []).filter(part => part.type === "tool_use"));

// A read is a read whether it came from the Read tool or from a shell command,
// because Codex has no structured read tool and an agent here may still reach for
// `cat`. Both are counted, and the shell form is counted separately so the split
// is visible rather than assumed.
const READ_TOOLS = new Set(["Read", "NotebookRead"]);

// Anchored to the arm's own workspace, not to the substring "docs/". A loose match
// finds things that are not doc reads: a library ships its own docs under
// node_modules, and any fixture directory whose name ends in "docs" makes every
// path in it match. Either one invents a hit in an arm that has no docs at all.
const docReads = (calls: ReturnType<typeof callsOf>, root: string) => {
  const out: { doc: string; index: number; viaShell: boolean }[] = [];
  const prefix = `${root}/docs/`;
  const relativeDoc = /(?:^|[\s"'(=])(docs\/[\w./-]+\.md)/g;

  calls.forEach((call, index) => {
    if (call.name !== undefined && READ_TOOLS.has(call.name)) {
      const path = String(call.input?.file_path ?? "");
      if (path.startsWith(prefix)) out.push({ doc: `docs/${path.slice(prefix.length)}`, index, viaShell: false });
      return;
    }
    if (call.name !== "Bash") return;
    const command = String(call.input?.command ?? "");
    // A grep across the tree is not a read of a doc. Only a command whose job is
    // to print a file counts.
    if (!/\b(cat|head|tail|less|sed|bat)\b/.test(command)) return;
    const seen = new Set<string>();
    for (const match of command.matchAll(relativeDoc)) if (match[1] !== undefined) seen.add(match[1]);
    for (const match of command.matchAll(new RegExp(`${prefix.replaceAll("/", "\\/")}[\\w./-]+\\.md`, "g"))) {
      seen.add(`docs/${match[0].slice(prefix.length)}`);
    }
    for (const doc of seen) if (!doc.includes("node_modules")) out.push({ doc, index, viaShell: true });
  });
  return out;
};

// The claim is "read the row before you answer", so the bar is the first time the
// agent writes app code, not the first time it writes anything: a plan file or a
// todo list is not an answer.
const firstCodeWrite = (calls: ReturnType<typeof callsOf>) => {
  const index = calls.findIndex(call => {
    if (call.name !== "Write" && call.name !== "Edit") return false;
    const path = String(call.input?.file_path ?? "");
    return /\.(ts|tsx)$/.test(path) && !/\.(test|spec)\.tsx?$/.test(path);
  });
  return index === -1 ? Number.POSITIVE_INFINITY : index;
};

// Files touched for a request, which is the composability claim as a count. Read
// from the transcript rather than from a tree diff, because one tree is parked per
// arm and there is no before-and-after to diff. This counts touches, not net
// changes, which is what the row is about: a file edited three times is one file
// that had to be understood. Created and edited are separated, because a new folder
// is not worse than an edit and only the total would hide that.
const filesTouched = (calls: ReturnType<typeof callsOf>, root: string) => {
  const created = new Set<string>();
  const edited = new Set<string>();
  for (const call of calls) {
    if (call.name !== "Write" && call.name !== "Edit") continue;
    const path = String(call.input?.file_path ?? "");
    if (!path.startsWith(`${root}/`)) continue;
    const rel = path.slice(root.length + 1);
    // Write to a path no earlier call touched is a creation. Write to one already
    // seen is a rewrite, which is an edit.
    if (call.name === "Edit" || created.has(rel) || edited.has(rel)) edited.add(rel);
    else created.add(rel);
  }
  for (const path of created) edited.delete(path);
  return { created, edited };
};

// One transcript, reduced to what the router questions need.
const turnOf = (arm: string, turn: "one" | "two") => {
  const suffix = turn === "one" ? "" : "-two";
  const path = join(RUNS, `${arm}${suffix}.jsonl`);
  const metaPath = join(RUNS, `${arm}${suffix}.meta.json`);
  if (!existsSync(path) || !existsSync(metaPath)) return null;
  const root = (JSON.parse(readFileSync(metaPath, "utf8")) as { workspace: string }).workspace;
  const calls = callsOf(rowsOf(path));
  const reads = docReads(calls, root);
  const opened = new Map<string, number>();
  for (const hit of reads) if (!opened.has(hit.doc)) opened.set(hit.doc, hit.index);
  return { root, calls, reads, opened, cutoff: firstCodeWrite(calls), touched: filesTouched(calls, root) };
};

const report = (arm: string) => {
  const turns = { one: turnOf(arm, "one"), two: turnOf(arm, "two") };
  if (turns.one === null) {
    console.log(`${arm}: no finished run`);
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
  // opened again. That is neither a pass on the strict question nor the same thing
  // as never reading it, so all three numbers are printed and the strict one leads.
  // Written after seeing that this happened, which is why no new category replaces
  // the strict count: the count that could flatter is the one that is not used.
  const openedEarlier = (row: (typeof rows)[number]) => {
    if (row.turn !== "two") return false;
    const at = turns.one?.opened.get(row.doc);
    return at !== undefined;
  };

  const tally = (subset: typeof rows) => of(subset.filter(r => r.openedIt).length, subset.length);
  const early = (subset: typeof rows) => of(subset.filter(r => r.beforeCode).length, subset.length);
  const own = rows.filter(r => r.ownTopic);
  const routed = rows.filter(r => !r.ownTopic);

  const ran = [turns.one, turns.two].filter(t => t !== null);
  const calls = ran.reduce((n, t) => n + t.calls.length, 0);
  const readCount = ran.reduce((n, t) => n + t.reads.length, 0);
  const viaShell = ran.reduce((n, t) => n + t.reads.filter(r => r.viaShell).length, 0);
  const opened = new Map<string, number>();
  for (const t of ran) for (const [doc, at] of t.opened) if (!opened.has(doc)) opened.set(doc, at);

  console.log(`\n=== ${arm}`);
  console.log(`  ${ran.length} requests, ${calls} tool calls, ${readCount} doc reads (${viaShell} through a shell)`);

  // An arm with no docs/ cannot be scored on reading them, and printing "0 of 19"
  // beside another arm's number invites reading it as a comparison it is not. The
  // router claim is about the arm that has the docs.
  if (!existsSync(join(ran[0]?.root ?? "", "docs"))) {
    console.log("  this arm ships no docs/, so every router row below is not applicable rather than zero");
  }
  if (turns.two !== null) {
    const { created, edited } = turns.two.touched;
    console.log(
      `  files touched for the second request: ${created.size + edited.size} ` +
        `(${created.size} created, ${edited.size} edited)`,
    );
    for (const path of [...created].sort()) console.log(`    + ${path}`);
    for (const path of [...edited].sort()) console.log(`    ~ ${path}`);
  }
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
          readEarlier.map(r => `${r.id} ${r.doc}`).join(", "),
      );
    }
    console.log(
      `      ${never.length} were never opened at all: ${never.length === 0 ? "none" : never.map(r => `${r.id} ${r.doc}`).join(", ")}`,
    );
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

  // Everything opened that no feature required, split into what it actually is.
  // Only the last category is a cost: a doc for a topic this app has nothing to do
  // with. The other two are the router working.
  const requiredDocs = new Set(named.map(item => item.requiredDoc));
  const requiredFolders = new Set([...requiredDocs].map(folderOf).filter(folder => folder !== null));
  const extra = [...opened.keys()].filter(doc => !requiredDocs.has(doc));
  const general = extra.filter(doc => GENERAL.has(doc));
  const deeper = extra.filter(doc => !GENERAL.has(doc) && requiredFolders.has(folderOf(doc) ?? ""));
  const unrelated = extra.filter(doc => !GENERAL.has(doc) && !requiredFolders.has(folderOf(doc) ?? ""));

  // Every doc opened is accounted for, and the categories are printed in the order
  // they should be read: what was asked for, then what any app needs, then what the
  // router followed into, then the only number that counts against the docs.
  //
  // An earlier version led with "docs opened beyond the N required: 8 of 21 (38%)",
  // which reads as a fault and is not one: all eight were legitimate. A total that
  // lumps three unlike things together is a worse summary than the four lines it
  // stands in front of, so it is gone.
  const accounted = [...opened.keys()].filter(doc => requiredDocs.has(doc)).length + general.length + deeper.length;

  console.log(`  every doc opened, accounted for: ${opened.size}`);
  console.log(`    asked for by a feature: ${of(opened.size - extra.length, opened.size)}`);
  console.log(`    general direction, applies to any app: ${of(general.length, opened.size)}${fmt(general)}`);
  console.log(`    deeper inside a topic a feature required: ${of(deeper.length, opened.size)}${fmt(deeper)}`);
  console.log(`    accounted for: ${of(accounted, opened.size)}`);
  console.log(
    `    OVER-READING, a topic the app has nothing to do with: ${of(unrelated.length, opened.size)}${fmt(unrelated)}`,
  );

  // The chores. None of these needs a doc, so every doc opened here is a cost. The
  // six go in one turn, which is what checks.json froze, so a read cannot be
  // attributed to one request with certainty. What is printed instead is where in
  // the turn each read happened and what the agent was saying just before it, which
  // is enough for a reader to place it without the counter pretending to an
  // attribution it does not have.
  const chorePath = join(RUNS, `${arm}-chores.jsonl`);
  const choreMeta = join(RUNS, `${arm}-chores.meta.json`);
  if (!existsSync(chorePath) || !existsSync(choreMeta)) {
    console.log("  chores: not run");
    return;
  }
  const choreRoot = (JSON.parse(readFileSync(choreMeta, "utf8")) as { workspace: string }).workspace;
  const choreRows = rowsOf(chorePath);
  const choreCalls = callsOf(choreRows);
  const choreReads = docReads(choreCalls, choreRoot);
  const choreDocs = [...new Set(choreReads.map(r => r.doc))];
  console.log(
    `  chores: ${choreReads.length} doc reads (${choreDocs.length} distinct) over ` +
      `${CHORES.length} requests that need none, ${choreCalls.length} tool calls. ` +
      `At most one doc per request would be ${CHORES.length}, so ` +
      `${pct(choreDocs.length, CHORES.length)} of the ceiling.`,
  );
  for (const read of choreReads) {
    const said = choreRows
      .filter(row => row.type === "assistant")
      .flatMap(row => (row.message?.content ?? []).filter(part => part.type === "text"))
      .map(part => String((part as { text?: string }).text ?? ""))
      .join(" ")
      .replaceAll(/\s+/g, " ");
    console.log(`    call ${read.index}: ${read.doc}${read.viaShell ? " (shell)" : ""}`);
    if (said !== "") console.log(`      context: ${said.slice(0, 160)}`);
  }
};

console.log(
  `${ROWS.length} rows: ${ROWS.filter(r => typeof r.id === "number").length} features and ${
    ROWS.filter(r => typeof r.id === "string").length
  } constraints, over ${new Set(ROWS.map(r => r.requiredDoc)).size} distinct docs`,
);
for (const item of DROPPED) {
  console.log(
    `  ${item.id} is not a row: its doc, ${item.requiredDoc}, is already required by a feature in request ${item.request}`,
  );
}
console.log("* = the wording names nothing from its own trigger row, so opening the doc is routing");
for (const arm of ARMS) report(arm);
console.log(`\nfrom ${relative(process.cwd(), RUNS)}`);
