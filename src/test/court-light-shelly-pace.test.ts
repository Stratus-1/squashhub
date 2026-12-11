import { describe, it, expect } from "vitest";
import { createCommandPacer, sendWhileBusy } from "../../supabase/functions/court-lights/shelly-pace";

describe("Shelly command pacing", () => {
  it("spaces commands to the same account at least a second apart", async () => {
    let clock = 0;
    const waits: number[] = [];
    const pace = createCommandPacer({ gapMs: 1100, now: () => clock, sleep: async (ms) => { waits.push(ms); clock += ms; } });
    await pace("uitsig");
    await pace("uitsig");
    await pace("uitsig");
    expect(waits).toEqual([1100, 1100]);
  });

  it("does not delay a different club's account", async () => {
    const waits: number[] = [];
    const pace = createCommandPacer({ gapMs: 1100, now: () => 0, sleep: async (ms) => { waits.push(ms); } });
    await pace("uitsig");
    await pace("nelspruit");
    expect(waits).toEqual([]);
  });

  it("tries a refused command again instead of giving up", async () => {
    const answers = [429, 429, 200];
    let sent = 0;
    const res = await sendWhileBusy(async () => ({ status: answers[sent++] }), { retries: 2, sleep: async () => {} });
    expect(res.status).toBe(200);
    expect(sent).toBe(3);
  });

  it("stops after the allowed number of tries", async () => {
    let sent = 0;
    const res = await sendWhileBusy(async () => { sent++; return { status: 429 }; }, { retries: 2, sleep: async () => {} });
    expect(res.status).toBe(429);
    expect(sent).toBe(3);
  });
});
