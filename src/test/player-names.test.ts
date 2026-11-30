import { describe, expect, it, vi } from "vitest";
import { loadPlayerNames } from "@/lib/smart-builder/player-names";

describe("player name lookup recovery", () => {
  it("propagates a temporary failure so the query can retry instead of caching placeholders", async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ data: null, error: { message: "Temporary failure" } })
      .mockResolvedValueOnce({ data: [{ id: "jarrod", name: "Jarrod Cousins" }], error: null });
    const members = vi.fn().mockResolvedValue({ data: [], error: null });
    await expect(loadPlayerNames(["jarrod"], "no-frills", rpc, members)).rejects.toEqual({ message: "Temporary failure" });
    expect((await loadPlayerNames(["jarrod"], "no-frills", rpc, members)).get("jarrod")).toBe("Jarrod Cousins");
  });
  it("looks up only missing member IDs and keeps distinct family member names", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [{ id: "jordin", name: "Jordin Phillips" }], error: null });
    const members = vi.fn().mockResolvedValue({ data: [{ id: "starla", name: "Starla Phillips" }], error: null });
    const names = await loadPlayerNames(["jordin", "starla"], "no-frills", rpc, members);
    expect(members).toHaveBeenCalledWith(["starla"]);
    expect([...names.values()]).toEqual(["Jordin Phillips", "Starla Phillips"]);
  });
});