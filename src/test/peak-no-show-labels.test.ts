import { describe, expect, it } from "vitest";
import { bookingPlayers, courtLabel } from "@/components/club-admin/PeakNoShowPanel";

describe("possible peak no-shows list", () => {
  it("shows the court's own name, never its record number", () => {
    expect(courtLabel(35, { "35": "Court 3" })).toBe("Court 3");
    expect(courtLabel(35, {})).toBe("Court");
  });

  it("names both players of the booking, or the member and his guest", () => {
    const names = { a: "Brian Paterson", b: "Garry van Staden" };
    expect(bookingPlayers({ club_member_id: "a", opponent_member_id: "b" }, names)).toBe("Brian Paterson & Garry van Staden");
    expect(bookingPlayers({ club_member_id: "a", guest_name: "John (guest)" }, names)).toBe("Brian Paterson & John (guest)");
    expect(bookingPlayers({ club_member_id: "a" }, names)).toBe("Brian Paterson");
  });
});
