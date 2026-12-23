import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { BookingMessageChoices } from "@/components/BookingMessageChoices";
import { bookingMessageCost, courtSlotMinutes, initialMessageChoices, isQuickBooking, quickBookingChoices, type MessageChoices, type MessageOptions } from "@/lib/bookings/message-choices";
const options: MessageOptions = { confirmationEnabled: true, reminderEnabled: true, confirmation: ["inapp","email","sms"], reminder: ["inapp"], hours: 3, smsEnabled: true, whatsappEnabled: true, smsPayer: "member", whatsappPayer: "member", smsRate: .3, whatsappRate: .45, currency: "ZAR" };
afterEach(cleanup);
describe("booking message choices", () => {
  it("skips messages now and through the next three slots, but offers them later", () => {
    const now = new Date("2026-12-23T10:00:00+02:00");
    for (const time of ["10:00", "10:30", "11:00", "11:30"]) expect(isQuickBooking("2026-12-23", time, 30, now)).toBe(true);
    expect(isQuickBooking("2026-12-23", "12:00", 30, now)).toBe(false);
    expect(isQuickBooking("2026-12-24", "10:00", 30, now)).toBe(false);
    expect(quickBookingChoices()).toEqual({ confirmation: [], reminder: [] });
    expect(bookingMessageCost(options, quickBookingChoices(), 2)).toBe(0);
  });
  it("uses court slot length rather than booking duration, even across midnight", () => {
    expect(courtSlotMinutes(["10:00", "10:45", "11:30", "12:15"])).toBe(45);
    expect(isQuickBooking("2026-12-23", "12:15", 45, new Date("2026-12-23T10:00:00+02:00"))).toBe(true);
    expect(isQuickBooking("2026-12-23", "13:00", 45, new Date("2026-12-23T10:00:00+02:00"))).toBe(false);
    expect(isQuickBooking("2026-12-24", "00:30", 30, new Date("2026-12-23T23:30:00+02:00"))).toBe(true);
  });
  it("charges the booker for both players using the club-billed message rates", () => {
    expect(bookingMessageCost(options, { confirmation: ["sms","whatsapp"], reminder: [] }, 2)).toBe(1.5);
  });
  it("prices confirmation and reminder independently", () => {
    expect(bookingMessageCost(options, { confirmation: ["sms"], reminder: ["whatsapp"] }, 2)).toBe(1.5);
    expect(bookingMessageCost(options, { confirmation: [], reminder: ["whatsapp"] }, 2)).toBe(.9);
  });
  it("email and in-app are free and club sponsorship does not charge members", () => {
    expect(bookingMessageCost(options, { confirmation: ["email", "inapp"], reminder: ["email"] }, 2)).toBe(0);
    expect(bookingMessageCost({ ...options, smsPayer: "club" }, { confirmation: ["sms"], reminder: [] }, 2)).toBe(0);
  });
  it("never pre-ticks a member-paid message", () => {
    expect(initialMessageChoices(options)).toEqual({ confirmation: ["inapp", "email"], reminder: ["inapp"] });
  });
  it("shows separate ticks and permits paid messages with no credit gate", () => {
    function Screen() { const [value, setValue] = useState<MessageChoices | null>(null); return <BookingMessageChoices options={options} value={value} onChange={setValue} players={2} />; }
    render(<Screen />);
    const sms = screen.getAllByRole("checkbox", { name: "SMS — R0.30 per SMS segment" });
    fireEvent.click(sms[0]);
    expect(sms[0]).toBeChecked(); expect(sms[1]).not.toBeChecked();
    expect(screen.getByRole("status")).toHaveTextContent("You pay R0.60 for both players");
    expect(screen.getByRole("status")).toHaveTextContent("even if it becomes negative");
  });
});
