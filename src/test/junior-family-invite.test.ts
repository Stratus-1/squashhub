import { isSafeJoinPath } from "@/lib/tournaments/join-flow";
import { describe, expect, it } from "vitest";
import { childProblem, familyLoginStep, familyProblem, isMinor, ownEmailProblem } from "@/lib/juniors/family-invite";

const today = new Date(2026, 11, 3);
const child = { name: "Test Player", gender: "female" as const, dob: "2014-12-30", clubId: "club" };
const family = { parentName: "Test Parent", parentPhone: "0820000000", parentEmail: "parent@example.com", address: "1 Court Street", consent: true };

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
  it("offers a login only after a player is registered with consent", () => {
    const pending = { loginLinked: false, loginMine: false, children: [{ status: "pending", loginState: "none" as const }] };
    const done = { ...pending, children: [{ status: "registered", loginState: "none" as const }] };
    expect(familyLoginStep(pending, true)).toBe("hidden");
    expect(familyLoginStep(done, false)).toBe("sign_in");
    expect(familyLoginStep(done, true)).toBe("add");
  });
  it("never offers the players to a second login", () => {
    const v = { loginLinked: true, loginMine: false, children: [{ status: "registered", loginState: "parent" as const }] };
    expect(familyLoginStep(v, true)).toBe("other_login");
    expect(familyLoginStep({ ...v, loginMine: true }, true)).toBe("manage");
  });
  it("the parent's email is required, because the parent login uses it", () => {
    expect(familyProblem({ ...family, parentEmail: "" }, "2014-05-21", today)).toMatch(/email/i);
  });
  it("a player's own login needs the player's own email", () => {
    expect(ownEmailProblem("parent@example.com", "Parent@Example.com")).toMatch(/not yours/);
    expect(ownEmailProblem("child", "parent@example.com")).toMatch(/own email/);
    expect(ownEmailProblem("child@example.com", "parent@example.com")).toBeNull();
  });
  it("only a real family link is a safe return path after confirming an email", () => {
    expect(isSafeJoinPath("/junior-family/" + "a1".repeat(24))).toBe(true);
    expect(isSafeJoinPath("/junior-family/../admin")).toBe(false);
  });
});
