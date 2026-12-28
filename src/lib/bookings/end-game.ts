/** Ending a game early. The server decides (`end_booking_game`); this only says when the screens offer it. */
export type EndGameCost = {
  ended: boolean; already?: boolean;
  /** Nobody was seen at the club, where the club checks that. */ no_show?: boolean; penalty?: number; penalty_is_mine?: boolean;
  light_session_id?: string | null; lights_since?: string | null;
  /** What the lights cost the person asking: half when they are shared. */ lights_per_hour?: number; lights_shared?: boolean;
  /** Their own lights. Otherwise the club's schedule switches them off within a minute. */ may_switch_off?: boolean;
};

const at = (booking: any, time: string) => new Date(`${booking.date}T${String(booking[time] || "").slice(0, 5)}`).getTime();

/** An ordinary game booked in SquashHub that is on now. Mirrors `_booking_can_be_ended`. */
export const isGameOn = (booking: any, now = Date.now()) =>
  (booking.status || "active") === "active" && (booking.source || "squashhub") === "squashhub" && !booking.external_id && !booking.event_id
  && (booking.booking_type || "match") === "match" && !booking.is_blocked && !booking.is_champ
  && at(booking, "start_time") <= now && now < at(booking, "end_time");

export function lightsCost(cost: EndGameCost, now = Date.now()) {
  if (!cost.lights_since) return null;
  const minutes = Math.max(1, Math.round((now - new Date(cost.lights_since).getTime()) / 60000));
  return { minutes, amount: Math.round((minutes / 60) * (Number(cost.lights_per_hour) || 0) * 100) / 100 };
}
