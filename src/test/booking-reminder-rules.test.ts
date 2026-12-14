import { describe, expect, it } from "vitest";
import { bookingReminderPlayers, bookingReminderWindow } from "../../supabase/functions/reminders/booking-reminder";

const H = 60 * 60 * 1000;
const start = Date.parse("2026-12-15T16:00:00Z");

describe("court booking reminders follow the club setup", () => {
  it("sends 3 hours before when the club chose 3 hours", () => {
    expect(bookingReminderWindow({ nowMs: start - 3 * H - 60000, startMs: start, hours: 3 }).due).toBe(false);
    expect(bookingReminderWindow({ nowMs: start - 3 * H + 60000, startMs: start, hours: 3 }).due).toBe(true);
    expect(bookingReminderWindow({ nowMs: start + 1, startMs: start, hours: 3 }).due).toBe(false);
  });

  it("does not send a 24-hour reminder long after its time, or for a booking made later", () => {
    expect(bookingReminderWindow({ nowMs: start - 2 * H, startMs: start, hours: 24 }).due).toBe(false);
    expect(bookingReminderWindow({ nowMs: start - 2 * H, startMs: start, hours: 3, createdMs: start - 2.5 * H }).due).toBe(false);
    expect(bookingReminderWindow({ nowMs: start - 23 * H, startMs: start, hours: 24, createdMs: start - 48 * H }).due).toBe(true);
  });

  it("no reminder when the hours are zero", () => {
    expect(bookingReminderWindow({ nowMs: start - H, startMs: start, hours: 0 }).due).toBe(false);
  });

  it("reminds both players, each once", () => {
    const a = "11111111-1111-1111-1111-111111111111";
    const b = "22222222-2222-2222-2222-222222222222";
    const u = "33333333-3333-3333-3333-333333333333";
    expect(bookingReminderPlayers({ club_member_id: a, user_id: u, opponent_member_id: b, opponent_id: null })).toEqual([
      { memberId: a, userId: u },
      { memberId: b, userId: null },
    ]);
    expect(bookingReminderPlayers({ club_member_id: a, opponent_member_id: a })).toHaveLength(1);
    expect(bookingReminderPlayers({ club_member_id: a, opponent_id: "Visitor" })).toHaveLength(1);
  });
});
