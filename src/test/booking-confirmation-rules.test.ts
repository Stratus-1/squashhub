import { describe, expect, it } from "vitest";
import {
  bookingNeedsConfirmation,
  confirmationMemberIds,
  confirmationPhoneChannels,
  confirmationText,
} from "../../supabase/functions/booking-confirmation/rules";

describe("server-sent court booking confirmations follow the club's Booking rules", () => {
  it("sends only the phone channels the club chose and has switched on", () => {
    expect(confirmationPhoneChannels({ booking_confirm_enabled: true, booking_confirm_channels: ["inapp", "sms"], sms_enabled: true, whatsapp_enabled: true })).toEqual(["sms"]);
    expect(confirmationPhoneChannels({ booking_confirm_enabled: true, booking_confirm_channels: ["sms", "whatsapp"], sms_enabled: false, whatsapp_enabled: true })).toEqual(["whatsapp"]);
  });

  it("uses the booker's confirmation choices without reusing reminder ticks", () => {
    expect(confirmationPhoneChannels({ booking_confirm_enabled: true, booking_confirm_channels: ["sms"], sms_enabled: true, whatsapp_enabled: true }, { confirmation: ["whatsapp"] })).toEqual(["whatsapp"]);
    expect(confirmationPhoneChannels({ booking_confirm_enabled: true, booking_confirm_channels: ["sms"], sms_enabled: true }, { confirmation: [] })).toEqual([]);
  });
  it("sends nothing when confirmations are off or only in-app / email is chosen", () => {
    expect(confirmationPhoneChannels({ booking_confirm_enabled: false, booking_confirm_channels: ["sms"], sms_enabled: true })).toEqual([]);
    expect(confirmationPhoneChannels({ booking_confirm_enabled: true, booking_confirm_channels: ["inapp", "email"], sms_enabled: true, whatsapp_enabled: true })).toEqual([]);
    expect(confirmationPhoneChannels(null)).toEqual([]);
  });

  it("confirms an ordinary active booking once, never events, maintenance, imports or cancelled bookings", () => {
    expect(bookingNeedsConfirmation({ status: "active", source: "squashhub" })).toBe(true);
    expect(bookingNeedsConfirmation({ status: "active", source: "squashhub", confirm_sent_at: "2026-12-22T07:00:00Z" })).toBe(false);
    expect(bookingNeedsConfirmation({ status: "cancelled", source: "squashhub" })).toBe(false);
    expect(bookingNeedsConfirmation({ status: "active", source: "gobook" })).toBe(false);
    expect(bookingNeedsConfirmation({ status: "active", source: "squashhub", event_id: "e1" })).toBe(false);
    expect(bookingNeedsConfirmation({ status: "active", source: "squashhub", ops_purpose: "maintenance" })).toBe(false);
  });

  it("confirms explicitly chosen GoBook messages but not unchosen imports", () => {
    expect(bookingNeedsConfirmation({ status: "active", source: "gobook", message_choices: { confirmation: ["sms"] } })).toBe(true);
    expect(bookingNeedsConfirmation({ status: "active", source: "gobook" })).toBe(false);
  });
  it("goes to both players, each once, with the web wording", () => {
    expect(confirmationMemberIds({ club_member_id: "a", opponent_member_id: "b" })).toEqual(["a", "b"]);
    expect(confirmationMemberIds({ club_member_id: "a", opponent_member_id: null })).toEqual(["a"]);
    expect(confirmationText({ clubName: "CSIR Squash", courtName: "Court 1", date: "2026-12-22", start: "10:00:00", end: "11:00:00" }))
      .toBe("Your court booking at CSIR Squash is confirmed: Court 1 on 2026-12-22 at 10:00–11:00.");
  });
});
