import { describe, expect, it } from "vitest";
import { compareMemberNames } from "@/lib/member-name-order";

describe("Members alphabetical display", () => {
  it("places Aaron before Albert and orders by first name, not role or joining date", () => {
    const members = [{ name: "Zelda Adams" }, { name: "Albert Zulu" }, { name: "Aaron Smith" }];
    expect([...members].sort(compareMemberNames).map(m => m.name)).toEqual(["Aaron Smith", "Albert Zulu", "Zelda Adams"]);
    expect(members[0].name).toBe("Zelda Adams");
  });
  it("ignores capitalisation and surrounding spaces", () => {
    expect([{ name: "brenda" }, { name: " Albert " }, { name: "aaron" }].sort(compareMemberNames).map(m => m.name)).toEqual(["aaron", " Albert ", "brenda"]);
  });
  it("uses the club name before a login profile, with fallback for missing names", () => {
    expect([{ name: "Albert", profiles: { name: "Zelda" } }, { name: null, profiles: { name: "Aaron" } }].sort(compareMemberNames).map(m => m.name)).toEqual([null, "Albert"]);
  });
});