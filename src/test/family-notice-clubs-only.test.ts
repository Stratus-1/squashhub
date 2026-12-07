import { describe, expect, it } from "vitest";
import { isFamilyNoticeExcluded, shouldShowFamilyNotice } from "@/hooks/use-family-link-notice";

describe("family package notice is for clubs only", () => {
  it("shows for a club", () => {
    expect(isFamilyNoticeExcluded({ name: "Riverside", subdomain: "riverside", tenant_type: "club" })).toBe(false);
  });
  it("never shows for associations, zones or provincial bodies", () => {
    expect(isFamilyNoticeExcluded({ name: "Limpopo Junior Squash", subdomain: "ljs", tenant_type: "association" })).toBe(true);
  });
  it("shows only when the club has a family option in its fee categories", () => {
    const club = { name: "Gordons Bay", subdomain: "gb", tenant_type: "club" };
    expect(shouldShowFamilyNotice(club, true)).toBe(true);
    expect(shouldShowFamilyNotice(club, false)).toBe(false);
  });
  it("stays hidden for a body even if a family fee exists", () => {
    expect(shouldShowFamilyNotice({ name: "Limpopo Junior Squash", subdomain: "ljs", tenant_type: "association" }, true)).toBe(false);
  });
});
