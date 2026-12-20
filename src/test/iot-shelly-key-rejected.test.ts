import { describe, expect, it } from "vitest";
import { combineKeyChecks, isKeyRejected, nextKeyState } from "../../supabase/functions/iot-connectivity-monitor/key-state";

const T0 = "2026-12-20T10:00:00.000Z";
const at = (min: number) => new Date(new Date(T0).getTime() + min * 60_000).toISOString();
const GRACE = 5 * 60_000;

describe("Shelly Cloud key no longer accepted", () => {
  it("recognises Shelly Cloud's refusal of a key", () => {
    expect(isKeyRejected(401, '{"isok":false,"errors":{"invalid_token":"The login information is invalid! Please login again!"},"error":"UNAUTHORIZED"}')).toBe(true);
    expect(isKeyRejected(200, '{"isok":false,"errors":{"invalid_token":"x"}}')).toBe(true);
  });
  it("does not treat busy, broken or normal answers as a refused key", () => {
    expect(isKeyRejected(429, "Too many requests")).toBe(false);
    expect(isKeyRejected(500, "")).toBe(false);
    expect(isKeyRejected(200, '[{"id":"a","online":0}]')).toBe(false);
  });
  it("a good read on any server means the key works; no answer means unknown", () => {
    expect(combineKeyChecks(["rejected", "ok"])).toBe(false);
    expect(combineKeyChecks(["rejected", "unknown"])).toBe(true);
    expect(combineKeyChecks(["unknown"])).toBeNull();
    expect(combineKeyChecks([])).toBeNull();
  });
  it("waits for the grace period, then alerts exactly once", () => {
    const first = nextKeyState({ rejectedSince: null, alertSentAt: null }, true, T0, GRACE);
    expect(first).toEqual({ rejectedSince: T0, alertSentAt: null, action: null });
    const early = nextKeyState(first, true, at(3), GRACE);
    expect(early.action).toBeNull();
    const due = nextKeyState(early, true, at(5), GRACE);
    expect(due).toEqual({ rejectedSince: T0, alertSentAt: at(5), action: "alert" });
    expect(nextKeyState(due, true, at(60), GRACE).action).toBeNull();
  });
  it("sends one working-again notice only after an alert went out", () => {
    expect(nextKeyState({ rejectedSince: T0, alertSentAt: at(5) }, false, at(30), GRACE))
      .toEqual({ rejectedSince: null, alertSentAt: null, action: "restored" });
    expect(nextKeyState({ rejectedSince: T0, alertSentAt: null }, false, at(2), GRACE).action).toBeNull();
  });
  it("changes nothing while Shelly Cloud cannot be reached", () => {
    const prev = { rejectedSince: T0, alertSentAt: null };
    expect(nextKeyState(prev, null, at(30), GRACE)).toEqual({ ...prev, action: null });
  });
});
