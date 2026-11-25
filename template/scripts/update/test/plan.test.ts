import { expect, test } from "bun:test";

import { planFile } from "../plan";

test("a file nobody edited takes the latest version", () => {
  expect(planFile("v1", "v1", "v2")).toBe("replace");
});

test("an edited file is kept, whatever upstream did", () => {
  expect(planFile("mine", "v1", "v2")).toBe("keep");
});

test("a file upstream removed goes, unless it was edited", () => {
  expect(planFile("v1", "v1", undefined)).toBe("remove");
  expect(planFile("mine", "v1", undefined)).toBe("keep");
});

test("a file upstream added arrives, unless the project already has its own", () => {
  expect(planFile(undefined, undefined, "v2")).toBe("replace");
  expect(planFile("mine", undefined, "v2")).toBe("keep");
});

test("a file the user deleted stays deleted", () => {
  expect(planFile(undefined, "v1", "v2")).toBe("keep");
});

test("a file already at the latest version is left alone", () => {
  expect(planFile("v2", "v1", "v2")).toBe("skip");
});
