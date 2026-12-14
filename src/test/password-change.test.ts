import { describe, expect, it } from "vitest";
import { passwordChangeError } from "@/lib/password-change";

describe("profile password change", () => {
  it("refuses a password shorter than 8 characters", () => {
    expect(passwordChangeError("short1", "short1")).toMatch(/at least 8/);
  });
  it("refuses when the confirmation differs", () => {
    expect(passwordChangeError("long-enough-1", "long-enough-2")).toMatch(/do not match/);
  });
  it("accepts a matching password of 8 or more characters", () => {
    expect(passwordChangeError("long-enough-1", "long-enough-1")).toBeNull();
  });
});
