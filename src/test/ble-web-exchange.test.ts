import { afterEach, describe, expect, it, vi } from "vitest";
import { pulseShellyBle } from "@/lib/shelly-ble";
import { SHELLY_RPC_DATA, SHELLY_RPC_RXCTL } from "@/lib/shelly-ble-rpc";

afterEach(() => vi.unstubAllGlobals());

function relay(failAt?: "services" | "command") {
  const reply = new TextEncoder().encode(JSON.stringify({ id: 1, result: {} }));
  const length = new ArrayBuffer(4);
  new DataView(length).setUint32(0, reply.length);
  const data = {
    properties: { write: true, writeWithoutResponse: false },
    writeValueWithResponse: vi.fn(async () => {
      if (failAt === "command") throw new Error("GATT Error Unknown.");
    }),
    writeValueWithoutResponse: vi.fn(async (): Promise<void> => { throw new Error("GATT Error Unknown."); }),
    readValue: vi.fn(async () => new DataView(reply.buffer)),
  };
  const control = { writeValue: vi.fn(async () => {}) };
  const server = {
    disconnect: vi.fn(),
    getPrimaryService: vi.fn(async () => {
      if (failAt === "services") throw new Error("GATT Error Unknown.");
      return { getCharacteristic: async (id: string) => id === SHELLY_RPC_DATA ? data
        : id === SHELLY_RPC_RXCTL ? { readValue: async () => new DataView(length) } : control };
    }),
  };
  vi.stubGlobal("navigator", { bluetooth: { requestDevice: vi.fn(async () => ({
    name: "Shelly-AABBCC", gatt: { connect: async () => server, disconnect: server.disconnect },
  })) } });
  return { data, server, control };
}

describe("Web Bluetooth Shelly exchange", () => {
  it("uses the advertised write mode even when the browser exposes both methods", async () => {
    const r = relay();
    await expect(pulseShellyBle({ mac: "AABBCC" })).resolves.toBeUndefined();
    expect(r.data.writeValueWithResponse).toHaveBeenCalled();
    expect(r.data.writeValueWithoutResponse).not.toHaveBeenCalled();
    expect(r.data.readValue).toHaveBeenCalledOnce();
    expect(r.server.disconnect).toHaveBeenCalledOnce();
  });
  it.each(["services", "command"] as const)("identifies a failed %s step and disconnects without replaying the command", async (step) => {
    const r = relay(step);
    await expect(pulseShellyBle({ mac: "AABBCC" })).rejects.toThrow(
      step === "services" ? /reading the Shelly's Bluetooth services/ : /sending command/,
    );
    expect(r.server.disconnect).toHaveBeenCalledOnce();
    expect(r.data.writeValueWithResponse).toHaveBeenCalledTimes(step === "command" ? 1 : 0);
  });
  it("keeps unacknowledged writes for a relay that advertises them and still requires a reply", async () => {
    const r = relay();
    r.data.properties.writeWithoutResponse = true;
    r.data.writeValueWithoutResponse.mockImplementation(async () => {});
    await expect(pulseShellyBle({ mac: "AABBCC" })).resolves.toBeUndefined();
    expect(r.data.writeValueWithoutResponse).toHaveBeenCalled();
    expect(r.data.writeValueWithResponse).not.toHaveBeenCalled();
    expect(r.data.readValue).toHaveBeenCalledOnce();
  });
});