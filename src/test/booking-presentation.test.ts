import { describe, expect, it } from "vitest";
import {
  bookingActivityKind,
  bookingLightFeePayer,
  eventSettingsForBooking,
  newBookingPartnerDefaults,
  bookingLightSplitForPartner,
  eventBookingLabel,
} from "@/lib/bookings/booking-presentation";

describe("new booking partner and lights defaults", () => {
  it("starts with Member and shared lights at an integrated club", () => {
    expect(newBookingPartnerDefaults(true)).toEqual({ playerMode: "member", lightFeeSplit: "shared" });
  });
  it("keeps non-integrated clubs unchanged", () => {
    expect(newBookingPartnerDefaults(false)).toEqual({ playerMode: "none", lightFeeSplit: "booker" });
  });
  it("shares by default once the member partner is chosen", () => {
    expect(bookingLightSplitForPartner("member", "partner", newBookingPartnerDefaults(true).lightFeeSplit)).toBe("shared");
  });
  it("respects an explicit choice not to share", () => {
    expect(bookingLightSplitForPartner("member", "partner", "booker")).toBe("booker");
  });
  it("does not share a visitor charge with a member account", () => {
    expect(bookingLightSplitForPartner("visitor", "", "shared")).toBe("booker");
  });
  it("does not share a solo charge without a member partner", () => {
    expect(bookingLightSplitForPartner("member", "", "shared")).toBe("booker");
  });
  it("corrects solo mode even if a stale partner is present", () => {
    expect(bookingLightSplitForPartner("none", "old-partner", "shared")).toBe("booker");
  });
  it("corrects visitor mode even if a stale partner is present", () => {
    expect(bookingLightSplitForPartner("visitor", "old-partner", "shared")).toBe("booker");
  });
  it("stops sharing when a selected member partner is removed", () => {
    expect(bookingLightSplitForPartner("member", "partner", "shared")).toBe("shared");
    expect(bookingLightSplitForPartner("member", "", "shared")).toBe("booker");
  });
});

const eventBooking = {
  event_id: "307d11f7-d778-4051-95f1-9599cc631ec6",
  source: "club_event",
  guest_name: "Uitsig Squash Club — MisFits Doubles",
  is_friendly: false,
  light_fee_split: "booker",
};

const sharedEvent = {
  id: "307d11f7-d778-4051-95f1-9599cc631ec6",
  title: "MisFits Doubles",
  light_fee_split: "attendees",
  creator_shares_light_fees: false,
};

describe("club event booking presentation", () => {
  it("classifies an event as an event even when its booking row has the ordinary ladder default", () => {
    expect(bookingActivityKind(eventBooking)).toBe("event");
  });

  it("uses the event's attendee sharing instead of the booking row's booker default", () => {
    expect(bookingLightFeePayer(eventBooking, sharedEvent)).toBe("event_attendees_without_creator");
  });

  it("includes the creator only when the event says the creator shares", () => {
    expect(bookingLightFeePayer(eventBooking, { ...sharedEvent, creator_shares_light_fees: true })).toBe("event_attendees");
  });

  it("keeps an event-creator-paid event distinct from attendee sharing", () => {
    expect(bookingLightFeePayer(eventBooking, { ...sharedEvent, light_fee_split: "creator" })).toBe("event_creator");
  });

  it("does not fall back to booker pays while an event's settings are unavailable", () => {
    expect(bookingLightFeePayer(eventBooking, null)).toBe("event_unknown");
  });

  it("matches settings by the booking's event id", () => {
    expect(eventSettingsForBooking(eventBooking, [{ ...sharedEvent, id: "another-event" }, sharedEvent])).toBe(sharedEvent);
  });
});

describe("other booking presentation remains unchanged", () => {
  it("keeps an ordinary non-friendly booking as a ladder match", () => {
    expect(bookingActivityKind({ source: "squashhub", is_friendly: false })).toBe("ladder");
  });

  it("keeps an ordinary booker-paid light fee on the booker", () => {
    expect(bookingLightFeePayer({ source: "squashhub", light_fee_split: "booker" }, null)).toBe("booker");
  });

  it("keeps an ordinary shared light fee split 50/50", () => {
    expect(bookingLightFeePayer({ source: "squashhub", light_fee_split: "shared" }, null)).toBe("shared");
  });
});

describe("event name on the court grid", () => {
  it("drops the club name and adds – Event", () => {
    expect(eventBookingLabel("CSIR Squash — Thursday Socials")).toBe("Thursday Socials – Event");
  });
  it("labels a member-created event saved without the club name", () => {
    expect(eventBookingLabel("Thursday Socials")).toBe("Thursday Socials – Event");
  });
  it("does not repeat Event", () => {
    expect(eventBookingLabel("Uitsig — Year-end Event")).toBe("Year-end Event");
  });
});
