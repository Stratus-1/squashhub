import { describe, expect, it } from "vitest";
import { clubBooksThroughGobook, gobookChangeDecision } from "@/lib/bookings/gobook-change";

const now = Date.parse("2026-12-10T08:00:00+02:00");
const base = {
  apiMode: true,
  hasPersonalLogin: false,
  rowMemberId: "brett",
  myMemberId: "gerhard",
  canManageOthers: false,
  externalBookingId: "3706129",
  startMs: Date.parse("2026-12-10T16:30:00+02:00"),
  nowMs: now,
};

describe("changing a GoBook booking from SquashHub", () => {
  it("lets a holder of the others'-bookings permission cancel another member's booking, naming that member", () => {
    const d = gobookChangeDecision({ ...base, canManageOthers: true });
    expect(d.allowed).toBe(true);
    expect(d.memberId).toBe("brett");
  });

  it("lets a permission holder cancel a booking that could not be matched to a member", () => {
    const d = gobookChangeDecision({ ...base, rowMemberId: null, canManageOthers: true });
    expect(d.allowed).toBe(true);
  });

  it("refuses an ordinary member on someone else's booking", () => {
    const d = gobookChangeDecision(base);
    expect(d.allowed).toBe(false);
    expect(d.reason).toMatch(/permission to change other members' bookings/);
  });

  it("lets a member cancel his own booking", () => {
    expect(gobookChangeDecision({ ...base, rowMemberId: "gerhard" }).allowed).toBe(true);
  });

  it("keeps GoBook's one-hour limit even for permission holders", () => {
    const d = gobookChangeDecision({ ...base, canManageOthers: true, nowMs: Date.parse("2026-12-10T15:45:00+02:00") });
    expect(d.allowed).toBe(false);
    expect(d.reason).toMatch(/within 1 hour/);
    expect(d.canClearLocally).toBe(true);
  });

  it("offers the SquashHub-only clear only to authorised people, and not once the game has ended", () => {
    const late = Date.parse("2026-12-10T16:40:00+02:00");
    const endMs = Date.parse("2026-12-10T17:15:00+02:00");
    expect(gobookChangeDecision({ ...base, rowMemberId: "gerhard", nowMs: late, endMs }).canClearLocally).toBe(false);
    expect(gobookChangeDecision({ ...base, canManageOthers: true, nowMs: late, endMs }).canClearLocally).toBe(true);
    expect(gobookChangeDecision({ ...base, canManageOthers: true, nowMs: endMs + 1, endMs }).canClearLocally).toBe(false);
    expect(gobookChangeDecision({ ...base, canManageOthers: true }).canClearLocally).toBe(false);
  });
});

describe("a club that has left GoBook", () => {
  it("no longer treats its old imported bookings as GoBook bookings", () => {
    // Uitsig, 14 Dec 2026: connection details still saved, but the club books in SquashHub.
    expect(clubBooksThroughGobook({ external_booking_provider: null, uses_gobook: false })).toBe(false);
    expect(clubBooksThroughGobook(null)).toBe(false);
  });

  it("keeps GoBook rules for clubs still booking through GoBook", () => {
    expect(clubBooksThroughGobook({ external_booking_provider: "gobook" })).toBe(true);
    expect(clubBooksThroughGobook({ external_booking_provider: null, uses_gobook: true })).toBe(true);
  });
});
