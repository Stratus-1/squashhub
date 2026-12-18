import { describe, expect, it } from "vitest";
import { staleDeviceIds } from "../../supabase/functions/iot-connectivity-monitor/stale";

describe("connection watcher forgets replaced devices", () => {
  it("drops the saved state of a relay that was replaced", () => {
    expect(staleDeviceIds(["48f6ee90cd70", "e4b063eced1c", "e4b063f42b4c"], ["e4b063eced1c", "e4b063f42b4c"])).toEqual(["48f6ee90cd70"]);
  });
  it("keeps every device that is still installed", () => {
    expect(staleDeviceIds(["a", "b"], ["a", "b", "c"])).toEqual([]);
  });
  it("clears everything when no device is installed any more", () => {
    expect(staleDeviceIds(["a", "a"], [])).toEqual(["a"]);
  });
});
