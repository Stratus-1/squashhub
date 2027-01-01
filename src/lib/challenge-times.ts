import { clubSlotStarts, toMin } from "@/lib/peak-hours";

type Booked = { court_id: number; start_time: string; end_time: string; club_member_id?: string | null; opponent_member_id?: string | null };
type Club = { booking_slot_minutes?: number | string | null; booking_open_time?: string | null; booking_last_slot_time?: string | null } | null | undefined;
export type FreeTime = { time: string; courtId?: number };

const slot = (club: Club) => ([30, 40, 45, 60].includes(Number(club?.booking_slot_minutes)) ? Number(club!.booking_slot_minutes) : 30);
/** An accepted challenge books its court for one hour, at every club (`book_challenge_court_on_accept` in the database). */
export const CHALLENGE_MINUTES = 60;

/** The court for one game: the one asked for if it is free, else the first that is. `no` says why there is none. */
export function courtAt(courts: { id: number }[], bookings: Booked[], players: (string | null | undefined)[], time: string, wanted?: number | null): { courtId?: number; no?: string } {
  const start = toMin(time), taken = bookings.filter((b) => toMin(b.start_time) < start + CHALLENGE_MINUTES && toMin(b.end_time) > start);
  if (taken.some((b) => [b.club_member_id, b.opponent_member_id].some((id) => id && players.includes(id)))) return { no: `One of you is already on court at ${time}.` };
  if (!courts.length) return {}; // a club without courts here only agrees on a time
  const free = courts.filter(({ id }) => !taken.some((b) => b.court_id === id)), court = free.find(({ id }) => id === wanted) || free[0];
  return court ? { courtId: court.id } : { no: `No court is free at ${time} any more.` };
}

/** The times on one day with a court free for the whole match and neither player on court elsewhere, each with the first such court. */
export function freeTimes(club: Club, courts: { id: number }[], bookings: Booked[], players: (string | null | undefined)[], after = -1): FreeTime[] {
  const starts = clubSlotStarts(slot(club), club?.booking_open_time, club?.booking_last_slot_time);
  const closes = toMin(starts[starts.length - 1] || "00:00") + slot(club);
  return starts.filter((time) => toMin(time) > after && toMin(time) + CHALLENGE_MINUTES <= closes).flatMap((time) => {
    const { courtId, no } = courtAt(courts, bookings, players, time);
    return no ? [] : [courtId ? { time, courtId } : { time }];
  });
}

/** The time asked for, else the free one closest to it. */
export const closestTime = (times: FreeTime[], wanted: string): FreeTime | undefined =>
  [...times].sort((a, b) => Math.abs(toMin(a.time) - toMin(wanted)) - Math.abs(toMin(b.time) - toMin(wanted)))[0];
