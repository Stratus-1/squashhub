import { describe, expect, it } from "vitest";
import { parseRelayState, readRelayState, relayConfirmAction } from "../../supabase/functions/court-lights/relay-confirm";

describe("court light switch-on confirmation", () => {
  it("stops checking once the relay itself reports the light on", () => {
    expect(relayConfirmAction({ online: true, output: true })).toBe("confirm");
  });

  it("keeps re-sending while the relay reports the light off", () => {
    expect(relayConfirmAction({ online: true, output: false })).toBe("resend");
  });

  it("does not trust a remembered 'on' while the relay is offline (Wi-Fi down)", () => {
    expect(relayConfirmAction({ online: false, output: true })).toBe("resend");
    expect(relayConfirmAction({ online: false, output: null })).toBe("resend");
  });

  it("checks again next minute without switching when the state is unreadable", () => {
    expect(relayConfirmAction({ online: null, output: null })).toBe("wait");
    expect(relayConfirmAction({ online: true, output: null })).toBe("wait");
  });

  it("reads the output of the court's own channel", () => {
    const raw = JSON.stringify([{ id: "abc", online: 1, status: { "switch:0": { output: false }, "switch:1": { output: true } } }]);
    expect(parseRelayState(raw, 1)).toEqual({ online: true, output: true });
    expect(parseRelayState(raw, 0)).toEqual({ online: true, output: false });
    expect(parseRelayState(JSON.stringify([{ online: 0, status: { relays: [{ ison: true }] } }]), 0)).toEqual({ online: false, output: true });
    expect(parseRelayState("not json", 0)).toEqual({ online: null, output: null });
  });

  it("treats an unreachable Shelly Cloud as unreadable, never as on", async () => {
    const state = await readRelayState({
      server: "https://example.invalid", authKey: "k", deviceId: "d", channel: 0,
      fetchImpl: (async () => { throw new Error("network down"); }) as unknown as typeof fetch,
    });
    expect(state).toEqual({ online: null, output: null });
  });
});
