import { expect, it } from "vitest";
import { checkBookingCaps } from "../../supabase/functions/_shared/booking-caps";
const club = { peak_day_overrides: { "4": { start: "15:45", end: "19:30" } }, max_bookings_per_day: 2, max_peak_bookings_per_day: 1 };
const base = { club, date: "2026-11-05", unlimited: false, unlimitedNonPeak: false };
it("blocks a second peak booking before GoBook", () => {
  expect(checkBookingCaps({ ...base, start: "18:45", end: "19:30", existing: [{ start_time: "18:00:00", end_time: "18:45:00" }] })).toMatch(/Peak-hour/);
});
it("allows one peak plus one off-peak", () => {
  expect(checkBookingCaps({ ...base, start: "06:00", end: "06:45", existing: [{ start_time: "18:00:00", end_time: "18:45:00" }] })).toBeNull();
});
it("blocks a third booking of the day", () => {
  expect(checkBookingCaps({ ...base, start: "07:00", end: "07:45", existing: [{ start_time: "06:00", end_time: "06:45" }, { start_time: "18:00", end_time: "18:45" }] })).toMatch(/Daily/);
});
it("bookings_unlimited bypasses; non-peak permission does not bypass peak", () => {
  const existing = [{ start_time: "18:00", end_time: "18:45" }];
  expect(checkBookingCaps({ ...base, unlimited: true, start: "18:45", end: "19:30", existing })).toBeNull();
  expect(checkBookingCaps({ ...base, unlimitedNonPeak: true, start: "18:45", end: "19:30", existing })).toMatch(/Peak-hour/);
});
it("same-day switch: any number of peak bookings today, up to the daily total", () => {
  const today = "2026-11-05";
  const on = { ...base, club: { ...club, max_bookings_per_day: 3, peak_limit_off_same_day: true }, today };
  const onePeak = [{ start_time: "17:15", end_time: "18:00" }];
  expect(checkBookingCaps({ ...on, start: "18:45", end: "19:30", existing: onePeak })).toBeNull();
  // Switch on but booking for another day: peak limit still applies.
  expect(checkBookingCaps({ ...on, date: "2026-11-12", start: "18:45", end: "19:30", existing: onePeak })).toMatch(/Peak-hour/);
  // Switch off: peak limit applies today.
  expect(checkBookingCaps({ ...on, club: { ...club, max_bookings_per_day: 3 }, start: "18:45", end: "19:30", existing: onePeak })).toMatch(/Peak-hour/);
  // Daily total still applies today.
  const three = [...onePeak, { start_time: "18:00", end_time: "18:45" }, { start_time: "06:00", end_time: "06:45" }];
  expect(checkBookingCaps({ ...on, start: "18:45", end: "19:30", existing: three })).toMatch(/Daily/);
});
it("normal-hours same-day switch lifts only today's total daily limit", () => {
  const today = "2026-11-05";
  const on = { ...base, club: { ...club, booking_limit_off_same_day: true }, today };
  const two = [{ start_time: "06:00", end_time: "06:45" }, { start_time: "07:00", end_time: "07:45" }];
  expect(checkBookingCaps({ ...on, start: "08:00", end: "08:45", existing: two })).toBeNull();
  expect(checkBookingCaps({ ...on, date: "2026-11-12", start: "08:00", end: "08:45", existing: two })).toMatch(/Daily/);
  expect(checkBookingCaps({ ...on, club, start: "08:00", end: "08:45", existing: two })).toMatch(/Daily/);
});
it("normal-hours same-day switch does not lift the independent peak limit", () => {
  const today = "2026-11-05";
  const onePeak = [{ start_time: "17:15", end_time: "18:00" }];
  const clubWithNormalOff = { ...club, max_bookings_per_day: 3, booking_limit_off_same_day: true };
  expect(checkBookingCaps({ ...base, club: clubWithNormalOff, today, start: "18:45", end: "19:30", existing: onePeak })).toMatch(/Peak-hour/);
  expect(checkBookingCaps({ ...base, club: { ...clubWithNormalOff, peak_limit_off_same_day: true }, today, start: "18:45", end: "19:30", existing: onePeak })).toBeNull();
});
