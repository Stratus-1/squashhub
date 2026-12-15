import { describe, expect, it } from "vitest";
import { periodCoversDate, periodDates, startDateProblem, temporaryBookingDecision, visitorPassStatusLabel } from "@/lib/visitor-pass";

const sast = (d: string) => new Date(`${d}T00:00:00+02:00`).toISOString();
const active = (from: string, until: string) => ({ status: "active" as const, valid_from: sast(from), valid_until: sast(until) });

describe("temporary membership and dated pass periods", () => {
  it("1 day starting 10 March ends the next day", () => {
    expect(periodDates("day", "2027-03-10")).toEqual({ start: "2027-03-10", lastDay: "2027-03-10", ends: "2027-03-11" });
  });

  it("3 days starting 10 March cover 10, 11 and 12 March and end on the fourth day", () => {
    expect(periodDates("three_day", "2027-03-10")).toEqual({ start: "2027-03-10", lastDay: "2027-03-12", ends: "2027-03-13" });
  });

  it("a month starting 10 March runs to 10 April", () => {
    expect(periodDates("month", "2027-03-10")).toEqual({ start: "2027-03-10", lastDay: "2027-04-09", ends: "2027-04-10" });
  });

  it("a month starting 31 January runs to the last day of February", () => {
    expect(periodDates("month", "2027-01-31").ends).toBe("2027-02-28");
    expect(periodDates("month", "2027-12-15").ends).toBe("2028-01-15");
  });

  it("refuses a start date in the past and accepts today", () => {
    const now = new Date("2027-03-10T09:00:00+02:00");
    expect(startDateProblem("2027-03-09", now)).toBeTruthy();
    expect(startDateProblem("2027-03-10", now)).toBeNull();
  });

  it("lets him book only dates inside an approved, paid period, also before it starts", () => {
    const now = new Date("2027-03-08T09:00:00+02:00");
    const period = active("2027-03-10", "2027-03-13");
    expect(periodCoversDate(period, "2027-03-09", now)).toBe(false);
    expect(periodCoversDate(period, "2027-03-10", now)).toBe(true);
    expect(periodCoversDate(period, "2027-03-12", now)).toBe(true);
    expect(periodCoversDate(period, "2027-03-13", now)).toBe(false);
    expect(temporaryBookingDecision({ passes: [period], dateIso: "2027-03-11", now }).allowed).toBe(true);
    expect(temporaryBookingDecision({ passes: [period], dateIso: "2027-03-14", now }).allowed).toBe(false);
  });

  it("does not let him book before approval or before payment", () => {
    const now = new Date("2027-03-08T09:00:00+02:00");
    const waiting = { status: "pending_approval" as const, valid_from: null, valid_until: null };
    const unpaid = { status: "pending_payment" as const, valid_from: null, valid_until: null };
    expect(temporaryBookingDecision({ passes: [waiting], dateIso: "2027-03-10", now })).toMatchObject({ allowed: false, reason: expect.stringContaining("approve") });
    expect(temporaryBookingDecision({ passes: [unpaid], dateIso: "2027-03-10", now })).toMatchObject({ allowed: false, reason: expect.stringContaining("not paid") });
    expect(temporaryBookingDecision({ passes: [], dateIso: "2027-03-10", now }).allowed).toBe(false);
  });

  it("an ended period no longer lets him book, so a new one must be requested", () => {
    const now = new Date("2027-03-20T09:00:00+02:00");
    expect(temporaryBookingDecision({ passes: [active("2027-03-10", "2027-03-13")], dateIso: "2027-03-21", now }).allowed).toBe(false);
  });

  it("shows a paid period that has not started as starting later, not expired", () => {
    const now = new Date("2027-03-08T09:00:00+02:00");
    expect(visitorPassStatusLabel(active("2027-03-10", "2027-03-13") as any, now)).toBe("Starts later");
    expect(visitorPassStatusLabel(active("2027-03-01", "2027-03-02") as any, now)).toBe("Expired");
  });
});
