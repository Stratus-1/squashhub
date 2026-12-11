import { describe, expect, it } from "vitest";
import { eventLightPayers, eventLightTotalCents, splitEventLightFees, splitLightFeeCents } from "@/lib/events/light-fee-split";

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

  it("shares among members and visiting players alike, and the organiser carries the visiting shares", () => {
    // 3 courts, R189, 6 played: 4 members and 2 visiting players.
    const split = splitEventLightFees(18900, 4, 2);
    expect(split.memberCents).toEqual([3150, 3150, 3150, 3150]);
    expect(split.guestCents).toEqual([3150, 3150]);
    expect(split.organiserGuestCents).toBe(6300);
  });

  it("keeps the total exact when only visiting players are ticked", () => {
    const split = splitEventLightFees(10000, 0, 3);
    expect(split.memberCents).toEqual([]);
    expect(split.organiserGuestCents).toBe(10000);
  });

  it("never charges a creator who does not share: the ticked members carry everything, visiting players nothing", () => {
    // Misfits (an account, not a player) created the event: R189, 4 members and 2 visiting players played.
    const split = splitEventLightFees(18900, 4, 2, false);
    expect(split.memberCents).toEqual([4725, 4725, 4725, 4725]);
    expect(split.guestCents).toEqual([0, 0]);
    expect(split.organiserGuestCents).toBe(0);
  });
});
