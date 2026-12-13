import { describe, expect, it, vi } from "vitest";
import { checkDoorLocation, doorLocationMessage } from "@/lib/door-location-message";

describe("door activation location check", () => {
  const input = { enabled: true, admin: false, state: "outside" };
  it("opens normally without geofencing, even without GPS", () => {
    expect(doorLocationMessage({ ...input, enabled: false, state: "unavailable" })).toBeNull();
  });
  it("opens for a member inside the range", () => {
    expect(doorLocationMessage({ ...input, state: "inside" })).toBeNull();
  });
  it("asks an out-of-range member to move closer", () => {
    expect(doorLocationMessage(input)).toBe("Please move closer to the club to open the door.");
  });
  it("opens when geofencing is on but no door position is saved", () => {
    expect(doorLocationMessage({ ...input, state: "disabled" })).toBeNull();
  });
  it("tells a member whose permission is refused to allow location", () => {
    expect(doorLocationMessage({ ...input, state: "denied" })).toMatch(/not allowed to use your location/);
  });
  it.each(["locating", "unavailable"])("asks for GPS when no fix is found (%s)", (state) => {
    expect(doorLocationMessage({ ...input, state })).toMatch(/Location\/GPS is on/);
  });
  it.each(["locating", "unavailable", "denied", "outside"])(
    "takes a fresh fix on tap and opens when the member is now inside (stale %s)",
    async (state) => {
      const refresh = vi.fn().mockResolvedValue("inside");
      expect(await checkDoorLocation({ ...input, state }, refresh)).toBeNull();
      expect(refresh).toHaveBeenCalledOnce();
    },
  );
  it("still refuses when the fresh fix is outside the range", async () => {
    expect(await checkDoorLocation({ ...input, state: "locating" }, async () => "outside"))
      .toBe("Please move closer to the club to open the door.");
  });
  it("does not ask for a new fix when already inside", async () => {
    const refresh = vi.fn();
    expect(await checkDoorLocation({ ...input, state: "inside" }, refresh)).toBeNull();
    expect(refresh).not.toHaveBeenCalled();
  });
  it("preserves administrator remote opening", () => {
    expect(doorLocationMessage({ ...input, admin: true })).toBeNull();
  });
});