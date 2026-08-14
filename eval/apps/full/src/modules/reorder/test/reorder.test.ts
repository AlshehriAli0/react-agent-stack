import { describe, expect, test } from "bun:test";
import { indexById, positionsToOrderedIds, reorderWithinSubset, swapPositions } from "@/modules/reorder";

describe("reorderWithinSubset", () => {
  test("reorders an unfiltered list directly", () => {
    const result = reorderWithinSubset(["a", "b", "c"], ["c", "a", "b"]);
    expect(result).toEqual(["c", "a", "b"]);
  });

  test("leaves ids outside the visible subset in their original slot", () => {
    const result = reorderWithinSubset(["a", "b", "c", "d"], ["c", "a"]);
    expect(result).toEqual(["c", "b", "a", "d"]);
  });

  test("a no-op reorder returns the same order", () => {
    const result = reorderWithinSubset(["a", "b", "c"], ["a", "b", "c"]);
    expect(result).toEqual(["a", "b", "c"]);
  });

  test("an empty visible subset changes nothing", () => {
    const result = reorderWithinSubset(["a", "b", "c"], []);
    expect(result).toEqual(["a", "b", "c"]);
  });
});

describe("indexById", () => {
  test("maps each id to its position", () => {
    expect(indexById(["a", "b", "c"])).toEqual({ a: 0, b: 1, c: 2 });
  });
});

describe("swapPositions", () => {
  test("swaps the dragged id with whoever occupies the target slot", () => {
    const positions = { a: 0, b: 1, c: 2 };
    expect(swapPositions(positions, "a", 2)).toEqual({ a: 2, b: 1, c: 0 });
  });

  test("is a no-op when the id is already at the target index", () => {
    const positions = { a: 0, b: 1 };
    expect(swapPositions(positions, "a", 0)).toBe(positions);
  });

  test("is a no-op for an id it does not know about", () => {
    const positions = { a: 0, b: 1 };
    expect(swapPositions(positions, "z", 1)).toBe(positions);
  });
});

describe("positionsToOrderedIds", () => {
  test("reads the positions map back out as an ordered list", () => {
    expect(positionsToOrderedIds({ a: 2, b: 0, c: 1 })).toEqual(["b", "c", "a"]);
  });
});
