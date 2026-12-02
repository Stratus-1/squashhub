import { describe, expect, it, vi } from "vitest";
import { drawEmailAllowed } from "../../supabase/functions/_shared/draw-email-policy";

const legacy = { type: "tournament_round_draw", clubId: "uitsig", url: "/tournaments", body: "No Frills Doubles — Round 7: Your match" };

describe("draw emails respect the current tournament switch", () => {
  it("blocks a stale No Frills email when draw notifications are false", async () => {
    const lookup = vi.fn(async () => [{ beta_lifecycle: { draw_notify: false } }]);
    expect(await drawEmailAllowed(legacy, lookup)).toBe(false);
    expect(lookup).toHaveBeenCalledWith({ id: undefined, name: "No Frills Doubles", clubId: "uitsig" });
  });
  it("blocks explicit Off for identified tournament emails", async () => {
    expect(await drawEmailAllowed({ ...legacy, data: { champ_id: "tournament-id" } }, async () => [{ beta_lifecycle: { draw_notify: "off" } }])).toBe(false);
  });
  it("preserves enabled explicit draw sends", async () => {
    expect(await drawEmailAllowed(legacy, async () => [{ beta_lifecycle: { draw_notify: true } }])).toBe(true);
    expect(await drawEmailAllowed(legacy, async () => [{ beta_lifecycle: {} }])).toBe(false);
  });
  it("does not change booking, entry or authentication emails", async () => {
    const lookup = vi.fn();
    for (const type of ["booking", "tournament_paid", "auth"]) expect(await drawEmailAllowed({ ...legacy, type }, lookup)).toBe(true);
    expect(lookup).not.toHaveBeenCalled();
  });
  it("refuses ambiguous same-club tournament names", async () => {
    expect(await drawEmailAllowed(legacy, async () => [{}, {}])).toBe(false);
  });
  it("refuses an unresolved tournament rather than guessing another event", async () => {
    expect(await drawEmailAllowed({ type: "tournament_round_draw", url: "/tournaments" }, async () => [{}])).toBe(false);
    expect(await drawEmailAllowed(legacy, async () => [])).toBe(false);
  });
});