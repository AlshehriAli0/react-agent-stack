import { describe, expect, test } from "bun:test";
import { FLAGS, nameProblem, parse, usage } from "../flags.ts";

const ok = (argv: string[]) => {
  const parsed = parse(argv);
  if (!parsed.ok) throw new Error(`expected a parse, got: ${parsed.message}`);
  return parsed;
};

const failure = (argv: string[]) => {
  const parsed = parse(argv);
  if (parsed.ok) throw new Error("expected a failure");
  return parsed.message;
};

describe("names", () => {
  test("the first positional is the project name", () => {
    expect(ok(["demo"]).name).toBe("demo");
  });

  // Absent is not invalid: the shell asks for it, so parse reports "not given"
  // rather than failing.
  test("no name parses as undefined so the shell can ask", () => {
    expect(ok([]).name).toBeUndefined();
    expect(ok(["--allow-recent-packages"]).name).toBeUndefined();
  });

  // parse invents nothing: the rehearsal default is the shells prompt default,
  // so both paths go through the same question.
  test("a dry run with no name is still no name", () => {
    expect(ok(["--dry-run"]).name).toBeUndefined();
  });

  test("a name that cannot be a directory is rejected", () => {
    expect(failure(["My App"])).toContain("will not work as a project name");
  });

  test("two names are a mistake, not a silent choice of the first", () => {
    expect(failure(["my", "app"])).toContain("Expected one project name, got 2");
  });
});

describe("flags", () => {
  test("a flag is absent unless passed", () => {
    expect(ok(["demo"]).flags.has("dry-run")).toBe(false);
  });

  test("flags are order-independent and combine", () => {
    const parsed = ok(["--dry-run", "demo", "--allow-recent-packages"]);
    expect(parsed.name).toBe("demo");
    expect([...parsed.flags].sort()).toEqual(["allow-recent-packages", "dry-run"]);
  });

  // The reason this module exists: before it, an unknown flag was ignored, so a
  // mistyped --dry-run performed the real install it was meant to avoid.
  test("an unknown flag stops the run", () => {
    expect(failure(["demo", "--wat"])).toContain("Unknown flag --wat");
  });

  test("a near miss names the flag that was meant", () => {
    expect(failure(["demo", "--dry-runn"])).toContain("Did you mean --dry-run?");
    expect(failure(["demo", "--dryrun"])).toContain("Did you mean --dry-run?");
  });

  test("a flag that resembles nothing falls back to the usage line", () => {
    expect(failure(["demo", "--verbose"])).toContain("Usage: create-react-agent-stack");
  });
});

describe("nameProblem", () => {
  test("accepts what a directory can be called", () => {
    for (const name of ["demo", "my-app", "app2", "a"]) expect(nameProblem(name)).toBeNull();
  });

  test("rejects what it cannot", () => {
    for (const name of ["My App", "-leading", "under_score", ""]) expect(nameProblem(name)).not.toBeNull();
  });
});

describe("the table is the single definition", () => {
  test("usage lists every flag", () => {
    for (const name of Object.keys(FLAGS)) expect(usage()).toContain(`[--${name}]`);
  });

  test("every flag in the table parses", () => {
    for (const name of Object.keys(FLAGS)) {
      expect(ok(["demo", `--${name}`]).flags.has(name as keyof typeof FLAGS)).toBe(true);
    }
  });
});
