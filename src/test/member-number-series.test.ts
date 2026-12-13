import { describe, expect, it } from "vitest";
import { nextAllocatedMemberNumber } from "@/lib/member-number-series";

describe("nextAllocatedMemberNumber", () => {
  it("continues Durbanville's plain series after the highest prefixed import", () => {
    expect(nextAllocatedMemberNumber(
      { plain: true, prefix: "", length: 5, start: 1 },
      ["DSC12426", "DSC14631", "14620"],
    )).toBe("14632");
  });

  it("continues Uitsig's plain series after its highest imported number", () => {
    expect(nextAllocatedMemberNumber(
      { plain: true, prefix: "", length: 4, start: 1 },
      ["UIT3898", "UIT7503"],
    )).toBe("7504");
  });

  it("uses the configured start when a plain series has no numbered members", () => {
    expect(nextAllocatedMemberNumber(
      { plain: true, prefix: "", length: 4, start: 3560 },
      [null, "visitor:not-a-number"],
    )).toBe("3560");
  });

  it("ignores visitor markers and unrelated values in plain mode", () => {
    expect(nextAllocatedMemberNumber(
      { plain: true, prefix: "", length: 4, start: 100 },
      ["visitor:12345678", "member-ABC", "DSC0099"],
    )).toBe("0100");
  });

  it("retains the existing prefixed behaviour when plain mode is off", () => {
    expect(nextAllocatedMemberNumber(
      { plain: false, prefix: "DSC", length: 5, start: 1 },
      ["DSC14631", "UIT99999", "14640"],
    )).toBe("DSC14632");
  });
});
