import { describe, expect, it } from "vitest";
import { eventInvitationEmailLink, eventInvitationTarget, eventInvitationUrl } from "../../supabase/functions/_shared/event-invite";

const event = "00000000-0000-4000-8000-000000000001";
const instance = "00000000-0000-4000-8000-000000000002";
describe("Public social event invitation links", () => {
  it("opens CSIR's website rather than the main website", () => {
    expect(eventInvitationUrl("csir", "a".repeat(64))).toBe(`https://csir.squashhub.co.za/event-invite/${"a".repeat(64)}`);
  });
  it("retains the exact invited occurrence", () => {
    expect(eventInvitationTarget("event_reminder", `/events/${event}?instance=${instance}`)).toEqual({ eventId: event, instanceId: instance });
  });
  it("does not convert ordinary reminders or tournaments", () => {
    expect(eventInvitationTarget("reminder", `/events/${event}`)).toBeNull();
    expect(eventInvitationTarget("tournament_invite", `/events/${event}`)).toBeNull();
  });
  it("rejects untrusted host names and malformed tokens", () => {
    expect(() => eventInvitationUrl("csir.evil.test", "a".repeat(64))).toThrow();
    expect(() => eventInvitationUrl("csir", "member-id")).toThrow();
  });
  it("still sends the ordinary event link when a personal reply link cannot be issued", () => {
    const ordinary = `https://www.squashhub.co.za/events/${event}`;
    expect(eventInvitationEmailLink(null, ordinary)).toEqual({ link: ordinary, personal: false });
    expect(eventInvitationEmailLink({ token: "bad", subdomain: "uit" }, ordinary)).toEqual({ link: ordinary, personal: false });
    expect(eventInvitationEmailLink({ token: "a".repeat(64), subdomain: "uit" }, ordinary)).toEqual({ link: `https://uit.squashhub.co.za/event-invite/${"a".repeat(64)}`, personal: true });
  });
});
