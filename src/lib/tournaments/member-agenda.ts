import { homeHorizon, type MemberAgendaItem } from "@/lib/member-pilot";
import type { ReminderMatch } from "./booking-reminder";
import { eliminatedSide } from "./elimination";
import { classifyEntrant, type EntrantRowLike } from "./entrant-status";
import { mySide, type FixtureLike } from "./my-fixtures";
import { isMatchTerminal, isParticipant, isUnscheduled } from "./self-schedule";

type Registration = EntrantRowLike & { partner_confirmed?: boolean | null };
export type TournamentEntry = "in" | "pending" | "out" | null;

/** Whether this member is in a tournament, from their own registrations there and those that name them as partner. */
export function tournamentEntry(registrations: Registration[], placed: boolean, memberId: string): TournamentEntry {
  const found = registrations.map((row) => ({ row, is: classifyEntrant(row) }))
    // A partner who has not agreed yet is not in.
    .filter(({ row, is }) => row.club_member_id === memberId || row.partner_confirmed || is === "declined").map(({ is }) => is);
  if (found.includes("registered") || found.includes("accepted")) return "in";
  if (found.includes("payment_pending")) return "pending";
  if (found.length) return found.every((is) => is === "declined") ? "out" : null;
  return placed ? "in" : null;
}

export type EnteredTournament = { id: string; name: string; start_date: string | null; end_date: string | null; entry?: TournamentEntry;
  /** `group_number` of each division the member was put in. */
  divisions?: number[];
};
export type MatchInfo = Map<string, { opponent?: string; tournament?: string; court?: string }>;

/** Where the member stands in one tournament: what they still play, what comes next, and whether they are knocked out. */
export function tournamentStanding(matches: ReminderMatch[], champ: Pick<EnteredTournament, "id" | "divisions">, memberId: string | null, today: string) {
  const played = matches.filter((match) => match.champ_id === champ.id && isParticipant(match, memberId));
  const open = played.filter((match) => !isMatchTerminal(match) && (!match.scheduled_date || match.scheduled_date >= today));
  const timed = open.filter((match) => !isUnscheduled(match)).sort((a, b) => `${a.scheduled_date} ${a.scheduled_time}`.localeCompare(`${b.scheduled_date} ${b.scheduled_time}`));
  // Out: nothing left to play, and knocked out in every division they are in. Losing a group game is not the end, and a new game brings them back.
  const divisions = [...new Set([...(champ.divisions || []), ...played.map((match) => match.group_number)])];
  const knockedOut = (match: ReminderMatch) => eliminatedSide(match) !== null && eliminatedSide(match) === mySide(match as FixtureLike, [memberId]);
  const out = !open.length && divisions.length > 0 && divisions.every((division) => played.some((match) => match.group_number === division && knockedOut(match)));
  const playBy = open.map((match) => String(match.play_by || "").slice(0, 10)).filter((day) => day >= today).sort()[0] as string | undefined;
  return { played, open, timed, out, playBy };
}

/**
 * Tournaments in Coming up for you: one line for each tournament the member is in, until their own games are within two
 * weeks. Then those games, and the line again while the next round has no time. `shown` are the games with a line of
 * their own: only their courts may be left out, any other court the member booked stays in the list.
 */
export function tournamentAgenda({ matches, entered, info, memberId, today }: {
  matches: ReminderMatch[]; entered: EnteredTournament[]; info?: MatchInfo; memberId: string | null; today: string;
}): { rows: MemberAgendaItem[]; shown: ReminderMatch[] } {
  const mine = matches.filter((match) => isParticipant(match, memberId));
  const open = mine.filter((match) => !isMatchTerminal(match) && (!match.scheduled_date || match.scheduled_date >= today));
  const timed = open.filter((match) => !isUnscheduled(match)).sort((a, b) => `${a.scheduled_date} ${a.scheduled_time}`.localeCompare(`${b.scheduled_date} ${b.scheduled_time}`));
  const soon = timed.filter((match) => match.scheduled_date! <= homeHorizon(today));

  const games = soon.map((match): MemberAgendaItem => {
    const time = String(match.scheduled_time).slice(0, 5), { opponent, tournament, court } = info?.get(match.id) || {};
    return {
      id: match.id, date: match.scheduled_date!, time, title: opponent ? `Tournament game vs ${opponent}` : "Tournament game",
      subtitle: [time, tournament, court || "Court booking arranged"].filter(Boolean).join(". "), to: match.champ_id ? `/club-champs/${match.champ_id}` : "/tournaments",
    };
  });

  const shown = [...soon];
  const lines = entered.flatMap((champ): MemberAgendaItem[] => {
    const here = (match: ReminderMatch) => match.champ_id === champ.id;
    if (soon.some(here)) return [];
    const { open: left, timed: [next], out, playBy } = tournamentStanding(matches, champ, memberId, today);
    if (out) return [];
    if (next) shown.push(next);
    const [date, detail] = next ? [next.scheduled_date, `Your next game, ${String(next.scheduled_time).slice(0, 5)}`]
      : champ.start_date && champ.start_date > today ? [champ.start_date, "Starts this day. Your games have no times yet"]
      : playBy ? [playBy, "Play your next game by this day"]
      : champ.end_date && champ.end_date >= today ? [champ.end_date, left.length ? "Ends this day. Your next game has no time yet" : "Ends this day. No next game for you yet"] : [];
    return date && detail ? [{
      id: `entered-${champ.id}`, date, title: champ.name, subtitle: detail, to: `/club-champs/${champ.id}`,
      answer: champ.entry === "pending" ? "Payment pending" : next || champ.start_date! <= today ? undefined : "You’ve entered",
    }] : [];
  });

  return { rows: [...games, ...lines], shown };
}

/** The court of one of these games. */
export const isCourtOf = (matches: ReminderMatch[], booking: { date?: string; court_id?: number; start_time?: string }) =>
  matches.some((match) => match.scheduled_date === booking.date && Number(match.court_id) === Number(booking.court_id)
    && String(match.scheduled_time).slice(0, 5) === String(booking.start_time).slice(0, 5));
