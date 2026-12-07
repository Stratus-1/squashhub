import { describe, expect, it } from "vitest";
import { isFamilyNoticeExcluded } from "@/hooks/use-family-link-notice";

describe("family package notice is for clubs only", () => {
  it("shows for a club", () => {
    expect(isFamilyNoticeExcluded({ name: "Riverside", subdomain: "riverside", tenant_type: "club" })).toBe(false);
  });
  it("never shows for associations, zones or provincial bodies", () => {
    expect(isFamilyNoticeExcluded({ name: "Limpopo Junior Squash", subdomain: "ljs", tenant_type: "association" })).toBe(true);
  });
});
