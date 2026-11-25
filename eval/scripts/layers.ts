// What separates the arms, as data: fixtures.ts builds from it and probe.ts checks
// the trees against it.
//
//   stack layer    bare to stack: the libraries and their performance configuration
//   opinion layer  stack to full: everything else template/ lays down or the scaffold removes

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { STACK_PACKAGES } from "../../packages/create-react-agent/scaffold.ts";
import { ROOT } from "./arms.ts";

export const TEMPLATE = join(ROOT, "template");

const lastAt = (spec: string) => spec.lastIndexOf("@");
export const STACK_VERSIONS = new Map(
  STACK_PACKAGES.map(spec => [spec.slice(0, lastAt(spec)), spec.slice(lastAt(spec) + 1)])
);

// Copied verbatim from template/: the Worklets bundle-mode Babel plugin, the Metro
// config that feeds it and wires Unistyles, and the Metro patches bundle mode needs on
// SDK 58.
export const STACK_PATHS = ["babel.config.js", "metro.config.js", "patches"];

export type Json = Record<string, unknown>;
export const object = (value: unknown): Json =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : {};

export const TEMPLATE_PACKAGE = JSON.parse(readFileSync(join(TEMPLATE, "package.json"), "utf8")) as Json;

// The blocks of template/package.json that configure a library rather than the app.
// expo.autolinking is here because the Reanimated static feature flags are compiled
// into the native library, and a prebuilt Reanimated ignores them.
const templateExpo = object(TEMPLATE_PACKAGE.expo);
export const STACK_BLOCKS = {
  reanimated: TEMPLATE_PACKAGE.reanimated,
  overrides: TEMPLATE_PACKAGE.overrides,
  patchedDependencies: TEMPLATE_PACKAGE.patchedDependencies,
};
export const STACK_EXPO = { install: templateExpo.install, autolinking: templateExpo.autolinking };

export const withStackBlocks = (expoPackage: Json): Json => ({
  ...expoPackage,
  ...STACK_BLOCKS,
  expo: { ...object(expoPackage.expo), ...STACK_EXPO },
});

// The [install] section of template/bunfig.toml. The [test] section preloads a file
// only full has.
export const stackBunfig = () => {
  const text = readFileSync(join(TEMPLATE, "bunfig.toml"), "utf8");
  const start = text.indexOf("[install]");
  if (start === -1) throw new Error("template/bunfig.toml has no [install] section");
  const next = text.indexOf("\n[", start + 1);
  return `${text.slice(start, next === -1 ? undefined : next).trimEnd()}\n`;
};
