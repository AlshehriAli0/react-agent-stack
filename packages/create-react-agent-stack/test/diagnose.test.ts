import { describe, expect, test } from "bun:test";
import { diagnose } from "../diagnose.ts";

const context = { name: "demo", expoTemplate: "default@sdk-57" };

describe("diagnose", () => {
  test("recognises the bunfig release-age block from bun's own wording", () => {
    const advice = diagnose(
      'error: No version matching "expo" found (blocked by minimum-release-age: 604800)',
      context,
    );

    expect(advice?.lines.join("\n")).toContain("minimumReleaseAge");
  });

  test("recognises it from the config key as well as the flag", () => {
    expect(diagnose("minimumReleaseAge is set", context)).not.toBeNull();
  });

  test("names the flag that resolves it, with the project name filled in", () => {
    const advice = diagnose("blocked by minimum-release-age", context);

    expect(advice?.lines).toContain("create-react-agent-stack demo --allow-recent-packages");
  });

  test("names the pinned template so the person knows what pulled it in", () => {
    const advice = diagnose("blocked by minimum-release-age", context);

    expect(advice?.lines.join("\n")).toContain("default@sdk-57");
  });

  test("returns nothing for output it does not recognise", () => {
    expect(diagnose("ENOSPC: no space left on device", context)).toBeNull();
  });
});
