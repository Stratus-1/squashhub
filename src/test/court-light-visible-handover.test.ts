import { describe, expect, it, vi } from "vitest";
import { confirmLightHandoverOff } from "../../supabase/functions/court-lights/session-handover";

describe("visible light handover", () => {
  it("does not complete the gap until two seconds after confirmed OFF", async () => {
    vi.useFakeTimers();
    try {
      let finished = false;
      const gap = confirmLightHandoverOff({ readState: async () => ({ online: true, output: false }) }).then(() => { finished = true; });
      await vi.advanceTimersByTimeAsync(1999);
      expect(finished).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await gap;
      expect(finished).toBe(true);
    } finally { vi.useRealTimers(); }
  });

  it.each([
    { online: true, output: true },
    { online: false, output: false },
    { online: null, output: false },
    { online: true, output: null },
  ])("never treats an on, offline or unknown relay as confirmed OFF: %j", async (state) => {
    const sleep = vi.fn();
    await expect(confirmLightHandoverOff({ readState: async () => state, sleep })).rejects.toThrow("confirm off");
    expect(sleep).not.toHaveBeenCalled();
  });
});