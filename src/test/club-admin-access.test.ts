import { describe, expect, it } from "vitest";
import { hasClubAdminPermission } from "@/lib/permissions/club-admin-access";

describe("Club Admin visibility permissions", () => {
  it("does not treat member, booking or association-only privileges as Club Admin access", () => {
    expect(hasClubAdminPermission([])).toBe(false);
    expect(hasClubAdminPermission(["affiliation"])).toBe(false);
    expect(hasClubAdminPermission(["bookings_for_members"])).toBe(false);
    expect(hasClubAdminPermission(["free_lights"])).toBe(false);
  });

  it("keeps Club Admin available for whole-area and finer administration permissions", () => {
    expect(hasClubAdminPermission(["members"])).toBe(true);
    expect(hasClubAdminPermission(["finance.view"])).toBe(true);
    expect(hasClubAdminPermission(["champs.setup"])).toBe(true);
    expect(hasClubAdminPermission(["affiliation", "bar.cashup"])).toBe(true);
  });
});
