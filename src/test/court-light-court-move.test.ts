import { describe, expect, it } from "vitest";
import { courtMoveOffConfirmed, courtMoveOrder, courtMovePending } from "../../supabase/functions/court-lights/court-move";

describe("court-only light transfer", () => {
  const sessions = [{ booking_id: "mine", court_id: 4 }];
  const bookings = [{ id: "mine", court_id: 1 }];
  it("processes Court 4 before Court 1 when moving down the court list", () => {
    expect(courtMoveOrder([{ id: 1 }, { id: 2 }, { id: 4 }], sessions, bookings).map((c) => c.id)).toEqual([4, 1, 2]);
  });
  it("keeps ordinary court order and does not mutate it", () => {
    const courts = [{ id: 1 }, { id: 4 }];
    expect(courtMoveOrder(courts, sessions, [{ id: "mine", court_id: 4 }])).toEqual(courts);
    expect(courts.map((c) => c.id)).toEqual([1, 4]);
  });
  it("waits while the same booking still has a session on its old court", () => {
    expect(courtMovePending("mine", 1, sessions)).toBe(true);
    expect(courtMovePending("mine", 1, [])).toBe(false);
    expect(courtMovePending("other", 1, sessions)).toBe(false);
    expect(courtMovePending("mine", 4, sessions)).toBe(false);
  });
  it("requires a live off status, never an offline remembered state or acknowledgement", () => {
    expect(courtMoveOffConfirmed({ online: true, output: false })).toBe(true);
    for (const state of [{ online: false, output: false }, { online: true, output: true }, { online: null, output: false }, { online: true, output: null }]) {
      expect(courtMoveOffConfirmed(state)).toBe(false);
    }
  });
});