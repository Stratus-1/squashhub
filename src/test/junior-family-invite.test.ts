import { describe, expect, it } from "vitest";
import { childProblem, familyProblem, isMinor } from "@/lib/juniors/family-invite";

const today = new Date(2026, 11, 3);
const child = { name: "Test Player", gender: "female" as const, dob: "2014-12-30", clubId: "club" };
const family = { parentName: "Test Parent", parentPhone: "0820000000", parentEmail: "", address: "1 Court Street", consent: true };

describe("junior family link", () => {
  it("cannot be finished without a club", () => {
    expect(childProblem({ ...child, clubId: "" })).toMatch(/club/i);
    expect(childProblem(child)).toBeNull();
  });
  it("needs boy or girl confirmed", () => {
    expect(childProblem({ ...child, gender: "" })).toMatch(/boy or girl/i);
  });
  it("needs a parent's consent for a player under 18", () => {
    expect(familyProblem({ ...family, consent: false }, child.dob, today)).toMatch(/consent/i);
    expect(familyProblem(family, child.dob, today)).toBeNull();
  });
  it("needs no consent once the player is 18", () => {
    expect(isMinor("2008-12-03", today)).toBe(false);
    expect(isMinor("2008-12-04", today)).toBe(true);
    expect(familyProblem({ ...family, consent: false }, "2008-12-03", today)).toBeNull();
  });
});
