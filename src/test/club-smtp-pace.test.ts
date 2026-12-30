import { describe, expect, it } from "vitest";
import { attachmentGapWaitMs, clubSmtpHourlyLimit } from "../../supabase/functions/_shared/club-smtp-pace";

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

import { clubSmtpHasRoom, clubSmtpSentLastHour } from "../../supabase/functions/_shared/club-smtp-pace";

describe("one hourly allowance for all club emails", () => {
  it("sends through the club mailbox until the allowance is used, then through SquashHub", () => {
    expect(clubSmtpHasRoom("smtp.uitsigsquashclub.co.za", null, 99)).toBe(true);
    expect(clubSmtpHasRoom("smtp.uitsigsquashclub.co.za", null, 100)).toBe(false);
    expect(clubSmtpHasRoom("smtp.example.com", 50, 50)).toBe(false);
  });
  it("never moves a No limit club off its own mailbox", () => {
    expect(clubSmtpHasRoom("smtp.gmail.com", 0, 5000)).toBe(true);
  });
  it("counts notifications and invoice emails together", async () => {
    const rows = [
      { template_name: "club-smtp", metadata: null },
      { template_name: "club-smtp", metadata: null },
      { template_name: "membership-renewal-invoice", metadata: { via: "club-smtp" } },
      { template_name: "membership-renewal-invoice", metadata: {} }, // went through SquashHub
    ];
    const db = { from: () => {
      let set = rows.slice();
      const q: any = {
        select: () => q, gte: () => q,
        eq: (col: string, v: string) => { set = set.filter((r: any) => col === "club_id" ? true : col === "template_name" ? r.template_name === v : r.metadata?.via === v); return q; },
        neq: (_c: string, v: string) => { set = set.filter((r) => r.template_name !== v); return q; },
        then: (ok: (v: { count: number }) => unknown) => Promise.resolve({ count: set.length }).then(ok),
      };
      return q;
    } };
    expect(await clubSmtpSentLastHour(db, "club-1")).toBe(3);
  });
  it("starts emails with a PDF four seconds apart", () => {
    expect(attachmentGapWaitMs(null, 10_000)).toBe(0);
    expect(attachmentGapWaitMs(10_000, 11_000)).toBe(3000);
    expect(attachmentGapWaitMs(10_000, 13_000)).toBe(1000);
    expect(attachmentGapWaitMs(10_000, 15_000)).toBe(0);
  });
});

import { clubSmtpRoomLeft } from "../../supabase/functions/_shared/club-smtp-pace";

describe("campaign send pace", () => {
  it("stops a club campaign once the mailbox has used its hour", () => {
    expect(clubSmtpRoomLeft("smtp.gmail.com", null, 91)).toBe(0);
    expect(clubSmtpRoomLeft("smtp.gmail.com", null, 5)).toBe(15);
    expect(clubSmtpRoomLeft("smtp.gmail.com", null, 0)).toBe(20);
  });
  it("never caps a club that chose No limit", () => {
    expect(clubSmtpRoomLeft("smtp.gmail.com", 0, 5000)).toBeNull();
  });
  it("uses the club's own number per hour", () => {
    expect(clubSmtpRoomLeft("smtp.example.com", 50, 45)).toBe(5);
    expect(clubSmtpRoomLeft("smtp.example.com", 50, 50)).toBe(0);
  });
});
