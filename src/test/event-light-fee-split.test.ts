import { describe, expect, it } from "vitest";
import { eventLightPayers, eventLightTotalCents, splitLightFeeCents } from "@/lib/events/light-fee-split";

describe("sharing an event day's light fee after attendance is confirmed", () => {
  it("adds up every court before sharing (3 courts for 90 minutes at R42 an hour)", () => {
    const total = eventLightTotalCents([63, 63, 63]);
    expect(total).toBe(18900);
    expect(splitLightFeeCents(total, 6)).toEqual([3150, 3150, 3150, 3150, 3150, 3150]);
  });

  it("shares only among the ticked players", () => {
    expect(eventLightPayers(["a", "b", "b"], "organiser")).toEqual(["a", "b"]);
  });

  it("charges the organiser when nobody is ticked", () => {
    expect(eventLightPayers([], "organiser")).toEqual(["organiser"]);
    expect(splitLightFeeCents(18900, 1)).toEqual([18900]);
  });

  it("never loses or adds a cent when the total does not divide evenly", () => {
    const shares = splitLightFeeCents(10000, 3);
    expect(shares).toEqual([3334, 3333, 3333]);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(10000);
  });
});
