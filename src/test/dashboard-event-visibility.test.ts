import { describe, expect, it } from "vitest";
import { dashboardAttendanceDue, dashboardEventDetailPath, dashboardEventVisible, eventInspectionInvitationOnly, eventReplyPresentation, ownEventInvitations } from "@/lib/events/dashboard-visibility";

describe("dashboard attendance window", () => {
  const invitation = { event_date: "2026-12-26", start_time: "09:00:00", status: "invited" };
  it("opens four days before the event on the local calendar", () => {
    expect(dashboardAttendanceDue(invitation, new Date("2026-12-21T21:59:59Z"))).toBe(false);
    expect(dashboardAttendanceDue(invitation, new Date("2026-12-21T22:00:00Z"))).toBe(true);
  });
  it("shows the coaching invitation three days before", () => {
    expect(dashboardAttendanceDue(invitation, new Date("2026-12-23T14:21:00Z"))).toBe(true);
  });
  it("removes old events and stops asking when the event starts", () => {
    expect(dashboardAttendanceDue(invitation, new Date("2026-12-26T07:00:00Z"))).toBe(false);
    expect(dashboardAttendanceDue(invitation, new Date("2026-12-27T07:00:00Z"))).toBe(false);
  });
  it.each(["confirmed", "declined", "left"])("does not ask again after %s", status => {
    expect(dashboardAttendanceDue({ ...invitation, status }, new Date("2026-12-23T14:21:00Z"))).toBe(false);
  });
  it("handles a four-day window across year end", () => {
    expect(dashboardAttendanceDue({ ...invitation, event_date: "2027-01-02" }, new Date("2026-12-28T22:00:00Z"))).toBe(true);
  });
});

const privateEvent = { id: "social", created_by: "organiser", allow_self_join: false };
describe("member dashboard events", () => {
  it("shows only an invitation when Super Admin inspects a visiting player", () => {
    expect(eventInspectionInvitationOnly(true, "martin", "misfits")).toBe(true);
  });
  it("retains the organiser view when inspecting Misfits", () => {
    expect(eventInspectionInvitationOnly(true, "misfits", "misfits")).toBe(false);
  });
  it("does not give an unclaimed inspected member organiser tools", () => {
    expect(eventInspectionInvitationOnly(true, null, null)).toBe(true);
  });
  it("retains normal authorised views outside inspection", () => {
    expect(eventInspectionInvitationOnly(false, "super-admin", "misfits")).toBe(false);
  });
  it("opens the tapped event's own detail page", () => {
    expect(dashboardEventDetailPath("307d11f7-d778-4051-95f1-9599cc631ec6")).toBe("/events/307d11f7-d778-4051-95f1-9599cc631ec6");
  });
  it("shows an open event to an uninvited member", () => {
    expect(dashboardEventVisible({ ...privateEvent, allow_self_join: true }, "member", "user", [])).toBe(true);
  });
  it.each(["invited", "confirmed", "declined"])("shows a private event to a %s invitee", status => {
    expect(dashboardEventVisible(privateEvent, "member", "user", [{ event_id: "social", club_member_id: "member", status }])).toBe(true);
  });
  it("hides a private event from an unrelated member, including an admin", () => {
    expect(dashboardEventVisible(privateEvent, "admin-member", "admin-user", [])).toBe(false);
  });
  it("does not use another family member's invitation", () => {
    expect(dashboardEventVisible(privateEvent, "parent", "user", [{ event_id: "social", club_member_id: "child", status: "invited" }])).toBe(false);
  });
  it("hides a private event after leaving the group", () => {
    expect(dashboardEventVisible(privateEvent, "member", "user", [{ event_id: "social", club_member_id: "member", status: "left" }])).toBe(false);
  });
  it("keeps the organiser's own event visible", () => {
    expect(dashboardEventVisible(privateEvent, "creator-member", "organiser", [])).toBe(true);
  });
  it("does not use an invitation to a different event", () => {
    expect(dashboardEventVisible(privateEvent, "member", "user", [{ event_id: "other", club_member_id: "member", status: "invited" }])).toBe(false);
  });
  it("waits for a selected club member before showing events", () => {
    expect(dashboardEventVisible({ ...privateEvent, allow_self_join: true }, null, "user", [])).toBe(false);
  });
  it("shows the selected profile's invitation once when another profile of the same person is also invited", () => {
    const rows = [
      { event_id: "doubles", instance_id: "fri", invitation_member_id: "adele", status: "invited" },
      { event_id: "doubles", instance_id: "fri", invitation_member_id: "misfits", status: "declined" },
    ];
    expect(ownEventInvitations(rows, "misfits")).toEqual([rows[1]]);
    expect(ownEventInvitations(rows, "adele")).toEqual([rows[0]]);
  });
  it("keeps an away invitation saved under the player's other club record", () => {
    const rows = [{ event_id: "doubles", instance_id: "fri", invitation_member_id: "uitsig-visitor", status: "invited" }];
    expect(ownEventInvitations(rows, "pcc-member")).toEqual(rows);
  });
});

describe("event reply presentation", () => {
  it("does not ask a confirmed member to confirm again, but keeps withdrawal available", () => {
    expect(eventReplyPresentation("confirmed")).toEqual({
      statusLabel: "You have confirmed",
      showConfirm: false,
      declineLabel: "Withdraw",
    });
  });

  it("offers Confirm and Decline while the occurrence is unanswered", () => {
    expect(eventReplyPresentation("invited")).toEqual({
      statusLabel: "Please confirm or decline",
      showConfirm: true,
      declineLabel: "Decline",
    });
  });

  it("lets a declined member change to confirmed without labelling the action Withdraw", () => {
    expect(eventReplyPresentation("declined")).toEqual({
      statusLabel: "You have declined",
      showConfirm: true,
      declineLabel: "Decline",
    });
  });
});
