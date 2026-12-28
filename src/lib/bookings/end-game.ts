import { toMin } from "@/lib/peak-hours";

/** Ending a game early. The server decides (`end_booking_game`); this only says when the screens offer it. */
export type EndGameCost = {
  ended: boolean; already?: boolean;
  /** Nobody was seen at the club, where the club checks that. */ no_show?: boolean; penalty?: number; penalty_is_mine?: boolean;
  light_session_id?: string | null; lights_since?: string | null;
  /** What the lights cost the person asking: half when they are shared. */ lights_per_hour?: number; lights_shared?: boolean;
  /** Their own lights. Otherwise the club's schedule switches them off within a minute. */ may_switch_off?: boolean;
};

type Kind = {
  status?: string | null; source?: string | null; external_id?: string | null; event_id?: string | null;
  booking_type?: string | null; is_blocked?: boolean | null; is_champ?: boolean | null;
};
type Game = Kind & { date: string; start_time: string; end_time: string };
/** Booked times are South African time, also on a device that is set to another country. */
const at = (day: string, time: string) => new Date(`${day}T${String(time || "").slice(0, 5)}+02:00`).getTime();

/** An ordinary game booked in SquashHub. Mirrors `_booking_can_be_ended`. */
const isOrdinaryGame = (booking: Kind) =>
  (booking.status || "active") === "active" && (booking.source || "squashhub") === "squashhub" && !booking.external_id && !booking.event_id
  && (booking.booking_type || "match") === "match" && !booking.is_blocked && !booking.is_champ;
/** Such a game that is on now. */
export const isGameOn = (booking: Game, now = Date.now()) => isOrdinaryGame(booking)
  && at(booking.date, booking.start_time) <= now && now < at(booking.date, booking.end_time);

/** Ended before its time was up: the court is empty, and anyone can book the rest of that time. In minutes since midnight. */
export const hasLeftCourt = (booking: Kind & { end_time: string }, nowMinutes: number) => isOrdinaryGame(booking) && toMin(booking.end_time) <= nowMinutes;

/** A game that is over does not stop its players from booking the time that is on now. Mirrors migration 0809. */
export const isGameOver = (day: string, booking: { end_time: string }, now = Date.now()) => at(day, booking.end_time) <= now;

export function lightsCost(cost: EndGameCost, now = Date.now()) {
  if (!cost.lights_since) return null;
  const minutes = Math.max(1, Math.round((now - new Date(cost.lights_since).getTime()) / 60000));
  return { minutes, amount: Math.round((minutes / 60) * (Number(cost.lights_per_hour) || 0) * 100) / 100 };
}
