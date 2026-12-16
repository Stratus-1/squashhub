import { describe, expect, it } from "vitest";
import { clubSmtpHourlyLimit } from "../../supabase/functions/_shared/club-smtp-pace";

describe("club mailbox email pace", () => {
  it("keeps the automatic allowance when the club has chosen nothing", () => {
    expect(clubSmtpHourlyLimit("smtp.gmail.com", null)).toBe(20);
    expect(clubSmtpHourlyLimit("smtp.office365.com", undefined)).toBe(30);
    expect(clubSmtpHourlyLimit("smtp.uitsigsquashclub.co.za", null)).toBe(100);
  });
  it("has no limit when the club chooses No limit", () => {
    expect(clubSmtpHourlyLimit("smtp.gmail.com", 0)).toBeNull();
  });
  it("uses the club's own number per hour", () => {
    expect(clubSmtpHourlyLimit("smtp.gmail.com", 250)).toBe(250);
    expect(clubSmtpHourlyLimit("smtp.example.com", 10)).toBe(10);
  });
  it("falls back to automatic for an invalid saved value", () => {
    expect(clubSmtpHourlyLimit("smtp.example.com", -5)).toBe(100);
    expect(clubSmtpHourlyLimit("smtp.example.com", "abc")).toBe(100);
  });
});
