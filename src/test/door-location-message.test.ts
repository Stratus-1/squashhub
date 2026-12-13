import { describe, expect, it } from "vitest";
import { doorLocationMessage } from "@/lib/door-location-message";

describe("door activation location check", () => {
  const input = { enabled: true, admin: false, state: "outside", allowed: false };
  it("opens normally without geofencing, even without GPS", () => {
    expect(doorLocationMessage({ ...input, enabled: false, state: "unavailable" })).toBeNull();
  });
  it("opens for a member inside the range", () => {
    expect(doorLocationMessage({ ...input, state: "inside", allowed: true })).toBeNull();
  });
  it("asks an out-of-range member to move closer", () => {
    expect(doorLocationMessage(input)).toBe("Please move closer to the club to open the door.");
  });
  it.each(["locating", "denied", "unavailable", "disabled"])("requires a location fix when %s", (state) => {
    expect(doorLocationMessage({ ...input, state, allowed: state === "disabled" })).toBe(
      "Please switch on your phone’s Location/GPS and allow SquashHub to use your location.",
    );
  });
  it("preserves administrator remote opening", () => {
    expect(doorLocationMessage({ ...input, admin: true })).toBeNull();
  });
});