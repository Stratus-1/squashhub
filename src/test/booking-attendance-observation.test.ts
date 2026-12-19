import { describe, expect, it } from 'vitest';
import { arrivalPhase, bookingNeedingArrival } from '@/lib/booking-arrival';
import { needsAttendanceReview } from '@/lib/booking-attendance-review';
const b = { booking_id: 'b', club_id: 'c', court_name: 'Court 1', date: '2026-12-16', start_time: '18:00:00', end_time: '18:45:00', grace_minutes: 10, latitude: -25, longitude: 28, radius_m: 50, arrived: false, attendance_only: true };
const local = (time: string) => new Date(`2026-12-16T${time}`).getTime();
const trial = ['2026-12-15T07:00:00Z','2026-12-17T07:00:00Z'] as const;
const utc = (time: string) => Date.parse(`2026-12-16T${time}+02:00`);
describe('attendance-only trial', () => {
  it('continues until stopped when the trial has no end date', () => {
    expect(needsAttendanceReview(b, false, utc('18:20:00'), trial[0], null)).toBe(true);
    expect(needsAttendanceReview(b, true, utc('18:20:00'), trial[0], null)).toBe(false);
    expect(needsAttendanceReview({...b,date:'2026-12-14'}, false, utc('18:20:00'), trial[0], null)).toBe(false);
  });
  it('starts looking ten minutes into the slot, never before', () => {
    expect(arrivalPhase(b, local('18:09:59'))).toBe('early');
    expect(arrivalPhase(b, local('18:10:00'))).toBe('open');
    expect(arrivalPhase(b, local('18:45:00'))).toBe('ended');
  });
  it('one recorded player arrival stops the location request', () => {
    expect(bookingNeedingArrival([{...b, arrived:true}], local('18:15:00'))).toBeNull();
    expect(bookingNeedingArrival([b], local('18:15:00'))?.booking_id).toBe('b');
  });
  it('either player arriving removes the game from review', () => {
    expect(needsAttendanceReview(b, true, utc('18:20:00'), ...trial)).toBe(false);
    expect(needsAttendanceReview(b, false, utc('18:20:00'), ...trial)).toBe(true);
  });
  it('gives the phone fifteen minutes before listing unknown attendance', () => {
    expect(needsAttendanceReview(b, false, utc('18:14:59'), ...trial)).toBe(false);
    expect(needsAttendanceReview(b, false, utc('18:15:00'), ...trial)).toBe(true);
  });
  it('does not bring back cleared historical bookings or observe past the trial', () => {
    expect(needsAttendanceReview({...b,date:'2026-12-14'}, false, utc('18:20:00'), ...trial)).toBe(false);
    expect(needsAttendanceReview({...b,date:'2026-12-18'}, false, Date.parse('2026-12-18T20:00:00+02:00'), ...trial)).toBe(false);
  });
  it('does not treat events or external bookings as observed games', () => {
    expect(needsAttendanceReview({...b,event_id:'event'},false,utc('18:20:00'),...trial)).toBe(false);
    expect(needsAttendanceReview({...b,source:'gobook'},false,utc('18:20:00'),...trial)).toBe(false);
  });
  it('leaves enforcement timing at other clubs unchanged', () => {
    expect(arrivalPhase({...b,attendance_only:false},local('17:30:00'))).toBe('open');
    expect(needsAttendanceReview(b,false,utc('18:00:00'))).toBe(true);
  });
});
