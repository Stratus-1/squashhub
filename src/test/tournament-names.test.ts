import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase-ext", () => ({ rpcExt: rpc }));
import { hydrateTournamentNames } from "@/lib/tournament-names";

describe("tournament-scoped display names without profile joins", () => {
  beforeEach(() => {
    rpc.mockReset();
    rpc.mockResolvedValue({ data: [
      { id: "a", name: "Alex", club_member_number: "private-number" },
      { id: "b", name: "Blair" },
    ] });
  });

  it("preserves every visible fixture and both partners using its tournament lookup", async () => {
    const rows = [{ id: "game", champ_id: "event", scheduled_date: "2026-12-01", player_a_member_id: "a", partner_a_member_id: "b" }];
    const named = await hydrateTournamentNames(rows);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("tournament_member_names", { p_champ_id: "event" });
    expect(named).toEqual([{ ...rows[0], player_a: { id: "a", name: "Alex" }, partner_a: { id: "b", name: "Blair" } }]);
    expect(rows[0]).not.toHaveProperty("player_a");
  });

  it("hydrates entry and registration member relations without importing member numbers", async () => {
    const named = await hydrateTournamentNames<Record<string, any>>([{ champ_id: "event", club_member_id: "a", partner_member_id: "b" }]);
    expect(named[0]).toMatchObject({ club_members: { id: "a", name: "Alex" }, member: { id: "a", name: "Alex" }, partner: { id: "b", name: "Blair" } });
    expect(named[0].member).not.toHaveProperty("club_member_number");
  });

  it("keeps existing named signed-in relations unchanged", async () => {
    const rows = [{ champ_id: "event", player_a_member_id: "a", player_a: { id: "a", name: "Saved name", profiles: { avatar_url: "avatar" } } }];
    expect(await hydrateTournamentNames(rows)).toBe(rows);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("fills a visiting partner hidden by club privacy without losing the local member's details", async () => {
    const member = { id: "a", name: "Local player", ladder_position: 5 };
    const [row] = await hydrateTournamentNames<Record<string, any>>([{ champ_id: "event", club_member_id: "a", club_members: member, partner_member_id: "b", partner: null }]);
    expect(row.club_members).toEqual(member);
    expect(row.partner).toEqual({ id: "b", name: "Blair" });
    expect(rpc).toHaveBeenCalledWith("tournament_member_names", { p_champ_id: "event" });
  });
});