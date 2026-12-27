import { describe, expect, it } from "vitest";
import { canWatchSlot, dayFromSearch, watchForBooking } from "@/lib/bookings/slot-watch";

const now = new Date("2026-12-10T12:00:00");
const booking = { id: "b1", court_id: 1, start_time: "18:00:00", end_time: "18:45:00", user_id: "u-other", club_member_id: "m-other" };

describe("the day a link opens", () => {
  it("reads both spellings, and never a day that has passed", () => {
    const today = new Date("2026-12-10T12:00:00");
    expect(dayFromSearch("?day=2026-12-12", today).getDate()).toBe(12);
    expect(dayFromSearch("?date=2026-12-13&court=1", today).getDate()).toBe(13);
    expect(dayFromSearch("?date=2026-12-09", today)).toBe(today);
  });
});

describe("waiting for a booked slot", () => {
  it("a member may wait for someone else's future booking", () => {
    expect(canWatchSlot({ booking, dateStr: "2026-12-12", userId: "u-me", memberId: "m-me", now })).toBe(true);
  });
  it("not for his own booking, as booker or as 2nd player", () => {
    expect(canWatchSlot({ booking: { ...booking, club_member_id: "m-me" }, dateStr: "2026-12-12", userId: "u-me", memberId: "m-me", now })).toBe(false);
    expect(canWatchSlot({ booking: { ...booking, opponent_member_id: "m-me" }, dateStr: "2026-12-12", userId: "u-me", memberId: "m-me", now })).toBe(false);
  });
  it("not for a slot that has started, a blocked slot or a planned tournament game", () => {
    expect(canWatchSlot({ booking, dateStr: "2026-12-09", userId: "u-me", memberId: "m-me", now })).toBe(false);
    expect(canWatchSlot({ booking: { ...booking, is_blocked: true }, dateStr: "2026-12-12", userId: "u-me", memberId: "m-me", now })).toBe(false);
    expect(canWatchSlot({ booking: { ...booking, id: "champ-9" }, dateStr: "2026-12-12", userId: "u-me", memberId: "m-me", now })).toBe(false);
  });
  it("shows how many are waiting on the booked slot, and whether I am one of them", () => {
    const watches = [
      { court_id: 1, start_time: "18:00:00", end_time: "18:45:00", waiting: 2, mine: true },
      { court_id: 2, start_time: "18:00:00", end_time: "18:45:00", waiting: 5, mine: false },
    ];
    expect(watchForBooking(watches, booking)).toEqual({ waiting: 2, mine: true });
    expect(watchForBooking(watches, { ...booking, court_id: 3 })).toBeNull();
  });
  it("an email link opens the slot's day, but never a past day", () => {
    expect(dayFromSearch("?day=2026-12-12", now).getDate()).toBe(12);
    expect(dayFromSearch("?day=2026-12-01", now)).toBe(now);
    expect(dayFromSearch("?day=nonsense", now)).toBe(now);
  });
});
