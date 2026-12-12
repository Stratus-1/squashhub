import { describe, expect, it } from "vitest";
import { bluetoothLightsMs, isRelayUnreachable, shouldAutoBluetoothLights } from "@/lib/shelly-lights";
import { bluetoothSwitchOnRefusal } from "../../supabase/functions/court-lights/manual-lights";

const response = (status: number, body: unknown) => ({ context: new Response(JSON.stringify(body), { status }) });

describe("Lights fall back to Bluetooth when the court switch is offline", () => {
  it("falls back only when the server says the switch could not be reached", async () => {
    expect(await isRelayUnreachable(response(502, { error: "Shelly on failed", code: "relay_unreachable" }))).toBe(true);
    expect(await isRelayUnreachable(response(403, { error: "Your membership is suspended" }))).toBe(false);
    expect(await isRelayUnreachable(response(404, { error: "Booking not found", code: "relay_unreachable" }))).toBe(false);
    expect(await isRelayUnreachable(new Error("anything"))).toBe(false);
  });
  it("keeps the error readable after the check", async () => {
    const err = response(502, { error: "x", code: "relay_unreachable" });
    await isRelayUnreachable(err);
    expect((await err.context.json()).error).toBe("x");
  });
  it("keeps the lights on until the booking ends", () => {
    const now = new Date("2026-12-12T10:00:00");
    expect(bluetoothLightsMs(new Date("2026-12-12T10:45:00"), now)).toBe(45 * 60_000);
    expect(bluetoothLightsMs(new Date("2026-12-12T09:00:00"), now)).toBe(60_000);
    expect(bluetoothLightsMs(null, now)).toBe(3600_000);
  });
  it("switches on by itself only in the phone apps, for a started booking that asked for lights", () => {
    const all = { nativeApp: true, lightsIntegrationEnabled: true, bleEnabled: true, lightsRequested: true, bookingHasStarted: true, hasSession: false, lightsOffline: true };
    expect(shouldAutoBluetoothLights(all)).toBe(true);
    for (const k of ["nativeApp", "lightsIntegrationEnabled", "bleEnabled", "lightsRequested", "bookingHasStarted", "lightsOffline"] as const) {
      expect(shouldAutoBluetoothLights({ ...all, [k]: false })).toBe(false);
    }
    expect(shouldAutoBluetoothLights({ ...all, hasSession: true })).toBe(false);
  });
  it("records a Bluetooth switch-on only for clubs with the backup on and a booking in progress", () => {
    expect(bluetoothSwitchOnRefusal({ fallbackEnabled: true, bookingInProgress: true })).toBeNull();
    expect(bluetoothSwitchOnRefusal({ fallbackEnabled: false, bookingInProgress: true })?.status).toBe(403);
    expect(bluetoothSwitchOnRefusal({ fallbackEnabled: true, bookingInProgress: false })?.status).toBe(409);
  });
});
