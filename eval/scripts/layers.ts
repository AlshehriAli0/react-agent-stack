// What separates the arms, as data, so fixtures.ts builds from it and probe.ts checks
// against it. A layer written down twice is a layer that drifts.
//
//   stack layer    bare to stack: the libraries and their performance configuration
//   opinion layer  stack to full: everything else template/ lays down or the scaffold removes

import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { DEMO_PATHS, STACK_PACKAGES } from "../../packages/create-react-agent/scaffold.ts";

export const ROOT = resolve(import.meta.dir, "..", "..");
export const TEMPLATE = join(ROOT, "template");

export { STACK_PACKAGES };

// Each package's pinned version by name. A scoped name has two @ signs, so the split
// is at the last one.
export const STACK_VERSIONS = new Map(
  STACK_PACKAGES.map(spec => [spec.slice(0, spec.lastIndexOf("@")), spec.slice(spec.lastIndexOf("@") + 1)])
);
export const STACK_PACKAGE_NAMES = [...STACK_VERSIONS.keys()];

// Copied verbatim from template/. Each is configuration of a library's performance
// feature and decides nothing about how the app is written: the Worklets bundle-mode
// Babel plugin, the Metro config that feeds it and wires Unistyles, and the Metro
// patches that make bundle mode work on SDK 58.
export const STACK_FILES = ["babel.config.js", "metro.config.js"];
export const STACK_DIRS = ["patches"];

export type Json = Record<string, unknown>;
export const object = (value: unknown): Json =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : {};

export const templatePackage = () => JSON.parse(readFileSync(join(TEMPLATE, "package.json"), "utf8")) as Json;

// The blocks of template/package.json that configure a library rather than the app.
// expo.autolinking is here although the brief that defined the arm did not list it:
// the reanimated static feature flags are compiled into the native library, so a
// prebuilt Reanimated ignores them and the reanimated block would configure nothing.
export const stackBlocks = (template: Json) => {
  const expo = object(template.expo);
  return {
    reanimated: template.reanimated,
    expo: { install: expo.install, autolinking: expo.autolinking },
    overrides: template.overrides,
    patchedDependencies: template.patchedDependencies,
  };
};

// Laid over create-expo-app's own package.json. Everything Expo wrote stays where it
// was, the name, the scripts, the lint script, the dependencies; the blocks are added.
export const withStackBlocks = (expoPackage: Json, template: Json): Json => {
  const blocks = stackBlocks(template);
  return {
    ...expoPackage,
    reanimated: blocks.reanimated,
    expo: { ...object(expoPackage.expo), ...blocks.expo },
    overrides: blocks.overrides,
    patchedDependencies: blocks.patchedDependencies,
  };
};

// The [install] section of template/bunfig.toml and nothing else. The [test] section
// preloads the full arm's src/test/setup.ts, which does not exist in stack.
export const stackBunfig = () => {
  const text = readFileSync(join(TEMPLATE, "bunfig.toml"), "utf8");
  const start = text.indexOf("[install]");
  if (start === -1) throw new Error("template/bunfig.toml has no [install] section");
  const next = text.indexOf("\n[", start + 1);
  return `${text.slice(start, next === -1 ? undefined : next).trimEnd()}\n`;
};

// Every top-level path template/ lays down, which is where an opinion-layer difference
// is allowed to be. package.json and bun.lock are not copied by the scaffold; the
// package.json overlay is checked field by field instead.
export const templateEntries = () =>
  readdirSync(TEMPLATE).filter(entry => !["node_modules", "bun.lock", "package.json"].includes(entry));

export { DEMO_PATHS };
