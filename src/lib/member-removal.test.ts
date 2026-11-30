import { describe, expect, it } from "vitest";
import { memberRemovalNeedsRetire } from "./member-removal";

describe("removing a member with history", () => {
  it("ends the membership instead of erasing when history blocks the delete", () => {
    expect(memberRemovalNeedsRetire({ code: "23503" })).toBe(true);
    expect(memberRemovalNeedsRetire({ code: "42501" })).toBe(true);
  });
  it("reports any other failure as an error", () => {
    expect(memberRemovalNeedsRetire({ code: "PGRST116" })).toBe(false);
    expect(memberRemovalNeedsRetire(null)).toBe(false);
  });
});
