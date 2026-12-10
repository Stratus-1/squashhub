import { describe, expect, it } from "vitest";
import { shouldRequestImmediateLightSweep } from "../../supabase/functions/court-lights-schedule/immediate-sweep";

const activeBooking = {
  status: "active",
  lightsRequested: true,
  startSec: 1_000,
  endSec: 3_700,
};

describe("immediate lights when an in-progress booking is saved", () => {
  it("requests a sweep when a booking is saved with eight seconds remaining", () => {
    expect(shouldRequestImmediateLightSweep({ ...activeBooking, nowSec: 3_692 })).toBe(true);
  });

  it("does not request a sweep before the booking starts", () => {
    expect(shouldRequestImmediateLightSweep({ ...activeBooking, nowSec: 999 })).toBe(false);
  });

  it("does not request a sweep once the booking has ended", () => {
    expect(shouldRequestImmediateLightSweep({ ...activeBooking, nowSec: 3_700 })).toBe(false);
  });

  it("does not request a sweep when automatic lights are off", () => {
    expect(shouldRequestImmediateLightSweep({ ...activeBooking, lightsRequested: false, nowSec: 2_000 })).toBe(false);
  });

  it("does not request a sweep for a cancelled booking", () => {
    expect(shouldRequestImmediateLightSweep({ ...activeBooking, status: "cancelled", nowSec: 2_000 })).toBe(false);
  });
});
