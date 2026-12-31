import { describe, expect, it } from "vitest";
import { displayRawGroupLabel } from "@/lib/tournament-formats/group-labels";

const beta = {
  answers: {
    originalStructure: { _unit_keys: ["Mens", "Ladies 2", "Mixed 2"] },
    categoryLabels: { "Ladies 2": "Ladies", "Mixed 2": "Mixed" },
  },
};

describe("displayRawGroupLabel", () => {
  it("uses the Structure name without the stored discipline suffix", () => {
    expect(displayRawGroupLabel(beta, "Mixed 2 · Doubles", 3)).toBe("Mixed");
    expect(displayRawGroupLabel(beta, "Ladies 2 · Doubles", 2)).toBe("Ladies");
  });
  it("uses the Structure key for un-renamed categories and leaves legacy labels unchanged", () => {
    expect(displayRawGroupLabel(beta, "Mens · Doubles", 1)).toBe("Mens");
    expect(displayRawGroupLabel(null, "Mixed 2 · Doubles", 3)).toBe("Mixed 2 · Doubles");
  });
});
