import { describe, expect, it } from "vitest";
import {
  lightFeeChoices, memberEventOccurrences, memberEventsPerMonth, memberMayCreateEvents, occurrenceOptions,
} from "@/lib/events/member-event-rules";

describe("events created by ordinary members", () => {
  it("allows a member to create events when the club allows at least one a month", () => {
    expect(memberMayCreateEvents({ max_member_events_per_month: 2 }, "member")).toBe(true);
    expect(memberMayCreateEvents({ max_member_events_per_month: 0 }, "member")).toBe(false);
    expect(memberMayCreateEvents({ max_member_events_per_month: 2 }, "visitor")).toBe(false);
    expect(memberMayCreateEvents({ max_member_events_per_month: 2 }, null)).toBe(false);
  });

  it("defaults to 1 event a month with at most 4 occurrences", () => {
    expect(memberEventsPerMonth({})).toBe(1);
    expect(memberEventOccurrences({})).toBe(4);
  });

  it("offers a member no more occurrences than the club allows", () => {
    expect(occurrenceOptions(false, 4)).toEqual([2, 3, 4]);
    expect(occurrenceOptions(false, 1)).toEqual([]);
    expect(Math.max(...occurrenceOptions(false, 20))).toBe(20);
    expect(occurrenceOptions(true, 4)).toEqual([4, 8, 12, 24, 52]);
  });

  it("never offers a member the option of the club paying the lights", () => {
    expect(lightFeeChoices(false)).toEqual(["creator", "attendees"]);
    expect(lightFeeChoices(true)).toContain("none");
  });
});
