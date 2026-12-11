import { afterEach, describe, expect, it, vi } from "vitest";
import { pulseShellyBle } from "@/lib/shelly-ble";
import { SHELLY_RPC_DATA, SHELLY_RPC_RXCTL } from "@/lib/shelly-ble-rpc";

afterEach(() => vi.unstubAllGlobals());

function relay(failAt?: "services" | "command", lengthFailures = 0) {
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
  const control = { writeValue: vi.fn(async () => {
    if (lengthFailures > 0) { lengthFailures -= 1; throw new Error("GATT Error Unknown."); }
  }) };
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
    // Nothing was sent when the services step fails, so the session is reopened; a failed command is final.
    expect(r.server.disconnect).toHaveBeenCalledTimes(step === "command" ? 1 : 3);
    expect(r.data.writeValueWithResponse).toHaveBeenCalledTimes(step === "command" ? 1 : 0);
  });
  it("reconnects when the first write is refused before any command byte, then sends the command once", async () => {
    const r = relay(undefined, 2);
    await expect(pulseShellyBle({ mac: "AABBCC" })).resolves.toBeUndefined();
    expect(r.control.writeValue).toHaveBeenCalledTimes(3);
    expect(r.server.disconnect).toHaveBeenCalledTimes(3);
    const sent = r.data.writeValueWithResponse.mock.calls.map((c: any[]) => new TextDecoder().decode(c[0])).join("");
    expect(sent.match(/Switch\.Set/g)).toHaveLength(1);
  });
  it("names the refused step once after the last try, without sending the command", async () => {
    const r = relay(undefined, 9);
    const err: Error = await pulseShellyBle({ mac: "AABBCC" }).catch((e) => e);
    expect(err.message).toMatch(/sending frame length/);
    expect(err.message.match(/Bluetooth failed/g)).toHaveLength(1);
    expect(r.data.writeValueWithResponse).not.toHaveBeenCalled();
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