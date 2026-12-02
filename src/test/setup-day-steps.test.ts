import { describe, expect, it } from "vitest";
import { setupDaySteps } from "@/lib/smart-builder/setup-day-steps";

describe("setup dates versus managed court allocation", () => {
  it("keeps dates before invitations without requiring a setup court step in the pilot", () => {
    expect(setupDaySteps(true)).toEqual(["Dates"]);
  });
  it("preserves court setup for clubs without the management allocation page", () => {
    expect(setupDaySteps(false)).toEqual(["Dates", "Courts"]);
  });
});