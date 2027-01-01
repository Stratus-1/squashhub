import { describe, expect, it } from "vitest";
import { closestTime, courtAt, freeTimes } from "./challenge-times";

const club = { booking_slot_minutes: 45, booking_open_time: "17:15", booking_last_slot_time: "19:30" };
const courts = [{ id: 1 }, { id: 2 }];
const booked = (court_id: number, start_time: string, end_time: string, club_member_id = "x") => ({ court_id, start_time, end_time, club_member_id });

describe("free times for a challenge", () => {
  it("takes another court when the first is booked, and leaves out a time when all are", () => {
    const list = [booked(1, "18:00:00", "18:45:00"), booked(1, "18:45:00", "19:30:00"), booked(2, "18:45:00", "19:30:00")];
    expect(freeTimes(club, courts, list, [])).toEqual([{ time: "17:15", courtId: 2 }]);
  });
  it("leaves out a time when one of the two already plays, and what is over today", () => {
    expect(freeTimes(club, courts, [booked(2, "18:00:00", "18:45:00", "alex")], ["sam", "alex"], 17 * 60 + 30).map((t) => t.time)).toEqual(["18:45"]);
  });
  it("needs a whole hour, however long the club's times are", () => {
    const half = { booking_slot_minutes: 30, booking_open_time: "18:00", booking_last_slot_time: "19:30" };
    expect(freeTimes(half, [{ id: 1 }], [booked(1, "19:00:00", "19:30:00")], []).map((t) => t.time)).toEqual(["18:00"]);
  });
  it("keeps the court of the challenge while it is free, else takes another, else says why not", () => {
    const first = booked(1, "18:00:00", "18:45:00"), second = booked(2, "18:45:00", "19:30:00");
    expect(courtAt(courts, [], [], "18:00", 2)).toEqual({ courtId: 2 });
    expect(courtAt(courts, [first], [], "18:00", 1)).toEqual({ courtId: 2 });
    expect(courtAt(courts, [first, second], [], "18:00", 1).no).toMatch(/No court/);
    expect(courtAt(courts, [booked(1, "18:00:00", "18:45:00", "sam")], ["sam", "alex"], "18:00", 2).no).toMatch(/already on court/);
  });
  it("suggests the closest free time", () => expect(closestTime([{ time: "16:30" }, { time: "18:45" }], "18:00")?.time).toBe("18:45"));
});
