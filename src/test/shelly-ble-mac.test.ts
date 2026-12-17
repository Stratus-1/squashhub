import { describe, expect, it } from "vitest";
import { bleMacForDeviceIdChange, resolveBleMac } from "@/lib/shelly-ble-mac";

describe("Shelly Bluetooth address autofill", () => {
  it.each(["court light", "main door", "access door", "geyser", "gadget"])(
    "fills and saves the full device ID as the address for a %s", () => {
      const filled = bleMacForDeviceIdChange("", "", "48f6ee90cd70");
      expect(filled).toBe("48:F6:EE:90:CD:70");
      expect(resolveBleMac(filled, "48f6ee90cd70")).toBe("48:F6:EE:90:CD:70");
    },
  );
  it("updates a derived address when the relay is replaced", () => {
    expect(bleMacForDeviceIdChange("48:F6:EE:90:CD:70", "48f6ee90cd70", "84fce612abcd"))
      .toBe("84:FC:E6:12:AB:CD");
  });
  it("preserves an explicitly different address on edit and save", () => {
    const manual = "AA:BB:CC:DD:EE:FF";
    expect(bleMacForDeviceIdChange(manual, "48f6ee90cd70", "84fce612abcd")).toBe(manual);
    expect(resolveBleMac(manual, "84fce612abcd")).toBe(manual);
  });
  it("does not invent an address for an incomplete ID and clears stale derived values", () => {
    expect(bleMacForDeviceIdChange("", "", "48f6")).toBe("");
    expect(bleMacForDeviceIdChange("48:F6:EE:90:CD:70", "48f6ee90cd70", "")).toBe("");
    expect(resolveBleMac(null, "48f6")).toBeNull();
  });
  it("fills old blank configurations on reopen/save and repairs short octets", () => {
    expect(resolveBleMac(null, "48f6ee90cd70")).toBe("48:F6:EE:90:CD:70");
    expect(resolveBleMac("DC:B4:D9:CE:AA:6", "dcb4d9ceaa06")).toBe("DC:B4:D9:CE:AA:06");
  });
});