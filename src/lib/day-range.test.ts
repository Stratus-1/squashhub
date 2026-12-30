import { describe, expect, it } from "vitest";
import { dayRange } from "./day-range";

describe("the days of a tournament", () => {
  const now = new Date("2026-12-28T12:00:00");
  it("reads like people write it", () => {
    expect(dayRange("2026-12-26", "2027-01-18", now)).toBe("26 Dec to 18 Jan 2027");
    expect(dayRange("2026-12-10", "2026-12-11", now)).toBe("10 to 11 Dec");
    expect(dayRange("2026-12-10", "2026-12-10", now)).toBe("10 Dec");
    expect(dayRange("2025-12-30", "2026-01-02", now)).toBe("30 Dec 2025 to 2 Jan");
  });
  it("manages with one date, or none", () => {
    expect(dayRange("2026-12-10", null, now)).toBe("10 Dec");
    expect(dayRange(null, undefined, now)).toBe("");
  });
});
