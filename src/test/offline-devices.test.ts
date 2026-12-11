import { describe, it, expect } from "vitest";
import { offlineDeviceWarnings, mainDoorOffline } from "@/lib/offline-devices";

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
