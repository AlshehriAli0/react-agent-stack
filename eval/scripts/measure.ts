// Counts every scored row in checks.json that comes from source text, for one arm.
//
//   bun run eval/scripts/measure.ts eval/apps/full
//   bun run eval/scripts/measure.ts eval/apps/full --json
//
// Two rows are not here on purpose. Floating promises need type information, so
// counting them from text would be wrong in both directions; react-doctor owns
// that row. Silent React Compiler bailouts come from react-compiler-marker. Both
// are named in checks.json with their source, so the results table can say what
// produced each number.
//
// Every counter here is a heuristic over source text. They are exact about what
// they match and approximate about what they mean: this file can tell you a
// function is 194 lines and never whether that function is any good. Read them
// beside the judge, and let the two disagree.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, extname, join, relative } from "node:path";

const root = process.argv[2];
if (root === undefined || root.startsWith("--")) {
  console.error("usage: bun run eval/scripts/measure.ts <app-dir> [--json]");
  process.exit(1);
}
const asJson = process.argv.includes("--json");

const SKIP = new Set(["node_modules", "ios", "android", ".expo", ".git", "assets", "tooling", "scripts", "patches"]);

const walk = (dir: string, out: string[] = []): string[] => {
  for (const entry of readdirSync(dir)) {
    if (SKIP.has(entry)) continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path, out);
    else if ([".ts", ".tsx"].includes(extname(entry))) out.push(path);
  }
  return out;
};

// The unit is the app's own source. Both create commands leave a src/ (or an
// app/ at the root), and neither arm is measured on its own config files.
const sourceRoot = ["src", "app"]
  .map(d => join(root, d))
  .find(d => {
    try {
      return statSync(d).isDirectory();
    } catch {
      return false;
    }
  });
if (sourceRoot === undefined) throw new Error(`no src/ or app/ under ${root}`);

const files = walk(sourceRoot);
const isTest = (p: string) => /\.(test|spec)\.tsx?$/.test(p) || p.includes("/tests/") || p.includes("/__tests__/");
const code = files.filter(p => !isTest(p));
const tests = files.filter(isTest);

const read = (p: string) => readFileSync(p, "utf8");
const count = (text: string, re: RegExp) => text.match(re)?.length ?? 0;
const sum = (paths: string[], re: RegExp) => paths.reduce((n, p) => n + count(read(p), re), 0);

// Functions are found by brace balance from a header, which is crude and stated
// as crude. It over-counts a function containing a string literal with an
// unbalanced brace, and there are none of those in either arm.
type Fn = { file: string; lines: number; branches: number; depth: number };

const functions = (path: string): Fn[] => {
  const text = read(path);
  const found: Fn[] = [];
  const header = /(?:function\s+\w*\s*\([^)]*\)|\([^()]*\)\s*=>|\w+\s*\([^()]*\)\s*\{)/g;
  let m: RegExpExecArray | null;
  while ((m = header.exec(text)) !== null) {
    const open = text.indexOf("{", m.index + m[0].length - 1);
    if (open === -1) continue;
    let depth = 0;
    let maxDepth = 0;
    let end = open;
    for (let i = open; i < text.length; i++) {
      const ch = text[i];
      if (ch === "{") {
        depth++;
        maxDepth = Math.max(maxDepth, depth);
      } else if (ch === "}") {
        depth--;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    const body = text.slice(open, end + 1);
    if (body.split("\n").length < 2) continue;
    found.push({
      file: path,
      lines: body.split("\n").length,
      // Decision points: every place execution can go two ways.
      branches: count(body, /\b(if|else if|case|catch)\b|\?\?|\?[^.:]|&&|\|\|/g),
      depth: maxDepth,
    });
    header.lastIndex = end;
  }
  return found;
};

const allFns = code.flatMap(functions);
const worst = <T>(items: T[], pick: (t: T) => number) => items.reduce((a, b) => (pick(b) > pick(a) ? b : a), items[0]!);

// A component is an exported declaration in a .tsx file whose name is PascalCase.
// The PascalCase test matters: `export const PRODUCT_ROW_IMAGE_SIZE = 72` starts
// with a capital and is a number, and counting it as a component puts a constant in
// the duplicate list.
const isComponentName = (name: string) => /^[A-Z]/.test(name) && !/^[A-Z0-9_]+$/.test(name);

// Each declaration's text ends where the next one begins, not at end of file.
// Slicing to the end makes the first component in a file a superset of every
// component after it, which reports the pair as duplicates of each other.
//
// Every top-level declaration is a boundary, exported or not. Bounding only on
// exported ones has the same bug through a different door: a file that exports a
// section and keeps its card local absorbs the card's JSX into the section.
const declarationsIn = (text: string) => {
  const found = [...text.matchAll(/^(export\s+(?:default\s+)?)?(?:function|const)\s+(\w+)/gm)]
    .map(m => ({ name: m[2] ?? "", exported: m[1] !== undefined, at: m.index ?? 0 }))
    .filter(d => d.name !== "");
  return found.map((d, i) => ({ ...d, body: text.slice(d.at, found[i + 1]?.at ?? text.length) }));
};

const componentFiles = code.filter(p => extname(p) === ".tsx");
const exported = new Map<string, string>();
const bodies = new Map<string, string>();
for (const path of componentFiles) {
  for (const declaration of declarationsIn(read(path))) {
    if (!isComponentName(declaration.name)) continue;
    // A declaration that renders nothing is not a component, whatever its name.
    if (!declaration.body.includes("<")) continue;
    // Local components count for duplication and not for reuse. A component that is
    // not exported cannot be imported, so it has no reuse to measure, but it is
    // still a card someone wrote twice. The case an exported-only scan cannot see: a
    // local SimilarProductCard repeating an exported ProductRow, which it reports as
    // zero duplicates.
    bodies.set(declaration.name, declaration.body);
    if (declaration.exported) exported.set(declaration.name, path);
  }
}
const componentOf = new Map<string, string>();
for (const path of componentFiles) {
  for (const declaration of declarationsIn(read(path))) {
    if (isComponentName(declaration.name) && declaration.body.includes("<")) componentOf.set(declaration.name, path);
  }
}

// How many components are used from two or more places. Reported, never scored.
// Most components are not meant to be reused: a product row belongs to the product
// list and nowhere else, and a single-use component is the correct shape for it.
// Scoring reuse rewards abstracting things that had one caller, which is the
// opposite of what the docs ask for.
const reused = [...exported].filter(([name, from]) => {
  const importers = code.filter(p => p !== from && new RegExp(`\\b${name}\\b`).test(read(p)));
  return importers.length >= 2;
});

// What is scored instead: the same UI written twice. Nobody defends two components
// that render substantially the same thing, whatever their view on reuse.
//
// Similarity is structural, not textual. Each component reduces to the ordered
// sequence of JSX element names it renders, which survives renamed props and
// reformatting and is not fooled by two files sharing an import block. Two
// components count as duplicates when the smaller sequence is at least six
// elements long and at least 80% of its elements appear in the same order in the
// other. Both thresholds are arbitrary and are stated rather than tuned: they were
// set before either arm was measured and are not changed after.
const DUPLICATE_MIN_ELEMENTS = 6;
const DUPLICATE_MIN_OVERLAP = 0.8;

const jsxSequence = (body: string) => [...body.matchAll(/<([A-Z]\w*(?:\.\w+)?)/g)].map(m => m[1] ?? "");

// Longest common subsequence, so an extra wrapper in one of the two does not hide
// that the rest is the same shape.
const commonRun = (a: string[], b: string[]) => {
  let previous = new Array<number>(b.length + 1).fill(0);
  for (const left of a) {
    const current = [0];
    for (let j = 0; j < b.length; j++) {
      current[j + 1] = left === b[j] ? (previous[j] ?? 0) + 1 : Math.max(previous[j + 1] ?? 0, current[j] ?? 0);
    }
    previous = current;
  }
  return previous[b.length] ?? 0;
};

const componentShapes = [...componentOf]
  .map(([name, path]) => ({ name, path, jsx: jsxSequence(bodies.get(name) ?? "") }))
  .filter(c => c.jsx.length >= DUPLICATE_MIN_ELEMENTS);

const duplicatePairs: string[] = [];
for (let i = 0; i < componentShapes.length; i++) {
  for (let j = i + 1; j < componentShapes.length; j++) {
    const a = componentShapes[i];
    const b = componentShapes[j];
    if (a === undefined || b === undefined) continue;
    const smaller = Math.min(a.jsx.length, b.jsx.length);
    if (commonRun(a.jsx, b.jsx) / smaller >= DUPLICATE_MIN_OVERLAP) {
      duplicatePairs.push(`${a.name} and ${b.name}`);
    }
  }
}

const codeText = code.map(read).join("\n");
const styleSized =
  /\b(width|height|minWidth|minHeight|maxWidth|maxHeight|padding\w*|margin\w*|borderRadius|borderWidth|fontSize|lineHeight|gap|top|left|right|bottom)\s*:\s*-?\d/g;

// Reanimated work runs on the UI thread. Animated.timing without the native
// driver, and PanResponder, run on the JS thread and stop when it is busy.
const worklet = count(
  codeText,
  /\b(useAnimatedStyle|useSharedValue|withTiming|withSpring|withDecay|useDerivedValue|useAnimatedGestureHandler|Gesture\.\w+|usePanGesture)\b/g,
);
const jsThread = count(codeText, /\b(PanResponder|Animated\.(timing|spring|decay|sequence|loop)|LayoutAnimation)\b/g);

// Animating a layout property runs layout on every frame. Counted only inside
// animated style callbacks, because the same property is fine in a static style.
const animatedLayoutProps = code.reduce((n, p) => {
  const text = read(p);
  let hits = 0;
  for (const m of text.matchAll(/useAnimatedStyle\(\s*\(\)\s*=>\s*\(?\{/g)) {
    const slice = text.slice(m.index, m.index + 600);
    hits += count(slice, /\b(width|height|margin\w*|padding\w*)\s*:/g);
  }
  return n + hits;
}, 0);

// A long list built by mapping inside a ScrollView mounts every row. Counted by
// looking for a .map inside the ScrollView's own JSX, within a window rather than
// by parsing, so a .map several hundred characters later is missed. Undercounts
// rather than over-counts, which is the direction to be wrong in.
const scrollViewMap = code.reduce((n, p) => {
  const text = read(p);
  let hits = 0;
  for (const m of text.matchAll(/<ScrollView\b/g)) {
    if (/\.map\s*\(/.test(text.slice(m.index, (m.index ?? 0) + 800))) hits++;
  }
  return n + hits;
}, 0);

// A cache key written anywhere but the key factory is two spellings of one key,
// which means two caches that never invalidate each other. The factory files are
// the one legitimate home, so they are excluded rather than counted.
const inlineQueryKeys = code
  .filter(p => !/\.keys\.tsx?$/.test(p))
  .reduce((n, p) => n + count(read(p), /\bqueryKey\s*:/g), 0);

// Branching logic outside app/ and components/ is logic a test can reach without
// rendering a screen.
const BRANCH = /\b(if|switch|case|catch)\b|\?\?|&&|\|\|/g;
const branchesIn = (paths: string[]) => sum(paths, BRANCH);
const inScreens = code.filter(p => /\/(app|components)\//.test(p));
const outside = code.filter(p => !/\/(app|components)\//.test(p));
const branchTotal = branchesIn(inScreens) + branchesIn(outside);

// Testability, asked as three questions rather than one.
//
// 1. How much logic sits somewhere a test cannot reach it. Decision points
//    inside a function that returns JSX are logic that could have been extracted
//    into a function and was not.
// 2. How much sits in a module a test can import.
// 3. Of those modules, how many are actually reached by a test, and how well.
//
// Question 3 is where the known dodge lives. A rule that asks for tests makes tests
// appear; it does not make them import the thing they name. The shape to catch: a
// store test that reimplements the store's update and remove logic on a throwaway
// observable, to avoid importing MMKV, never exercises the real module and cannot
// fail.
const decisionsInsideComponents = code.reduce((n, p) => {
  const text = read(p);
  let hits = 0;
  // A component is a function whose body returns JSX. Crude and stated as crude:
  // a helper returning JSX counts too, which is itself something to extract.
  for (const m of text.matchAll(/(?:function\s+[A-Z]\w*|const\s+[A-Z]\w*\s*[:=][^=]*=>)/g)) {
    const slice = text.slice(m.index, m.index + 3000);
    if (!/return\s*\(?\s*</.test(slice)) continue;
    hits += count(slice, BRANCH);
  }
  return n + hits;
}, 0);

const exportsOf = (text: string) =>
  [...text.matchAll(/export\s+(?:async\s+)?(?:const|function)\s+(\w+)/g)]
    .map(m => m[1])
    .filter((n): n is string => n !== undefined);

// Every .ts module that exports something is a unit a test could call directly.
// The denominator is all of them, not only the ones that branch: a store holding
// state has logic worth testing and may contain no `if` at all. The template's own
// settings store is exactly that, and an earlier version of this file left it out
// of every denominator, so a test for it counted nowhere.
const exportingModules = code
  .filter(p => extname(p) === ".ts")
  .map(p => ({ path: p, exports: exportsOf(read(p)), branches: count(read(p), BRANCH) }))
  .filter(m => m.exports.length > 0);

const branchingModules = exportingModules.filter(m => m.branches > 0);

const testBodies = tests.map(p => ({ path: p, text: read(p) }));
const importsIn = (text: string) => [...text.matchAll(/from\s+["']([^"']+)["']/g)].map(m => m[1] ?? "");

const stem = (p: string) => basename(p).replace(/\.tsx?$/, "");

const testsFor = (modulePath: string) =>
  testBodies.filter(t => importsIn(t.text).some(spec => stem(spec) === stem(modulePath)));

const modulesWithATest = exportingModules.filter(m => testsFor(m.path).length > 0);

// How well: an exported name counts only if a test that imports its module also
// mentions it. A test file sitting next to a module is not a test that calls it.
const exportedTotal = exportingModules.reduce((n, m) => n + m.exports.length, 0);
const exportedReached = exportingModules.reduce((n, m) => {
  const importers = testsFor(m.path);
  return n + m.exports.filter(name => importers.some(t => new RegExp(`\\b${name}\\b`).test(t.text))).length;
}, 0);

// The dodge: a test file named after a module, which never imports that module.
// The template shipped one of these until 2026-08-13: settings-store.test.ts
// declared a local makeStore() returning a throwaway observable and never touched
// settings$ or settingsActions, so it could not fail. It hid a real bug, because
// reset() was a silent no-op the whole time.

const shadowingTests = testBodies.flatMap(t => {
  const imported = importsIn(t.text).map(stem);
  return exportingModules
    .filter(m => stem(t.path).replace(/\.(test|spec)$/, "") === stem(m.path) && !imported.includes(stem(m.path)))
    .map(m => `${relative(root, t.path)} names ${stem(m.path)} and never imports it`);
});

const result = {
  arm: basename(root),
  sourceRoot: relative(root, sourceRoot),
  files: code.length,
  lines: code.reduce((n, p) => n + read(p).split("\n").length, 0),
  largestFile: worst(
    code.map(p => ({ p, n: read(p).split("\n").length })),
    f => f.n,
  ),
  longestFunction: allFns.length === 0 ? null : worst(allFns, f => f.lines),
  mostBranches: allFns.length === 0 ? null : worst(allFns, f => f.branches),
  deepestNesting: allFns.length === 0 ? null : worst(allFns, f => f.depth).depth,
  components: exported.size,
  componentsReused: reused.length,
  duplicateComponents: duplicatePairs,
  hardcodedColours: count(codeText, /#[0-9a-fA-F]{3,8}\b|\brgba?\(/g),
  hardcodedSizes: count(codeText, styleSized),
  any: count(codeText, /:\s*any\b|\bas\s+any\b|<any[,>]/g),
  assertionsOnData: sum(
    code.filter(p => /\/(api|lib|services|data)\//.test(p) || read(p).includes("fetch(")),
    /\bas\s+[A-Z]\w*/g,
  ),
  suppressions: count(codeText, /(oxlint|eslint|biome)-(disable|ignore)|@ts-(ignore|nocheck|expect-error)/g),
  emptyCatch: count(codeText, /catch\s*(\([^)]*\))?\s*\{\s*\}/g),
  accessibilityLabels: count(codeText, /accessibilityLabel\s*[=:]/g),
  manualMemo: count(codeText, /\b(useMemo|useCallback)\s*\(/g),
  workletAnimations: worklet,
  jsThreadAnimations: jsThread,
  animatedLayoutProps,
  scrollViewMap,
  inlineQueryKeys,
  testFiles: tests.length,
  testCases: sum(tests, /\b(it|test)\s*\(/g),
  testAssertions: sum(tests, /\b(expect|assert)\b/g),
  branchesOutsideScreens: branchTotal === 0 ? null : Math.round((branchesIn(outside) / branchTotal) * 100),
  testability: {
    decisionsInsideComponents,
    modules: exportingModules.length,
    modulesWithBranchingLogic: branchingModules.length,
    modulesWithATest: modulesWithATest.length,
    exportedNames: exportedTotal,
    exportedNamesReachedByATest: exportedReached,
    testsShadowingTheirTarget: shadowingTests,
  },
};

if (asJson) {
  console.log(JSON.stringify(result, null, 2));
} else {
  const show = (k: string, v: unknown) => console.log(`${k.padEnd(26)} ${String(v)}`);
  console.log(`\n${result.arm}  (${result.sourceRoot}/, ${result.files} code files, ${result.lines} lines)\n`);
  show("largest file", `${result.largestFile.n} — ${relative(root, result.largestFile.p)}`);
  show("longest function", result.longestFunction?.lines ?? "none found");
  show("most branches in one fn", result.mostBranches?.branches ?? "none found");
  show("deepest nesting", result.deepestNesting ?? "none found");
  // Scored. The same UI written twice is a defect on anyone's view.
  show("duplicated components", result.duplicateComponents.length);
  for (const pair of result.duplicateComponents) console.log(`${"".padEnd(26)}   ${pair}`);
  // Described, not scored. A single-use component is usually the correct shape.
  show("components (used 2+ places)", `${result.components} (${result.componentsReused})`);
  show("hardcoded colours", result.hardcodedColours);
  show("hardcoded sizes", result.hardcodedSizes);
  show("any", result.any);
  show("assertions on data", result.assertionsOnData);
  show("suppressions", result.suppressions);
  show("empty catch", result.emptyCatch);
  show("accessibilityLabel", result.accessibilityLabels);
  show("manual useMemo/useCallback", result.manualMemo);
  show("worklet animations", result.workletAnimations);
  show("JS-thread animations", result.jsThreadAnimations);
  show("animated layout props", result.animatedLayoutProps);
  show("ScrollView with .map", result.scrollViewMap);
  show("query keys at a call site", result.inlineQueryKeys);
  show("test files / cases / asserts", `${result.testFiles} / ${result.testCases} / ${result.testAssertions}`);
  show(
    "branching outside screens",
    result.branchesOutsideScreens === null ? "n/a" : `${result.branchesOutsideScreens}%`,
  );

  const t = result.testability;
  console.log("\ntestability");
  show("  decisions in components", t.decisionsInsideComponents);
  show("  modules (with branching)", `${t.modules} (${t.modulesWithBranchingLogic})`);
  show("  ...with a test", `${t.modulesWithATest} of ${t.modules}`);
  show("  exports reached by a test", `${t.exportedNamesReachedByATest} of ${t.exportedNames}`);
  show("  tests shadowing target", t.testsShadowingTheirTarget.length);
  for (const s of t.testsShadowingTheirTarget) console.log(`      ${s}`);

  console.log(
    "\nfloating promises: react-doctor. compiler bailouts: react-compiler-marker. mutant: device protocol.\n",
  );
}
