import { describe, it, expect } from "vitest";
import { playoffLaterLocked } from "@/lib/smart-builder/structure-playoffs";

/**
 * Willem's rule: once play-offs are selected in the structure setup, "Decide later" may not be opted.
 * The structure page's ticked rounds are the source of truth, so the lock follows them exactly.
 */
const planned = { "Mens::Doubles": ["qf", "sf"], "Ladies::Doubles": [], "": [] } as Record<string, string[]>;

describe("playoffLaterLocked", () => {
  it("does not lock anything when the structure page ticked no play-offs", () => {
    expect(playoffLaterLocked(null)).toBe(false);
    expect(playoffLaterLocked(null, "Mens::Doubles")).toBe(false);
    expect(playoffLaterLocked({ "Mens::Doubles": [] })).toBe(false);
    expect(playoffLaterLocked({ "Mens::Doubles": [] }, "Mens::Doubles")).toBe(false);
  });

  it("locks the category whose play-offs are ticked, and the event as a whole", () => {
    expect(playoffLaterLocked(planned, "Mens::Doubles")).toBe(true);
    expect(playoffLaterLocked(planned)).toBe(true);
  });

  it("leaves a category with nothing ticked free to decide later", () => {
    expect(playoffLaterLocked(planned, "Ladies::Doubles")).toBe(false);
    expect(playoffLaterLocked(planned, "Mixed::Doubles")).toBe(false);
  });
});
