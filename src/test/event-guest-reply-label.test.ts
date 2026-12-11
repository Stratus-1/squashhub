import { describe, expect, it } from "vitest";
import { guestReplyLabel } from "@/components/EventGuests";

describe("visiting player reply shown to the organiser", () => {
  it("shows the reply once the player answered", () => {
    expect(guestReplyLabel({ has_email: true, status: "confirmed", invited_at: "2026-12-11" })).toBe("Confirmed");
    expect(guestReplyLabel({ has_email: true, status: "declined", invited_at: "2026-12-11" })).toBe("Declined");
  });
  it("separates not invited, invited without a reply, and no email address", () => {
    expect(guestReplyLabel({ has_email: true, status: null, invited_at: null })).toBe("Not invited yet");
    expect(guestReplyLabel({ has_email: true, status: "invited", invited_at: "2026-12-11" })).toBe("Invited, no reply");
    expect(guestReplyLabel({ has_email: false, status: null, invited_at: null })).toBe("No email address");
  });
});
