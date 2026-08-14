// Turning a failed command's output into something the person can act on.
//
// The audience cannot read a stack trace — that is what CONTEXT.md calls a plain
// report — so every failure we can recognise gets advice instead of output. A
// table rather than a chain of branches in a catch, because adding the next one
// should be a row and should be testable against recorded output.

import type { FlagName } from "./flags.ts";

// Named through the type rather than spelled out, so renaming the flag in
// flags.ts fails this file instead of leaving advice that no longer works.
const ALLOW_RECENT: FlagName = "allow-recent-packages";

export interface Advice {
  lines: string[];
}

interface Case {
  matches: (output: string) => boolean;
  advise: (context: { name: string; expoTemplate: string }) => string[];
}

const CASES: Case[] = [
  {
    // Bun's minimumReleaseAge blocks packages published in the last N days, and a
    // template pins whatever Expo released most recently, so a new SDK trips it.
    // Reporting beats overriding: the setting is a supply-chain guard the person
    // turned on deliberately, and disabling it is not ours to do.
    matches: output => output.includes("minimum-release-age") || output.includes("minimumReleaseAge"),
    advise: ({ name, expoTemplate }) => [
      "Your bunfig.toml sets minimumReleaseAge, which blocks recently published packages,",
      `and Expo's ${expoTemplate} pins some that are newer than that.`,
      "",
      "Either wait for them to age past the limit, or allow them just this once:",
      `create-react-agent-stack ${name} --${ALLOW_RECENT}`,
    ],
  },
];

export const diagnose = (output: string, context: { name: string; expoTemplate: string }): Advice | null => {
  const match = CASES.find(entry => entry.matches(output));
  return match ? { lines: match.advise(context) } : null;
};
