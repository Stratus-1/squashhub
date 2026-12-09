import { describe, expect, it } from "vitest";
import { committeeTypeOutsiders } from "@/components/club-admin/committee-type-check";

// Owner rule (Willem, 9 Dec 2026): flag members on Club Committee who are not committee members.
describe("Club Committee membership type check", () => {
  const cat = { name: "Club Committee" };
  const members = [
    { id: "chair", name: "Reinhardt", status: "active", fee_category: cat },
    { id: "extra", name: "Duane", status: "active", fee_category: cat },
    { id: "gone", name: "Left", status: "resigned", fee_category: cat },
    { id: "payer", name: "Payer", status: "active", fee_category: { name: "Premium" } },
  ];

  it("lists only current members on Club Committee who hold no office", () => {
    expect(committeeTypeOutsiders(members, ["chair", null]).map((m) => m.id)).toEqual(["extra"]);
  });

  it("is empty when everyone on Club Committee is an office bearer", () => {
    expect(committeeTypeOutsiders(members, ["chair", "extra"])).toEqual([]);
  });
});
