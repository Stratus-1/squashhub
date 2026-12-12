import { describe, expect, it } from "vitest";
import { isRequestedShelly } from "@/lib/shelly-ble-match";

describe("Silent Bluetooth connection picks only the requested relay", () => {
  const mac = "DC:B4:D9:CE:AA:04";
  it("matches the Android device address", () => {
    expect(isRequestedShelly({ deviceId: "dc:b4:d9:ce:aa:04" }, mac)).toBe(true);
  });
  it("matches the address at the end of the Shelly name on iPhone", () => {
    expect(isRequestedShelly({ deviceId: "5F1A-UUID", name: "ShellyPlus2PM-DCB4D9CEAA04" }, mac)).toBe(true);
    expect(isRequestedShelly({ deviceId: "5F1A-UUID", localName: "Shelly1MiniG3-CEAA04" }, mac)).toBe(true);
  });
  it("never accepts another court's relay, the door or a non-Shelly device", () => {
    expect(isRequestedShelly({ deviceId: "DC:B4:D9:CE:AA:05", name: "ShellyPlus2PM-DCB4D9CEAA05" }, mac)).toBe(false);
    expect(isRequestedShelly({ deviceId: "x", name: "Headphones-CEAA04" }, mac)).toBe(false);
    expect(isRequestedShelly({ deviceId: "x", name: "Shelly" }, mac)).toBe(false);
    expect(isRequestedShelly({ deviceId: "x", name: "ShellyPlus2PM-DCB4D9CEAA04" }, "")).toBe(false);
  });
});
