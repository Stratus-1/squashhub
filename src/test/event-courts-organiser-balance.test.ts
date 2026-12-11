import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Owner rule (11 Dec 2026): events always go ahead. The organiser's balance
// never stops the courts of his own event; ordinary bookings keep the top-up rule.
const dir = resolve(process.cwd(), "drizzle/migrations");
const latest = readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .reverse()
  .map((f) => readFileSync(resolve(dir, f), "utf8"))
  .find((sql) => /CREATE OR REPLACE FUNCTION public\.enforce_booking_credit_allowance\(\)/.test(sql)) ?? "";

describe("booking balance rule and event courts", () => {
  const exemptionAt = latest.indexOf("NEW.source='club_event' AND NEW.event_id IS NOT NULL AND EXISTS");
  const exemption = latest.slice(exemptionAt, latest.indexOf("THEN RETURN NEW", exemptionAt));

  it("skips the top-up check for the organiser's own event courts, before the balance gate", () => {
    expect(exemptionAt).toBeGreaterThan(-1);
    expect(exemptionAt).toBeLessThan(latest.indexOf("Top up R% before booking a court"));
  });

  it("proves the event from saved rows, never from the booking's label alone", () => {
    expect(exemption).toContain("e.created_by=v_actor");
    expect(exemption).toContain("e.club_id=v_club");
    expect(exemption).toContain("e.status='active'");
    expect(exemption).toContain("i.instance_date=NEW.date");
    expect(exemption).toContain("ec.court_id=NEW.court_id");
    expect(exemption).toContain("NEW.start_time>=e.start_time AND NEW.end_time<=e.end_time");
  });

  it("keeps the ownership check ahead of the exemption and the top-up rule for other bookings", () => {
    expect(latest.indexOf("Booking member ownership mismatch")).toBeLessThan(exemptionAt);
    expect(latest).toContain("Top up R% before booking a court");
  });
});
