import { describe, expect, it } from "vitest";
import {
  arrivalPhase, bookingNeedingArrival, clampGraceMinutes, distanceMetres, isAtClub, releaseAt, type ArrivalBooking,
} from "./booking-arrival";

const booking = (over: Partial<ArrivalBooking> = {}): ArrivalBooking => ({
  booking_id: "b1", club_id: "c1", court_name: "Court 1", date: "2026-12-04",
  start_time: "18:00:00", end_time: "19:00:00", grace_minutes: 10,
  latitude: -34.154589, longitude: 18.874175, radius_m: 50, arrived: false, ...over,
});
const t = (hm: string) => new Date(`2026-12-04T${hm}:00`).getTime();

describe("club distance", () => {
  it("counts a phone 30 m away as at the club and one 200 m away as not, with the default 50 m", () => {
    // ~30 m and ~200 m north of the club
    const near = distanceMetres(-34.154589, 18.874175, -34.154319, 18.874175);
    const far = distanceMetres(-34.154589, 18.874175, -34.152789, 18.874175);
    expect(Math.round(near)).toBe(30);
    expect(isAtClub(near, 10, 50)).toBe(true);
    expect(isAtClub(far, 10, 50)).toBe(false);
  });
  it("ignores a fix that is too inaccurate to trust", () => {
    expect(isAtClub(5, 250, 50)).toBe(false);
    expect(isAtClub(5, 0, 50)).toBe(false);
  });
});

describe("minutes to wait", () => {
  it("defaults to 10 and stays between 5 and 30", () => {
    expect(clampGraceMinutes(undefined)).toBe(10);
    expect(clampGraceMinutes(15)).toBe(15);
    expect(clampGraceMinutes(1)).toBe(5);
    expect(clampGraceMinutes(90)).toBe(30);
  });
  it("releases at the start time plus the club's minutes", () => {
    expect(releaseAt(booking())).toBe(t("18:10"));
    expect(releaseAt(booking({ grace_minutes: 15 }))).toBe(t("18:15"));
  });
});

describe("when the phone checks in", () => {
  it("is open from 30 minutes before the start until the booking ends", () => {
    expect(arrivalPhase(booking(), t("17:29"))).toBe("early");
    expect(arrivalPhase(booking(), t("17:30"))).toBe("open");
    expect(arrivalPhase(booking(), t("18:59"))).toBe("open");
    expect(arrivalPhase(booking(), t("19:00"))).toBe("ended");
  });
  it("stops once either player has arrived, and never runs without a club location", () => {
    expect(bookingNeedingArrival([booking()], t("18:02"))?.booking_id).toBe("b1");
    expect(bookingNeedingArrival([booking({ arrived: true })], t("18:02"))).toBeNull();
    expect(bookingNeedingArrival([booking({ latitude: null })], t("18:02"))).toBeNull();
  });
  it("takes the earliest open booking first", () => {
    const later = booking({ booking_id: "b2", start_time: "18:30:00", end_time: "19:30:00" });
    expect(bookingNeedingArrival([later, booking()], t("18:05"))?.booking_id).toBe("b1");
  });
});
