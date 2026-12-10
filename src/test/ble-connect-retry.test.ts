import { describe, expect, it, vi } from "vitest";
import { connectWithRetry } from "@/lib/shelly-ble-transport";

const noSleep = async () => {};

describe("Bluetooth connection to a Shelly", () => {
  it("retries once after a dropped first attempt", async () => {
    const connect = vi.fn().mockRejectedValueOnce(new Error("GATT error")).mockResolvedValueOnce("server");
    const cleanup = vi.fn();
    await expect(connectWithRetry(connect, cleanup, { sleep: noSleep })).resolves.toBe("server");
    expect(connect).toHaveBeenCalledTimes(2);
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it("gives up with a clear message instead of hanging", async () => {
    const connect = vi.fn(() => new Promise<never>(() => {}));
    const cleanup = vi.fn();
    await expect(connectWithRetry(connect, cleanup, { timeoutMs: 10, sleep: noSleep }))
      .rejects.toThrow(/could not connect to the Shelly/);
    expect(connect).toHaveBeenCalledTimes(2);
    expect(cleanup).toHaveBeenCalledTimes(2);
  });
});
