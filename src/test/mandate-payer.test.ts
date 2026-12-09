import { describe, expect, it } from "vitest";
import { mayPayFor } from "../../supabase/functions/_shared/mandate-payer";

// A member given "pay my fees" access may set up the monthly payment for that member.
describe("who may set up a recurring payment for a member", () => {
  it("allows the member's own login", () => expect(mayPayFor("u1", "u1", false)).toBe(true));
  it("allows a login with pay-fees access", () => expect(mayPayFor("u1", "u2", true)).toBe(true));
  it("refuses any other login", () => expect(mayPayFor("u1", "u2", false)).toBe(false));
  it("refuses when nobody is signed in", () => expect(mayPayFor(null, null, true)).toBe(false));
});
