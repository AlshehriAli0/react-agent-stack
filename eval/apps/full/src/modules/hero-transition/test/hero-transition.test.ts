import { describe, expect, test } from "bun:test";
// why: imported from its own file rather than the barrel, so this test never
// pulls react-native-reanimated (which hero-entering.ts needs) into a runner
// that has no React Native environment to load it in.
import { computeHeroTransform } from "@/modules/hero-transition/hero-transform";

describe("computeHeroTransform", () => {
  test("scales down and offsets from a smaller origin to a larger target", () => {
    const transform = computeHeroTransform(
      { x: 20, y: 100, width: 80, height: 80 },
      { x: 0, y: 0, width: 320, height: 320 },
    );

    expect(transform).toEqual({ translateX: 20, translateY: 100, scaleX: 0.25, scaleY: 0.25 });
  });

  test("an origin identical to the target produces the identity transform", () => {
    const transform = computeHeroTransform(
      { x: 10, y: 10, width: 100, height: 100 },
      { x: 10, y: 10, width: 100, height: 100 },
    );

    expect(transform).toEqual({ translateX: 0, translateY: 0, scaleX: 1, scaleY: 1 });
  });

  test("a target further down the screen than the origin translates upward", () => {
    const transform = computeHeroTransform(
      { x: 0, y: 50, width: 100, height: 100 },
      { x: 0, y: 200, width: 100, height: 100 },
    );

    expect(transform.translateY).toBe(-150);
  });
});
