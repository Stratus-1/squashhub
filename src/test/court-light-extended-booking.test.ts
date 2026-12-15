import { describe, expect, it } from "vitest";
import { relayTimerNeedsExtending, relayTimerOffAt } from "../../supabase/functions/court-lights/relay-confirm";

// Booking made at 06:28 for the slot ending 06:45; the next slot (to 07:30) is added afterwards.
const at = (hhmm: string) => Date.parse(`2026-12-15T${hhmm}:00+02:00`);
const secondsUntil = (now: number, end: string) => (at(end) - now) / 1000;

describe("court lights follow a booking that was lengthened", () => {
  it("records when the switch's own timer will turn the lights off", () => {
    const now = at("06:28");
    expect(relayTimerOffAt(now, secondsUntil(now, "06:45"))).toBe(new Date(at("06:45")).toISOString());
    expect(relayTimerOffAt(now, undefined)).toBeNull();
    expect(relayTimerOffAt(now, 0)).toBeNull();
  });

  it("leaves the lights alone while the booking still ends when the timer fires", () => {
    const off = relayTimerOffAt(at("06:28"), secondsUntil(at("06:28"), "06:45"));
    expect(relayTimerNeedsExtending(off, at("06:40"), secondsUntil(at("06:40"), "06:45"))).toBe(false);
  });

  it("switches on again with the new end once the next slot was added", () => {
    const off = relayTimerOffAt(at("06:28"), secondsUntil(at("06:28"), "06:45"));
    // added before the old end: lights still on, timer must be moved
    expect(relayTimerNeedsExtending(off, at("06:40"), secondsUntil(at("06:40"), "07:30"))).toBe(true);
    // added after the old timer already switched the lights off
    expect(relayTimerNeedsExtending(off, at("06:47"), secondsUntil(at("06:47"), "07:30"))).toBe(true);
  });

  it("does nothing for sessions that have no recorded timer", () => {
    expect(relayTimerNeedsExtending(null, at("06:40"), secondsUntil(at("06:40"), "07:30"))).toBe(false);
  });
});
