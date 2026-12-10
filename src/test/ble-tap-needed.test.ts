import { describe, expect, it } from "vitest";
import { BleTapNeededError, toBleError } from "@/lib/shelly-ble";

describe("Bluetooth list refused because the tap is too old", () => {
  it("asks for a fresh tap outside the preview frame", () => {
    const e = toBleError({ name: "SecurityError", message: "Must be handling a user gesture" }, false, false);
    expect(e).toBeInstanceOf(BleTapNeededError);
    expect((e as BleTapNeededError).showAll).toBe(false);
  });
  it("keeps the every-device list for the retry after an empty Shelly list", () => {
    expect((toBleError({ name: "SecurityError" }, true, false) as BleTapNeededError).showAll).toBe(true);
  });
  it("still reports a blocked frame and other errors as plain messages", () => {
    expect(toBleError({ name: "SecurityError" }, false, true)).not.toBeInstanceOf(BleTapNeededError);
    expect(toBleError({ name: "NotAllowedError" }, false, false)).not.toBeInstanceOf(BleTapNeededError);
  });
});
