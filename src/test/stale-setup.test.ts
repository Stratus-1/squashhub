import { describe, expect, it } from "vitest";
import { canonicalJson, setupChangedElsewhere } from "@/lib/smart-builder/stale-setup";

describe("stale setup guard", () => {
  const loaded = { playoff: { choice: "none" }, picks: { Mens: ["a"] } };
  it("allows saving when the tournament still holds the copy this screen loaded (key order ignored)", () => {
    const fromDb = { picks: { Mens: ["a"] }, playoff: { choice: "none" } };
    expect(setupChangedElsewhere(fromDb, canonicalJson(loaded))).toBe(false);
  });
  it("blocks an old screen from overwriting a newer no-play-off setup", () => {
    const oldScreen = canonicalJson({ playoff: { choice: "playoffs" }, picks: { Mens: ["a"] } });
    expect(setupChangedElsewhere(loaded, oldScreen)).toBe(true);
  });
  it("never blocks before anything was loaded", () => {
    expect(setupChangedElsewhere(loaded, null)).toBe(false);
  });
});

import { plannedThirdPlace } from "@/lib/tournaments/provisional-playoffs";
describe("3rd-place game", () => {
  it("exists only with both a semifinal and a final", () => {
    expect(plannedThirdPlace(["third"])).toBe(false);
    expect(plannedThirdPlace(["third", "sf", "final"])).toBe(true);
  });
});
