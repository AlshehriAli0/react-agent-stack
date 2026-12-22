export type Step = "keep" | "replace" | "remove" | "skip";

export const planFile = (
  mine: string | undefined,
  scaffolded: string | undefined,
  latest: string | undefined
): Step => {
  if (mine === latest) return "skip";
  if (mine !== scaffolded) return "keep";
  return latest === undefined ? "remove" : "replace";
};

export const planPin = (mine: string | undefined, scaffolded: string | undefined, latest: string | undefined): Step => {
  // what: `bun update` rewrites `^0.18.0` to `^0.18.2` in package.json, which nobody chose.
  const rewritten =
    scaffolded !== undefined && mine?.startsWith("^") === true && Bun.semver.satisfies(mine.slice(1), scaffolded);
  return planFile(rewritten ? scaffolded : mine, scaffolded, latest);
};
