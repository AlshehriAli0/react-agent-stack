import { beforeEach, describe, expect, test } from "bun:test";
import { kept$, keptActions } from "@/stores/kept-store";

const item = (id: string, price = 10) => ({ id, title: `Item ${id}`, price, thumbnail: `${id}.png` });

beforeEach(() => {
  keptActions.clear();
});

describe("keptActions", () => {
  test("add appends an item once", () => {
    keptActions.add(item("1"));
    keptActions.add(item("1"));

    expect(kept$.items.get().map(i => i.id)).toEqual(["1"]);
  });

  test("remove drops the matching item only", () => {
    keptActions.add(item("1"));
    keptActions.add(item("2"));

    keptActions.remove("1");

    expect(kept$.items.get().map(i => i.id)).toEqual(["2"]);
  });

  test("toggle adds when absent and removes when present", () => {
    keptActions.toggle(item("1"));
    expect(kept$.items.get().map(i => i.id)).toEqual(["1"]);

    keptActions.toggle(item("1"));
    expect(kept$.items.get()).toEqual([]);
  });

  test("reorderVisible reorders a filtered subset without moving hidden items", () => {
    keptActions.add(item("1"));
    keptActions.add(item("2"));
    keptActions.add(item("3"));
    keptActions.add(item("4"));

    keptActions.reorderVisible(["3", "1"]);

    expect(kept$.items.get().map(i => i.id)).toEqual(["3", "2", "1", "4"]);
  });

  test("clear empties the list", () => {
    keptActions.add(item("1"));
    keptActions.clear();

    expect(kept$.items.get()).toEqual([]);
  });

  test("a local edit stamps lastModifiedAt", () => {
    expect(kept$.lastModifiedAt.get()).toBe(0);

    keptActions.add(item("1"));

    expect(kept$.lastModifiedAt.get()).toBeGreaterThan(0);
  });

  test("replaceAll swaps the list without stamping lastModifiedAt", () => {
    keptActions.add(item("1"));
    const stampedAt = kept$.lastModifiedAt.get();

    keptActions.replaceAll([item("2"), item("3")]);

    expect(kept$.items.get().map(i => i.id)).toEqual(["2", "3"]);
    expect(kept$.lastModifiedAt.get()).toBe(stampedAt);
  });
});
