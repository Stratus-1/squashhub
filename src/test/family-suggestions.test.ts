import { describe, expect, it } from "vitest";
import { relationshipForCategory, suggestFamilies, unlinkedPackageMembers } from "@/lib/family/family-suggestions";

const cats = [
  { id: "fam", family_role: "primary", family_additional_category_id: "second", family_spouse_category_id: "second", family_child_category_id: "jnr1", family_next_child_category_id: "jnr2" },
  { id: "dual", family_role: "primary", family_additional_category_id: "dual2", family_spouse_category_id: "dual2" },
  { id: "second" }, { id: "jnr1" }, { id: "jnr2" }, { id: "dual2" }, { id: "adult" },
];

describe("suggested families (admin confirms each one)", () => {
  it("shows Dual members needing links even with different surnames", () => {
    const members = [{ id: "p", name: "Jan Botha", fee_category_id: "dual" }, { id: "s", name: "Anna Nel", fee_category_id: "dual2" }, { id: "x", name: "Piet Nel", fee_category_id: "adult" }];
    expect(suggestFamilies(members, cats, new Set())).toEqual([]);
    expect(unlinkedPackageMembers(members, cats, new Set()).map((m) => m.id)).toEqual(["p", "s"]);
  });

  it("keeps ambiguous Dual partners in the review without guessing their main member", () => {
    const members = [{ id: "p1", name: "Jan Botha", fee_category_id: "dual" }, { id: "p2", name: "Piet Botha", fee_category_id: "dual" }, { id: "s", name: "Anna Botha", fee_category_id: "dual2" }];
    expect(suggestFamilies(members, cats, new Set())).toEqual([]);
    expect(unlinkedPackageMembers(members, cats, new Set()).map((m) => m.id)).toEqual(["p1", "p2", "s"]);
  });

  it("excludes linked members and includes every configured family child type", () => {
    const members = [{ id: "p", name: "Jan Botha", fee_category_id: "fam" }, { id: "s", name: "Sara Botha", fee_category_id: "second" }, { id: "c1", name: "One Botha", fee_category_id: "jnr1" }, { id: "c2", name: "Two Botha", fee_category_id: "jnr2" }];
    expect(unlinkedPackageMembers(members, cats, new Set(["p", "s"])).map((m) => m.id)).toEqual(["c1", "c2"]);
  });
  it("reads the relationship from the membership type of the package", () => {
    expect(relationshipForCategory(cats[0], "second")).toBe("spouse");
    expect(relationshipForCategory(cats[0], "jnr2")).toBe("child");
    expect(relationshipForCategory(cats[0], "adult")).toBeNull();
  });

  it("pairs a Dual Second with the Dual Principle of the same surname", () => {
    const s = suggestFamilies(
      [{ id: "p", name: "Jan Botha", fee_category_id: "dual" }, { id: "s", name: "Anna Botha", fee_category_id: "dual2" }, { id: "x", name: "Piet Nel", fee_category_id: "dual2" }],
      cats, new Set());
    expect(s).toEqual([{ primaryId: "p", members: [{ id: "s", relationship: "spouse", reason: "Same surname and matching membership type" }] }]);
  });

  it("suggests same-surname members sharing a phone, and never someone already linked", () => {
    const members = [
      { id: "p", name: "Jan Botha", phone: "082 123 4567", fee_category_id: "fam" },
      { id: "c", name: "Kobus Botha", phone: "+27821234567", fee_category_id: "adult" },
      { id: "l", name: "Sara Botha", phone: "0821234567", fee_category_id: "second" },
    ];
    const s = suggestFamilies(members, cats, new Set(["l"]));
    expect(s[0].members.map((m) => m.id)).toEqual(["c"]);
    expect(s[0].members[0].relationship).toBe("other");
  });

  it("a shared surname alone is not enough", () => {
    expect(suggestFamilies([{ id: "p", name: "Jan Botha", fee_category_id: "fam" }, { id: "c", name: "Kobus Botha", fee_category_id: "adult" }], cats, new Set())).toEqual([]);
  });

  it("leaves out someone who fits two families equally", () => {
    const s = suggestFamilies(
      [{ id: "p1", name: "Jan Botha", fee_category_id: "dual" }, { id: "p2", name: "Piet Botha", fee_category_id: "dual" }, { id: "s", name: "Anna Botha", fee_category_id: "dual2" }],
      cats, new Set());
    expect(s).toEqual([]);
  });
});
