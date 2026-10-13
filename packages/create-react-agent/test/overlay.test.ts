import { describe, expect, test } from "bun:test";

import { mergeOverlay, renderPackageJson } from "../overlay.ts";

const expo = {
  name: "demo",
  version: "1.0.0",
  dependencies: { react: "19.2.3", expo: "~57.0.9" },
  devDependencies: { "@types/react": "~19.2.2" },
};

const overlay = {
  _comment: "An overlay, not a package.json.",
  main: "index.ts",
  scripts: { verify: "bun run scripts/verify.ts" },
  devDependencies: { oxlint: "1.76.0" },
  expo: { autolinking: { ios: { buildFromSource: ["react-native-reanimated"] } } },
  patchedDependencies: { "metro@0.84.5": "patches/metro@0.84.5.patch" },
};

describe("mergeOverlay", () => {
  test("keeps the name and version create-expo-app resolved", () => {
    const merged = mergeOverlay(expo, overlay);

    expect(merged.name).toBe("demo");
    expect(merged.version).toBe("1.0.0");
  });

  test("takes main and scripts from the overlay", () => {
    const merged = mergeOverlay(expo, overlay);

    expect(merged.main).toBe("index.ts");
    expect(merged.scripts).toEqual(overlay.scripts);
  });

  test("keeps every dependency Expo resolved, and adds none", () => {
    const merged = mergeOverlay(expo, overlay);

    expect(merged.dependencies).toEqual({ expo: "~57.0.9", react: "19.2.3" });
  });

  test("merges devDependencies, with the overlay winning", () => {
    const merged = mergeOverlay({ ...expo, devDependencies: { oxlint: "0.0.1" } }, overlay);

    expect(merged.devDependencies).toEqual({ oxlint: "1.76.0" });
  });

  test("passes unknown overlay keys through untouched", () => {
    const merged = mergeOverlay(expo, overlay);

    expect(merged.expo).toEqual(overlay.expo);
    expect(merged.patchedDependencies).toEqual(overlay.patchedDependencies);
  });

  test("drops the overlay's own explanatory comment", () => {
    expect(mergeOverlay(expo, overlay)).not.toHaveProperty("_comment");
  });

  test("marks the project private", () => {
    expect(mergeOverlay(expo, overlay).private).toBe(true);
  });

  test("sorts dependencies so a regenerated file does not reorder", () => {
    const merged = mergeOverlay({ ...expo, dependencies: { zod: "1", expo: "2", react: "3" } }, overlay);

    expect(Object.keys(merged.dependencies as object)).toEqual(["expo", "react", "zod"]);
  });

  test("survives an Expo package.json with no dependencies at all", () => {
    const merged = mergeOverlay({ name: "demo", version: "1.0.0" }, overlay);

    expect(merged.dependencies).toEqual({});
    expect(merged.devDependencies).toEqual({ oxlint: "1.76.0" });
  });
});

describe("renderPackageJson", () => {
  test("writes indented JSON with a trailing newline", () => {
    expect(renderPackageJson({ name: "demo" })).toBe('{\n  "name": "demo"\n}\n');
  });
});
