import { describe, expect, it } from "vitest";
import { challengeLengths, challengeMinutes, closestTime, courtAt, freeTimes } from "./challenge-times";

const club = { booking_slot_minutes: 45, booking_open_time: "17:15", booking_last_slot_time: "19:30" };
const courts = [{ id: 1 }, { id: 2 }];
const booked = (court_id: number, start_time: string, end_time: string, club_member_id = "x") => ({ court_id, start_time, end_time, club_member_id });

describe("free times for a challenge", () => {
  it("takes another court when the first is booked, and leaves out a time when all are", () => {
    const list = [booked(1, "18:00:00", "18:45:00"), booked(1, "18:45:00", "19:30:00"), booked(2, "18:45:00", "19:30:00")];
    expect(freeTimes(club, courts, list, [], 60)).toEqual([{ time: "17:15", courtId: 2 }]);
  });
  it("leaves out a time when one of the two already plays, and what is over today", () => {
    expect(freeTimes(club, courts, [booked(2, "18:00:00", "18:45:00", "alex")], ["sam", "alex"], 60, 17 * 60 + 30).map((t) => t.time)).toEqual(["18:45"]);
  });
  it("needs a whole hour, however long the club's times are", () => {
    const half = { booking_slot_minutes: 30, booking_open_time: "18:00", booking_last_slot_time: "19:30" };
    expect(freeTimes(half, [{ id: 1 }], [booked(1, "19:00:00", "19:30:00")], [], 60).map((t) => t.time)).toEqual(["18:00"]);
  });
  it("keeps the court of the challenge while it is free, else takes another, else says why not", () => {
    const first = booked(1, "18:00:00", "18:45:00"), second = booked(2, "18:45:00", "19:30:00");
    expect(courtAt(courts, [], [], "18:00", 60, 2)).toEqual({ courtId: 2 });
    expect(courtAt(courts, [first], [], "18:00", 60, 1)).toEqual({ courtId: 2 });
    expect(courtAt(courts, [first, second], [], "18:00", 60, 1).no).toMatch(/No court/);
    expect(courtAt(courts, [booked(1, "18:00:00", "18:45:00", "sam")], ["sam", "alex"], "18:00", 60, 2).no).toMatch(/already on court/);
  });
  it("lets a club with times of 45 minutes choose one or two of them, and takes an hour elsewhere", () => {
    expect(challengeLengths(club)).toEqual([45, 90]);
    expect(challengeLengths({ booking_slot_minutes: 30 })).toEqual([60]);
    expect([challengeMinutes({ duration_minutes: 90 }, club), challengeMinutes({}, club), challengeMinutes(null, null)]).toEqual([90, 45, 60]);
    expect([challengeMinutes({ duration_minutes: 45, counter_date: "2027-01-07", counter_duration_minutes: 90 }, club), challengeMinutes({ duration_minutes: 90, counter_date: "2027-01-07" }, club)]).toEqual([90, 90]);
    expect(freeTimes(club, [{ id: 1 }], [booked(1, "18:45:00", "19:30:00")], [], 45).map((t) => t.time)).toEqual(["17:15", "18:00", "19:30"]);
    expect(freeTimes(club, [{ id: 1 }], [booked(1, "18:45:00", "19:30:00")], [], 90).map((t) => t.time)).toEqual(["17:15"]);
  });
  it("suggests the closest free time", () => expect(closestTime([{ time: "16:30" }, { time: "18:45" }], "18:00")?.time).toBe("18:45"));
});
