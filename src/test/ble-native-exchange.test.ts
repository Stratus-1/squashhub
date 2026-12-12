import { beforeEach, describe, expect, it, vi } from "vitest";

const ble = vi.hoisted(() => ({
  connected: [] as string[],
  lengthFailures: 0,
  commandFails: false,
  write: vi.fn(),
  writeWithoutResponse: vi.fn(),
  disconnect: vi.fn(async () => {}),
}));

vi.mock("@capacitor-community/bluetooth-le", () => {
  const reply = new TextEncoder().encode(JSON.stringify({ id: 1, result: {} }));
  const length = new DataView(new ArrayBuffer(4));
  length.setUint32(0, reply.length);
  return {
    numbersToDataView: (n: number[]) => new DataView(new Uint8Array(n).buffer),
    BleClient: {
      initialize: async () => {},
      requestLEScan: async (_o: unknown, cb: (r: any) => void) => {
        cb({ device: { deviceId: "other", name: "ShellyPlus1-112233445566" } });
        cb({ device: { deviceId: "d1", name: "ShellyPlus2PM-DCB4D9AABBCC" } });
      },
      stopLEScan: async () => {},
      connect: async (id: string) => { ble.connected.push(id); },
      disconnect: ble.disconnect,
      write: ble.write,
      writeWithoutResponse: ble.writeWithoutResponse,
      read: async (_d: string, _s: string, c: string) =>
        c.includes("785f63746c") ? length : new DataView(reply.buffer),
    },
  };
});

import { pulseShellyBleNative } from "@/lib/shelly-ble-native";

beforeEach(() => {
  ble.lengthFailures = 0;
  ble.commandFails = false;
  ble.connected.length = 0;
  ble.disconnect.mockClear();
  ble.write.mockReset().mockImplementation(async () => {
    if (ble.lengthFailures > 0) { ble.lengthFailures -= 1; throw new Error("GATT Error Unknown."); }
  });
  ble.writeWithoutResponse.mockReset().mockImplementation(async () => {
    if (ble.commandFails) throw new Error("GATT Error Unknown.");
  });
});

describe("Phone-app Bluetooth Shelly exchange", () => {
  it("reconnects when the first write is refused, then sends the command once", async () => {
    ble.lengthFailures = 2;
    await expect(pulseShellyBleNative({ mac: "AABBCC" })).resolves.toBeUndefined();
    expect(ble.write).toHaveBeenCalledTimes(3);
    const sent = ble.writeWithoutResponse.mock.calls
      .map((c: any[]) => new TextDecoder().decode(new Uint8Array(c[3].buffer))).join("");
    expect(sent.match(/Switch\.Set/g)).toHaveLength(1);
  });
  it("never replays a command whose sending failed", async () => {
    ble.commandFails = true;
    await expect(pulseShellyBleNative({ mac: "AABBCC" })).rejects.toThrow(/sending command/);
    expect(ble.writeWithoutResponse).toHaveBeenCalledTimes(1);
    expect(ble.write).toHaveBeenCalledTimes(1);
  });
  it("connects without a device list, only to the relay it was asked for", async () => {
    await pulseShellyBleNative({ mac: "DC:B4:D9:AA:BB:CC" });
    expect(new Set(ble.connected)).toEqual(new Set(["d1"]));
  });
});
