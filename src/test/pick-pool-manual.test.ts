import { describe, expect, it } from "vitest";
import { applyManualPools, moveInPools, resolvePoolPairIds } from "@/lib/smart-builder/pick-pool-preview";

describe("manual pool board", () => {
  it("preserves the final pool and position when the same doubles pair loads partner-first", () => {
    expect(applyManualPools([["bradley+jarrod", "brett+freddy"], ["jordin+starla", "alan+yusuf"]],
      [["jarrod+bradley", "starla+jordin"], ["freddy+brett", "yusuf+alan"]]))
      .toEqual([["bradley+jarrod", "jordin+starla"], ["brett+freddy", "alan+yusuf"]]);
  });
  it("resolves only the same two players, never a different partner", () => {
    expect(resolvePoolPairIds([["karla+mulder", "wynand+marli"]], ["mulder+karla", "wynand+anton"]))
      .toEqual([["mulder+karla", "wynand+marli"]]);
  });
  it("keeps the organiser's saved pools exactly", () => {
    expect(applyManualPools([["a", "c"], ["b", "d"]], [["a", "b"], ["c", "d"]])).toEqual([["a", "b"], ["c", "d"]]);
  });
  it("drops withdrawn entries and adds new ones to the smallest pool", () => {
    expect(applyManualPools([["a", "c", "e"], ["b", "d"]], [["a", "b", "x"], ["c"]])).toEqual([["a", "b", "d"], ["c", "e"]]);
  });
  it("ignores a saved arrangement when the pool count changed", () => {
    expect(applyManualPools([["a"], ["b"], ["c"]], [["a", "b"], ["c"]])).toEqual([["a"], ["b"], ["c"]]);
  });
  it("moves a player to another pool before a chosen player", () => {
    expect(moveInPools([["a", "b"], ["c", "d"]], "a", 1, "d")).toEqual([["b"], ["c", "a", "d"]]);
  });
});
