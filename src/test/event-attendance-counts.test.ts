import { describe, expect, it } from "vitest";
import { eventAttendanceKey, summariseEventAttendance } from "@/lib/events/attendance-counts";

describe("event attendance totals", () => {
  it("counts confirmed and declined members as invited, but excludes members who left", () => {
    const result = summariseEventAttendance(
      [{ eventId: "event-1" }],
      [
        { event_id: "event-1", club_member_id: "a", status: "invited" },
        { event_id: "event-1", club_member_id: "b", status: "confirmed" },
        { event_id: "event-1", club_member_id: "c", status: "declined" },
        { event_id: "event-1", club_member_id: "d", status: "left" },
      ],
      [],
    );
    expect(result[eventAttendanceKey("event-1")]).toEqual({ invited: 3, confirmed: 1 });
  });

  it("uses the occurrence answers instead of carrying a series confirmation into a new week", () => {
    const result = summariseEventAttendance(
      [{ eventId: "event-1", instanceId: "instance-1" }],
      [
        { event_id: "event-1", club_member_id: "a", status: "confirmed" },
        { event_id: "event-1", club_member_id: "b", status: "invited" },
      ],
      [{ instance_id: "instance-1", club_member_id: "b", status: "confirmed" }],
    );
    expect(result[eventAttendanceKey("event-1", "instance-1")]).toEqual({ invited: 2, confirmed: 1 });
  });
});
