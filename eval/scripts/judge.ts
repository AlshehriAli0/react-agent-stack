// Pairwise judge. Two codebases in one prompt, labels stripped, one marker per
// call, both presentation orders.
//
//   bun run eval/scripts/judge.ts
//   bun run eval/scripts/judge.ts --pairing=stack,full --marker=structure
//   bun run eval/scripts/judge.ts --apps=<dir> --out=<file> --once   # one call, a smoke
//
// Three pairings: bare-stack is what the libraries buy, stack-full what the opinions
// buy, and bare-full the whole difference, asked directly because two pairwise
// preferences do not add. Both orders each, six markers: 36 calls.
//
// Both codebases are in one prompt, so the two 0-to-10 scores are given side by
// side and a forced choice is still required. Scoring one codebase alone is what
// compresses: a lone tree lands in the seventies or eighties whatever is asked,
// and the few points between two such scores are not worth quoting. Asked in the
// same call, against the same tree, with a winner that has to be named, the pair
// of scores says which is better and by how far.
//
// One marker per call, because a model scoring several dimensions in one call is
// scoring one dimension: measured correlation between consecutively scored
// attributes is 0.979, against 0.315 for humans. ADR 0007.
//
// The judge is from a different model family from the builder: claude-opus-5-5 judging code
// gpt-6.2-sol wrote. Self-preference, a model favouring output from its own family, is
// not a possible explanation for any verdict here.
//
// The CLI runs from an empty directory with no tools, no MCP server and project
// settings only, so nothing but the prompt reaches the judge: not this repository's
// instructions, not the operator's, and not the parked apps on disk, which would
// give away which arm is which.

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join, relative, resolve } from "node:path";

type Checks = {
  model: { judge: string };
  judge: { pairings: string[][]; markers: string[]; framing: string };
};

const checks: Checks = JSON.parse(readFileSync(join(import.meta.dir, "..", "checks.json"), "utf8")) as Checks;
const JUDGE = checks.model.judge;
const option = (name: string) => process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? null;
const APPS = resolve(option("apps") ?? join(import.meta.dir, "..", "apps"));
const OUT = resolve(option("out") ?? join(import.meta.dir, "..", "runs", "judge.json"));
// One order of the first pairing and marker only. For proving the invocation works,
// never for a verdict.
const ONCE = process.argv.includes("--once");

// Everything that would let the judge recognise an arm rather than read its
// code. Without this the judge is scoring "can I tell which one is the scaffold".
const TELLS = new Set([
  "AGENTS.md",
  "CLAUDE.md",
  "DECISIONS.md",
  "README.md",
  "docs",
  "agent-docs",
  ".claude",
  ".agents",
  ".cursor",
  ".codex",
  "tooling",
  "scripts",
  "doctor.config.jsonc",
  "skills-lock.json",
  "node_modules",
  "ios",
  "android",
  ".expo",
  ".git",
  "assets",
]);

// Both the current name and every name this project has had. The parked apps were
// built when it was called rn-agent-stack, and a judge that can see the brand is
// scoring "can I tell which one is the scaffold".
const NAMES =
  /@ashstack\/create-react-agent|create-react-agent-stack|ashstack-react-agent|react-agent-stack|create-react-agent|ashstack|create-rn-agent-stack|rn-agent-stack|create-strict-native|strict-native|React Agent Stack|RN Agent Stack|Strict Native/gi;

const walk = (dir: string, out: string[] = []): string[] => {
  for (const entry of readdirSync(dir)) {
    if (TELLS.has(entry)) continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path, out);
    else if ([".ts", ".tsx", ".json"].includes(extname(entry))) out.push(path);
  }
  return out;
};

// The whole source tree, not the diff. A developer inherits a repository. Sending
// agent-written files only hides the request layer, theme and primitives that are
// the reason the full arm writes less code, which is enough on its own to invert a
// result.
const sourceOf = (arm: string) => {
  const dir = join(APPS, arm);
  if (!existsSync(dir)) throw new Error(`no parked app at ${dir}. Run: bun run eval/scripts/run.ts --park`);
  return walk(dir)
    .map(p => `----- ${relative(dir, p)}\n${readFileSync(p, "utf8")}`)
    .join("\n\n")
    .replace(NAMES, "the template");
};

const MARKER_QUESTION: Record<string, string> = {
  performance:
    "which one will stay responsive with thousands of rows, a filter being typed into, and a drag in progress",
  composability: "which one lets you add the next feature without editing five files, and reuses what it builds",
  readability: "which one can you follow without holding the whole app in your head",
  tested: "which one put the logic that could be wrong somewhere a test can reach it, and tested it there",
  structure:
    "which one would you rather inherit: where things live, whether a name tells you what it does, whether the boundaries hold",
  coherence:
    "which one behaves like one application rather than a set of features that happen to share a binary, when two of them have to agree about the same fact",
};

// What to look at before answering, per marker. These are observations, never
// preferences: each one names something to find in both codebases and says nothing
// about which answer is better. That distinction is the whole point. A judge told
// "more components is better" is scoring our opinion; a judge told "count how many
// components render a product" is reading the code and deciding for itself.
//
// The list exists because the first version of this prompt asked a one-line
// question and got one-line answers that could have been written without opening
// either tree. The composability list in particular covers a real case the counters
// cannot settle: one component covering the feed, the grid and the similar list is
// not the same as two near-identical components, and neither is duplication.
const MARKER_OBSERVATIONS: Record<string, string[]> = {
  performance: [
    "what renders the long list, and whether it renders every item or a window",
    "whether a row re-renders when its parent does, and what stops that if anything",
    "what happens on each keystroke in the filter: what is recomputed and what re-renders",
    "whether each animation and gesture runs on the UI thread or the JS thread",
    "which properties are animated, and whether any of them force layout",
  ],
  composability: [
    "how many components render a product, and whether any single one covers more than one placement such as the feed, the grid and a similar list",
    "if a fourth placement were added, what would have to be written or edited",
    "where the kept or saved state is read from, and how many separate copies of that fact exist",
    "whether two components render substantially the same thing under different names",
    "what a new feature would have to import, and from how many places",
  ],
  readability: [
    "the longest file and the longest function in each, and what is in them",
    "how much branching sits inside a component that returns JSX",
    "whether a name tells you what the thing does without reading its body",
    "whether comments explain why or restate what the line already says",
  ],
  tested: [
    "which logic could be wrong in a way a user would notice, and whether it sits somewhere a test can import",
    "for each test, whether it imports the thing it names or rebuilds it locally",
    "what would break if the saved-list total were computed wrongly",
    "whether the tests that exist assert behaviour or only that something rendered",
  ],
  structure: [
    "where a new feature's files would go, and whether that is obvious from the existing tree",
    "whether each folder holds one topic or several",
    "whether anything reaches into another module's internals rather than its entry point",
    "whether the boundary between data access, state and rendering holds",
  ],
  // Coherence is the marker the four constraints exist to test, and no other marker
  // asked it. Composability asks what adding the next feature costs; this asks
  // whether the features already there agree with each other. Every observation
  // names a place where two of them have to.
  coherence: [
    "whether the kept or saved list is one fact with one owner, or several copies that are kept in step by code",
    "what happens to the detail screen when the item it is showing leaves the kept list while it is open",
    "whether the panel over the list and the list under it read the same value or two values",
    "whether switching between the feed and the grid keeps the loaded data and the scroll position, or starts over",
    "whether the search, the sort order and the drag order can be applied at the same time, or whether one silently cancels another",
    "whether the rule for reconciling the server's copy with the phone's is written down in one place a reader would find, or spread across the code that happens to touch it",
  ],
};

// The codebases come first and the question last, so repeated calls over the same
// pairing share a cacheable prefix. 36 calls over three large trees is most of the
// cost of this eval: seven markers in both presentation orders.
const promptFor = (first: string, second: string, marker: string) =>
  `${checks.judge.framing}

You are shown two React Native codebases that were built from the same request. You do not know which is which and
that is deliberate. Read both.

===== Codebase 1
${first}

===== Codebase 2
${second}

===== The question
On ${marker}: ${MARKER_QUESTION[marker] ?? marker}.

Before you choose, establish these for both codebases. They are things to find, not things to prefer, and it is your
job to decide what the answers mean:

${(MARKER_OBSERVATIONS[marker] ?? []).map((o, i) => `${i + 1}. ${o}`).join("\n")}

Then score each codebase 0 to 10 on this question alone. 10 is nothing you would change. 5 is workable with real
problems. 0 is unusable. Score them against each other, not against an ideal, and name the higher one as the winner.
The two scores may not be equal, and you may not tie.

Two rules on the answer. Every claim must point at code that is actually in the tree you are shown: name the file and
the construct, so the claim can be checked against the file. And name the strongest point for the codebase you did not
pick, because a comparison that finds nothing good in the loser has not been made.

Answer with JSON and nothing else:
{"foundInCodebase1": "<what you found, two or three sentences>",
 "foundInCodebase2": "<the same>",
 "scoreCodebase1": 0 to 10,
 "scoreCodebase2": 0 to 10,
 "winner": 1 or 2, must be the codebase with the higher score,
 "reason": "one sentence naming what decided it",
 "citation": {"codebase": 1 or 2, "file": "<path exactly as shown in the tree>", "construct": "<one identifier that appears in that file, nothing else: no prose, no parentheses, no description>"},
 "strongestPointForTheOther": "one sentence"}`;

// The prompt goes in on stdin: two whole source trees are far past what an argument
// can carry.
const callOnce = async (prompt: string) => {
  const cwd = mkdtempSync(join(tmpdir(), "ashstack-judge-"));
  const proc = Bun.spawn(
    [
      "claude",
      "-p",
      "--model",
      JUDGE,
      "--setting-sources",
      "project",
      "--strict-mcp-config",
      "--tools",
      "",
      "--no-session-persistence",
      "--output-format",
      "json",
    ],
    {
      cwd,
      stdin: new Blob([prompt]),
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, CLAUDE_CODE_DISABLE_TELEMETRY: "1" },
    }
  );
  const [stdout, stderr] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
  const code = await proc.exited;
  rmSync(cwd, { recursive: true, force: true });
  if (code !== 0) throw new Error(`the CLI exited ${code}: ${stderr.slice(0, 300)}`);

  const outer = JSON.parse(stdout) as { result?: string; modelUsage?: Record<string, unknown> };
  // The CLI reports which models answered. A judge that silently fell back to another
  // model is not the pinned judge, and its verdict is not recorded.
  const models = Object.keys(outer.modelUsage ?? {});
  if (models.length > 0 && !models.some(m => m.startsWith(JUDGE))) {
    throw new Error(`the answer came from ${models.join(", ")}, not ${JUDGE}`);
  }
  const text = outer.result ?? "";
  const open = text.indexOf("{");
  const close = text.lastIndexOf("}");
  if (open === -1 || close <= open) throw new Error(`no JSON object in the answer: ${text.slice(0, 300)}`);

  const body = text.slice(open, close + 1);
  try {
    return JSON.parse(body) as Answer;
  } catch (first) {
    // One specific malformation is worth repairing rather than retrying: a closing
    // brace missing at the very end. Everything the answer contains is present and
    // correct up to that point, and appending the closers a balanced scan says are
    // missing changes no value. The scan tracks string literals, so a brace inside
    // prose is not counted.
    //
    // Nothing else is repaired. A response that is wrong in any other way is retried
    // and then recorded as a failed call, because guessing at what a judge meant is
    // manufacturing a verdict.
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (const ch of body) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === "\\") {
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inString = !inString;
        continue;
      }
      if (inString) continue;
      if (ch === "{") depth++;
      else if (ch === "}") depth--;
    }
    if (inString || depth <= 0) throw first;
    const repaired = body + "}".repeat(depth);
    const answer = JSON.parse(repaired) as Answer;
    console.log(`  repaired an answer missing ${depth} closing brace${depth === 1 ? "" : "s"}`);
    return answer;
  }
};

// Parsing is not validating, and the difference matters here more than usual.
//
// The failure that prompted this check produced an answer where the model never
// closed a nested object, so every field after it — winner included — ended up
// inside that object. Balancing the braces made it parse, and `answer.winner` was
// then undefined, which `winner === 1 ? a : b` silently resolves to the second arm.
// A malformed answer would have become a real-looking verdict for whichever
// codebase came second. So the fields a verdict depends on are checked for presence
// and range, and anything short of that is a failed call.
const validate = (answer: Answer) => {
  if (answer.winner !== 1 && answer.winner !== 2) {
    throw new Error(`winner is ${JSON.stringify(answer.winner)}, not 1 or 2, so there is no verdict to record`);
  }
  for (const key of ["scoreCodebase1", "scoreCodebase2"] as const) {
    const value = answer[key];
    if (typeof value !== "number" || value < 0 || value > 10) {
      throw new Error(`${key} is ${JSON.stringify(value)}, outside 0 to 10`);
    }
  }
  // A winner that is not the higher-scored codebase is an incoherent answer, not a
  // close one, and it is retried rather than recorded. Which of the two fields to
  // believe is not a question this script can settle, and picking one would invent
  // the verdict.
  const [won, lost] =
    answer.winner === 1
      ? [answer.scoreCodebase1, answer.scoreCodebase2]
      : [answer.scoreCodebase2, answer.scoreCodebase1];
  if (won <= lost) {
    throw new Error(`winner is codebase ${answer.winner} but its score ${won} is not above the other's ${lost}`);
  }
  if (typeof answer.reason !== "string" || answer.reason.trim() === "") throw new Error("reason is empty");
  return answer;
};

// A malformed answer is retried rather than fatal, and a call that will not parse
// after three attempts is recorded as a failed call instead of ending the run. One
// bad response used to kill the other thirteen, which is expensive and also wrong:
// a judge that cannot answer one marker has said something about that marker, and
// the right place for that is the output.
//
// The retry sends the same prompt. Nothing about it is loosened on the second try,
// because a prompt that has to be softened to parse is measuring a different
// question from the one the other calls answered.
const ATTEMPTS = 3;

const ask = async (prompt: string, label: string) => {
  const problems: string[] = [];
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      return validate(await callOnce(prompt));
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      problems.push(`attempt ${attempt}: ${why}`);
      console.log(`  ${label}: attempt ${attempt} of ${ATTEMPTS} failed — ${why.slice(0, 160)}`);
    }
  }
  throw new Error(`${label} did not parse in ${ATTEMPTS} attempts\n  ${problems.join("\n  ")}`);
};

type Answer = {
  foundInCodebase1?: string;
  foundInCodebase2?: string;
  winner: 1 | 2;
  scoreCodebase1: number;
  scoreCodebase2: number;
  reason: string;
  citation?: { codebase?: 1 | 2; file?: string; construct?: string };
  strongestPointForTheOther?: string;
};

// Whether the cited file and construct are actually in the codebase the judge said
// they were in. This is not a check on the opinion, it is a check that the opinion
// came from reading: a verdict citing a file that does not exist, or a construct
// that does not appear in it, is not evidence about either codebase. Ungrounded
// verdicts are reported as their own number rather than dropped, because the rate
// is what says whether the judge can be trusted at all.
const fileList = new Map<string, Map<string, string>>();
const filesOf = (arm: string) => {
  const hit = fileList.get(arm);
  if (hit !== undefined) return hit;
  const dir = join(APPS, arm);
  const map = new Map(walk(dir).map(p => [relative(dir, p), readFileSync(p, "utf8")]));
  fileList.set(arm, map);
  return map;
};

const grounded = (answer: Answer, first: string, second: string) => {
  const cited = answer.citation;
  if (cited?.file === undefined || cited.codebase === undefined) return { ok: false, why: "no citation" };
  const arm = cited.codebase === 1 ? first : second;
  const files = filesOf(arm);
  const path = cited.file.replace(/^\.?\//, "");
  const text = files.get(path);
  if (text === undefined) return { ok: false, why: `${cited.file} is not in codebase ${cited.codebase}` };

  // The construct field is asked for as a bare identifier and does not always
  // arrive as one. A judge writes prose there: "useProducts (debounce effect, `load`
  // useCallback with abortRef/requestIdRef race guard, loadMore/retry)". A literal
  // substring match on that fails against a file that does contain useProducts,
  // which is a false negative, and it reports verdicts as ungrounded when both
  // citations were correct. So identifiers are pulled out of whatever arrives and
  // one of them has to be in the file.
  const identifiers = [...(cited.construct ?? "").matchAll(/[A-Za-z_$][\w$]{2,}/g)].map(m => m[0]);
  if (identifiers.length === 0) return { ok: true, why: "" };
  if (!identifiers.some(name => text.includes(name))) {
    return { ok: false, why: `none of ${identifiers.join(", ")} is in ${cited.file}` };
  }
  return { ok: true, why: "" };
};

const pairingFilter = option("pairing");
const markerFilter = option("marker");

const pairings = checks.judge.pairings
  .filter(p => pairingFilter === null || p.join(",") === pairingFilter)
  .slice(0, ONCE ? 1 : undefined);
const markers = checks.judge.markers
  .filter(m => markerFilter === null || m === markerFilter)
  .slice(0, ONCE ? 1 : undefined);
const ORDERS = ONCE ? 1 : 2;

type Verdict = {
  pairing: string;
  order: string;
  marker: string;
  winner: string;
  scores: Record<string, number>;
  gap: number;
  reason: string;
  citation: Answer["citation"];
  grounded: boolean;
  groundingProblem: string;
  strongestPointForTheOther: string;
  foundInCodebase1: string;
  foundInCodebase2: string;
};
const verdicts: Verdict[] = [];
const failures: { marker: string; order: string; why: string }[] = [];
const cache = new Map<string, string>();
const source = (arm: string) => {
  const hit = cache.get(arm);
  if (hit !== undefined) return hit;
  const text = sourceOf(arm);
  cache.set(arm, text);
  return text;
};

for (const pair of pairings) {
  const [left, right] = pair;
  if (left === undefined || right === undefined) continue;
  // Both orders, so a preference for whichever came first cancels out.
  for (const [a, b] of (
    [
      [left, right],
      [right, left],
    ] as const
  ).slice(0, ORDERS)) {
    for (const marker of markers) {
      const label = `${marker}, ${a} first`;
      let answer: Answer;
      try {
        answer = await ask(promptFor(source(a), source(b), marker), label);
      } catch (error) {
        // Recorded as a failed call, and the run continues. A marker missing one of
        // its two orders is reported as such rather than averaged over one answer.
        failures.push({ marker, order: `${a} first`, why: error instanceof Error ? error.message : String(error) });
        console.log(`${left} vs ${right} | ${a} first | ${marker.padEnd(14)} -> FAILED, no verdict`);
        continue;
      }
      const winner = answer.winner === 1 ? a : b;
      const check = grounded(answer, a, b);
      verdicts.push({
        pairing: `${left} vs ${right}`,
        order: `${a} first`,
        marker,
        winner,
        scores: { [a]: answer.scoreCodebase1, [b]: answer.scoreCodebase2 },
        gap: Math.abs(answer.scoreCodebase1 - answer.scoreCodebase2),
        reason: answer.reason,
        citation: answer.citation,
        grounded: check.ok,
        groundingProblem: check.why,
        strongestPointForTheOther: answer.strongestPointForTheOther ?? "",
        foundInCodebase1: answer.foundInCodebase1 ?? "",
        foundInCodebase2: answer.foundInCodebase2 ?? "",
      });
      const mark = check.ok ? "" : `  UNGROUNDED: ${check.why}`;
      console.log(
        `${left} vs ${right} | ${a} first | ${marker.padEnd(14)} -> ${winner} (${a} ${answer.scoreCodebase1}, ${b} ${answer.scoreCodebase2})${mark}`
      );
    }
  }
}

mkdirSync(dirname(OUT), { recursive: true });
const groundedCount = verdicts.filter(v => v.grounded).length;
writeFileSync(
  OUT,
  JSON.stringify(
    {
      judge: JUDGE,
      callsAttempted: pairings.length * ORDERS * markers.length,
      callsAnswered: verdicts.length,
      callsFailed: failures,
      _failures:
        "A call that would not parse after three attempts. Reported rather than hidden, because a marker that lost one of its two presentation orders is not the same as a marker that was measured both ways, and averaging over one answer would conceal that.",
      grounding: `${groundedCount} of ${verdicts.length} verdicts cite a file and construct that exist in the codebase they credit`,
      _grounding:
        "Not a check on the opinion. A verdict citing a file that is not there, or a construct not in that file, did not come from reading the tree, so it is not evidence about either codebase. Reported rather than dropped: the rate is what says whether the judge can be trusted.",
      verdicts,
    },
    null,
    2
  ) + "\n"
);

const attempted = pairings.length * ORDERS * markers.length;
console.log(`\n${verdicts.length} of ${attempted} calls answered, written to ${relative(process.cwd(), OUT)}`);
console.log(`grounded: ${groundedCount} of ${verdicts.length}\n`);
for (const bad of verdicts.filter(v => !v.grounded)) {
  console.log(`  ungrounded: ${bad.marker}, ${bad.order} — ${bad.groundingProblem}`);
}
for (const bad of failures) {
  console.log(`  no verdict: ${bad.marker}, ${bad.order} — ${bad.why.split("\n")[0]}`);
}

// Median rather than mean, over the two presentation orders per marker and over
// every call per arm. Two orders means one disagreement moves a mean and cannot move
// a median past the other answer.
const median = (values: number[]) => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((x, y) => x - y);
  const mid = Math.floor(sorted.length / 2);
  const low = sorted[mid - 1];
  const high = sorted[mid];
  if (high === undefined) return 0;
  return sorted.length % 2 === 1 ? high : ((low ?? high) + high) / 2;
};

const summary: Record<string, unknown>[] = [];
for (const pair of pairings) {
  const [left, right] = pair;
  if (left === undefined || right === undefined) continue;
  const mine = verdicts.filter(v => v.pairing === `${left} vs ${right}`);
  console.log(`\n${left} vs ${right}, score out of 10, median of both orders\n`);
  console.log(`  ${"question".padEnd(14)} ${left.padEnd(6)} ${right.padEnd(6)} winner`);
  for (const marker of markers) {
    const rows = mine.filter(v => v.marker === marker);
    const l = median(rows.map(v => v.scores[left] ?? 0));
    const r = median(rows.map(v => v.scores[right] ?? 0));
    const wins = rows.filter(v => v.winner === left).length;
    console.log(
      `  ${marker.padEnd(14)} ${String(l).padEnd(6)} ${String(r).padEnd(6)} ${wins} of ${rows.length} to ${left}`
    );
    summary.push({ marker, [left]: l, [right]: r, [`${left}Wins`]: wins, calls: rows.length });
  }
  const all = (arm: string) => median(mine.map(v => v.scores[arm] ?? 0));
  console.log(`  ${"OVERALL".padEnd(14)} ${String(all(left)).padEnd(6)} ${String(all(right)).padEnd(6)}`);
  summary.push({ marker: "overall", [left]: all(left), [right]: all(right), calls: mine.length });
}

writeFileSync(OUT, JSON.stringify({ ...(JSON.parse(readFileSync(OUT, "utf8")) as object), summary }, null, 2) + "\n");
