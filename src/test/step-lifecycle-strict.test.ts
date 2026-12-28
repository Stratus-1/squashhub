import { describe, it, expect, vi } from "vitest";

const result = { value: { data: null as any, error: null as any } };
vi.mock("@/lib/supabase-ext", () => ({
  fromExt: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => result.value }) }) }),
}));

import { loadLifecycleStrict } from "@/lib/smart-builder/step-handover";

describe("deciding whether a tournament has a Step-by-Step setup", () => {
  it("a failed read is an error, never 'no Step-by-Step setup' (which would open the older setup screen)", async () => {
    result.value = { data: null, error: { message: "timeout" } };
    await expect(loadLifecycleStrict("t1")).rejects.toBeTruthy();
  });
  it("returns the saved setup when it exists and null only when the row really has none", async () => {
    result.value = { data: { beta_lifecycle: { stage: "invite" } }, error: null };
    expect(await loadLifecycleStrict("t1")).toEqual({ stage: "invite" });
    result.value = { data: { beta_lifecycle: null }, error: null };
    expect(await loadLifecycleStrict("t1")).toBeNull();
  });
});
