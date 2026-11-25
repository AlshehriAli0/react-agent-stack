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
