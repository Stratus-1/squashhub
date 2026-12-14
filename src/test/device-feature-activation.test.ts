import { describe, expect, it } from "vitest";
import { capabilitiesForDeviceSave } from "@/hooks/use-club-devices";

describe("device feature activation", () => {
  it.each(["access", "lights", "gadgets"])(
    "saving an installed %s relay does not activate its member feature",
    () => {
      expect(capabilitiesForDeviceSave({ enabled: true })).toEqual(["gadgets"]);
    },
  );

  it("does not activate anything for a disabled relay", () => {
    expect(capabilitiesForDeviceSave({ enabled: false })).toEqual([]);
  });
});
