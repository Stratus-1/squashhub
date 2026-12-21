import { describe, it, expect } from "vitest";
import { offlineDeviceWarnings, mainDoorOffline, androidBluetoothPrompt } from "@/lib/offline-devices";

const since = "2026-12-11T09:20:09Z"; // 11:20 in Johannesburg

describe("offline device warnings", () => {
  it("says nothing when every device is connected", () => {
    expect(offlineDeviceWarnings([])).toEqual([]);
    expect(mainDoorOffline([])).toBe(false);
  });
  it("warns that the main door is not connected, with the local time", () => {
    const list = [{ label: "Door controller", is_main_door: true, offline_since: since }];
    expect(offlineDeviceWarnings(list)[0]).toContain("Main door is not connected (offline since 11:20)");
    expect(mainDoorOffline(list)).toBe(true);
  });
  it("points to Bluetooth only when the club has it switched on", () => {
    const list = [{ label: "Door controller", is_main_door: true, offline_since: since }];
    expect(offlineDeviceWarnings(list, true)[0]).toContain("Bluetooth");
    expect(offlineDeviceWarnings(list, false)[0]).not.toContain("Bluetooth");
  });
  it("warns that offline court lights will not switch on from bookings", () => {
    const w = offlineDeviceWarnings([{ label: "Court 1 lights, Court 2 lights", is_main_door: false, offline_since: since }]);
    expect(w[0]).toContain("Court 1 lights, Court 2 lights not connected");
    expect(w[0]).toContain("will not switch on from bookings");
  });
});

describe("Android Bluetooth prompt", () => {
  it("is absent while every device is connected", () => {
    expect(androidBluetoothPrompt([])).toBeNull();
    expect(androidBluetoothPrompt(null)).toBeNull();
  });

  it("asks members to open the Android app and enable Bluetooth when a light or door is not connected", () => {
    const since = "2026-12-21T09:20:00Z";
    const expected = "Please open your SquashHub Android app and enable Bluetooth to continue with normal light and door controls.";
    expect(androidBluetoothPrompt([{ label: "Court 1 lights", is_main_door: false, offline_since: since }])).toBe(expected);
    expect(androidBluetoothPrompt([{ label: "Main door", is_main_door: true, offline_since: since }])).toBe(expected);
  });
});
