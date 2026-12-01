import { describe, expect, it } from "vitest";
import { restoredMemberId } from "@/lib/member-view-selection";

describe("restoring member views", () => {
  it("returns Zelda to herself instead of restoring an administrator's Andre view", () => {
    expect(restoredMemberId("andre", "zelda", [{ id: "zelda" }])).toBe("zelda");
  });
  it("preserves a deliberately selected profile on a shared family login", () => {
    expect(restoredMemberId("child", "parent", [{ id: "parent" }, { id: "child" }])).toBe("child");
  });
  it("does not adopt another member when a platform admin has no own membership", () => {
    expect(restoredMemberId("andre", null, [])).toBeNull();
  });
  it("discards a removed or other-club profile", () => {
    expect(restoredMemberId("other-club", "zelda", [{ id: "zelda" }])).toBe("zelda");
  });
});