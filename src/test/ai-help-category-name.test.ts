import { describe, it, expect } from "vitest";
import { categoryDisplayLabel } from "../../supabase/functions/ai-help/category-label";
import { displayRawGroupLabel } from "@/lib/tournament-formats/group-labels";

// Owner rule (30 Dec 2026): a renamed category shows its new name everywhere, the help assistant included.
const keys = ["Mens A 2", "Mens B", "Beginners Run"];
const labels = { "Mens A 2": "Mens A" };
const beta = { answers: { categoryLabels: labels, originalStructure: { _unit_keys: keys } } };

describe("help assistant category names", () => {
  it("shows the organiser's Structure name without the stored suffix", () => {
    expect(categoryDisplayLabel(keys, labels, "Mens A 2 · Singles", 1)).toBe("Mens A");
  });
  it("uses the Structure key for categories that were never renamed", () => {
    expect(categoryDisplayLabel(keys, labels, "Mens B · Singles", 2)).toBe("Mens B");
    expect(categoryDisplayLabel(null, null, "Ladies", 1)).toBe("Ladies");
  });
  it("agrees with the screens' rule", () => {
    const cases: [string, number][] = [["Mens A 2 · Singles", 1], ["Mens B · Singles", 2], ["Beginners Run · Singles", 3], ["Something else", 1]];
    for (const [raw, g] of cases) expect(categoryDisplayLabel(keys, labels, raw, g)).toBe(displayRawGroupLabel(beta, raw, g));
    const k2 = ["Mens A::Pool 1"], l2 = { "Mens A": "Men's Premier" };
    expect(categoryDisplayLabel(k2, l2, "Mens A › Pool 1 · Singles", 1))
      .toBe(displayRawGroupLabel({ answers: { categoryLabels: l2, originalStructure: { _unit_keys: k2 } } }, "Mens A › Pool 1 · Singles", 1));
  });
});
