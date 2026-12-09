import { describe, expect, it } from "vitest";
import { delegatePurposeAllowed, mayPayFor } from "../../supabase/functions/_shared/mandate-payer";

// A member given "pay my fees" access may set up the monthly payment for that member.
describe("who may set up a recurring payment for a member", () => {
  it("allows the member's own login", () => expect(mayPayFor("u1", "u1", false)).toBe(true));
  it("allows a login with pay-fees access", () => expect(mayPayFor("u1", "u2", true)).toBe(true));
  it("refuses any other login", () => expect(mayPayFor("u1", "u2", false)).toBe(false));
  it("refuses when nobody is signed in", () => expect(mayPayFor(null, null, true)).toBe(false));
});

// Willem, 9 Dec 2026: someone with pay-fees access may also pay once-off for that member.
describe("once-off payments for another member", () => {
  it("covers fees and the account balance", () => {
    expect(delegatePurposeAllowed("fee")).toBe(true);
    expect(delegatePurposeAllowed("topup")).toBe(true);
  });
  it("does not cover tournament entries or visitor fees", () => {
    expect(delegatePurposeAllowed("tournament")).toBe(false);
    expect(delegatePurposeAllowed("visitor_fee")).toBe(false);
  });
});
