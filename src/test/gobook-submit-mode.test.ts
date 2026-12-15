import { describe, expect, it } from "vitest";
import { gobookSendOutcome, gobookSubmitMode } from "@/lib/bookings/gobook-change";

const durbanville = { external_booking_provider: "gobook", uses_gobook: true, gobook_api_enabled: true };
const uitsig = { external_booking_provider: null, uses_gobook: false, gobook_api_enabled: true };

describe("where a new booking is placed", () => {
  it("sends a Durbanville booking (45-minute slots) to GoBook", () => {
    expect(gobookSubmitMode({ club: durbanville, slotMinutes: 45, hasMember: true, online: true })).toBe("api");
  });

  it("never saves a GoBook club's booking in SquashHub only when it cannot reach GoBook", () => {
    expect(gobookSubmitMode({ club: durbanville, slotMinutes: 45, hasMember: true, online: false })).toBe("blocked");
    expect(gobookSubmitMode({ club: durbanville, slotMinutes: 45, hasMember: false, online: true })).toBe("blocked");
    expect(gobookSubmitMode({ club: { uses_gobook: true, gobook_api_enabled: false }, slotMinutes: 45, hasMember: true, online: true })).toBe("blocked");
  });

  it("uses the GoBook website for an hourly club without the API connection", () => {
    expect(gobookSubmitMode({ club: { uses_gobook: true, gobook_api_enabled: false }, slotMinutes: 60, hasMember: true, online: true })).toBe("website");
  });

  it("books in SquashHub at a club that left GoBook, online or offline", () => {
    expect(gobookSubmitMode({ club: uitsig, slotMinutes: 45, hasMember: true, online: true })).toBe("none");
    expect(gobookSubmitMode({ club: uitsig, slotMinutes: 45, hasMember: true, online: false })).toBe("none");
  });
});

describe("a booking that did not go through to GoBook", () => {
  it("is kept as not synced and retried when GoBook could not be reached", () => {
    expect(gobookSendOutcome({ status: null, hasBookingId: false })).toBe("retry");
    expect(gobookSendOutcome({ status: 500, retryable: true, hasBookingId: false })).toBe("retry");
    expect(gobookSendOutcome({ status: 202, providerAccepted: true, hasBookingId: false })).toBe("retry");
  });

  it("is not saved at all when GoBook refuses it", () => {
    expect(gobookSendOutcome({ status: 400, hasBookingId: false })).toBe("refused");
    expect(gobookSendOutcome({ status: 409, hasBookingId: false })).toBe("refused");
  });

  it("is an ordinary GoBook booking when GoBook returns its reference", () => {
    expect(gobookSendOutcome({ status: 200, hasBookingId: true })).toBe("ok");
  });
});
