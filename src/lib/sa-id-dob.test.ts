import { describe, expect, it } from "vitest";
import { dobFromSaId } from "./sa-id-dob";

const today = new Date("2026-12-04T00:00:00Z");

describe("birth date from an ID number", () => {
  it("reads it from a full 13-digit ID", () => {
    expect(dobFromSaId("8501015009087", today)).toBe("1985-01-01");
  });
  it("reads it from only the first 6 digits", () => {
    expect(dobFromSaId("100315", today)).toBe("2010-03-15");
    expect(dobFromSaId("610704", today)).toBe("1961-07-04");
  });
  it("gives nothing for an impossible date or too few digits", () => {
    expect(dobFromSaId("851345", today)).toBeNull();
    expect(dobFromSaId("85010", today)).toBeNull();
    expect(dobFromSaId("", today)).toBeNull();
  });
});
