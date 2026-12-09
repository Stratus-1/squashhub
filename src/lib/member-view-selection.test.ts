import { describe, expect, it } from "vitest";
import { canInspectAnyMember, restoredMemberId } from "./member-view-selection";

describe("member inspection access", () => {
  it("lets a Treasurer with members.view use the member eye without becoming an admin", () => {
    expect(canInspectAnyMember(false, true)).toBe(true);
  });

  it("does not open member inspection to an ordinary member", () => {
    expect(canInspectAnyMember(false, false)).toBe(false);
  });

  it("keeps full-admin member inspection available", () => {
    expect(canInspectAnyMember(true, false)).toBe(true);
  });
});

describe("member selection persistence", () => {
  it("restores only a profile linked to the same login", () => {
    const linked = [{ id: "self" }, { id: "family" }];
    expect(restoredMemberId("family", "self", linked)).toBe("family");
    expect(restoredMemberId("another-member", "self", linked)).toBe("self");
  });
});
