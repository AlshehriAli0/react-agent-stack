// Argv, parsed once.
//
// The table below is the only place a flag is written down: the usage line, the
// unknown-flag check and the advice `diagnose.ts` prints are all derived from
// it, so adding a flag is one edit rather than four that have to agree.
//
// Pure by design. This is the only part of the CLI with branches worth testing,
// and it used to live in index.ts, which is the one module deliberately left
// untested.

export const FLAGS = {
  "allow-recent-packages": "install packages published more recently than your bunfig allows",
  "dry-run": "rehearse the run without downloading, installing, or writing anything",
} as const;

export type FlagName = keyof typeof FLAGS;

const NAMES = Object.keys(FLAGS) as FlagName[];

const VALID_NAME = /^[a-z0-9][a-z0-9-]*$/;

// `name` is optional because the shell asks for it when it is missing. Parsing
// cannot ask — it has no terminal — so the two are separate steps, and
// `nameProblem` is exported so the answer is checked against the same rule the
// argument is.
export type Parsed =
  | { readonly ok: true; readonly name: string | undefined; readonly flags: ReadonlySet<FlagName> }
  | { readonly ok: false; readonly message: string };

export const nameProblem = (name: string): string | null =>
  VALID_NAME.test(name) ? null : `"${name}" will not work as a project name. Use lowercase letters, digits and dashes.`;

export const usage = () =>
  `Usage: create-react-agent-stack <project-name> ${NAMES.map(name => `[--${name}]`).join(" ")}`;

export const flagList = () => NAMES.map(name => `  --${name}  ${FLAGS[name]}`).join("\n");

// Edit distance rather than a character-by-character comparison, because the
// common typo is a dropped dash — `--dryrun` — and a deletion shifts every
// character after it, so positional comparison scores it as completely unlike.
const distance = (from: string, to: string) => {
  let previous = [...Array.from({ length: to.length + 1 }, (_unused, index) => index)];

  for (let row = 1; row <= from.length; row++) {
    const current = [row];
    for (let column = 1; column <= to.length; column++) {
      const substitution = (previous[column - 1] ?? 0) + (from[row - 1] === to[column - 1] ? 0 : 1);
      current[column] = Math.min(substitution, (previous[column] ?? 0) + 1, (current[column - 1] ?? 0) + 1);
    }
    previous = current;
  }

  return previous[to.length] ?? 0;
};

const isNearMiss = (typed: string, known: string) => distance(typed, known) <= 2;

const unknownFlagMessage = (typed: string) => {
  const suggestion = NAMES.find(name => isNearMiss(typed, name));
  const tail = suggestion === undefined ? usage() : `Did you mean --${suggestion}?`;
  return `Unknown flag --${typed}.\n  ${tail}`;
};

export const parse = (argv: readonly string[]): Parsed => {
  const flags = new Set<FlagName>();
  const positionals: string[] = [];

  for (const argument of argv) {
    if (!argument.startsWith("--")) {
      positionals.push(argument);
      continue;
    }

    const typed = argument.slice(2);
    if (!NAMES.includes(typed as FlagName)) return { ok: false, message: unknownFlagMessage(typed) };
    flags.add(typed as FlagName);
  }

  if (positionals.length > 1) {
    return { ok: false, message: `Expected one project name, got ${positionals.length}: ${positionals.join(" ")}` };
  }

  const name = positionals[0];
  if (name === undefined) return { ok: true, name: undefined, flags };

  const problem = nameProblem(name);
  return problem === null ? { ok: true, name, flags } : { ok: false, message: problem };
};
