import { describe, expect, it } from "vitest";
import { dashboardEventDetailPath, dashboardEventVisible } from "@/lib/events/dashboard-visibility";

const privateEvent = { id: "social", created_by: "organiser", allow_self_join: false };
describe("member dashboard events", () => {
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
});