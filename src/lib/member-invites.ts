import { dashboardAttendanceDue } from "@/lib/events/dashboard-visibility";
import { shortDay, southernAfricaToday, type HomeInvitation } from "@/lib/member-pilot";

export type TournamentInvite = {
  id: string; champ_id: string; status: string; confirmed_at: string | null; invite_token: string | null;
  champ: { name: string; start_date: string | null; entries_locked: boolean | null; registration_closes_at: string | null } | null;
};

/** An invitation the member has not answered. */
export type MemberInvite = {
  id: string;
  title: string; when: string; detail: string;
  event?: HomeInvitation; tournament?: TournamentInvite;
};

const DAY = 24 * 60 * 60 * 1000;
const dayName = (date: string, now: Date) => date === southernAfricaToday(now) ? "today"
  : date === southernAfricaToday(new Date(now.getTime() + DAY)) ? "tomorrow" : shortDay(date);
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

/** One that repeats asks again for every date, so it waits until four days before, like the other reminders. */
export function eventInvite(event: HomeInvitation, repeats: boolean, clubId: string, now = new Date()): MemberInvite | null {
  if (!event.can_reply || ["confirmed", "declined", "left"].includes(event.status)) return null;
  if (repeats && !dashboardAttendanceDue(event, now)) return null;
  return {
    id: `${event.instance_id || event.event_id}:${event.invitation_member_id}`,
    title: event.title, when: `${capital(dayName(event.event_date, now))}, ${event.start_time.slice(0, 5)}`,
    detail: [event.club_id !== clubId && event.club_name, event.description?.split("\n")[0]].filter(Boolean).join(". "),
    event,
  };
}

export function tournamentInvite(entry: TournamentInvite, now = new Date()): MemberInvite | null {
  const { champ } = entry;
  const starts = champ?.start_date || null, closesAt = champ?.registration_closes_at;
  if (!champ || entry.confirmed_at || champ.entries_locked || !["invited", "pending", "pending_payment"].includes(entry.status)) return null;
  if (closesAt ? now > new Date(closesAt) : starts && starts < southernAfricaToday(now)) return null;
  const closes = closesAt ? southernAfricaToday(new Date(closesAt)) : null;
  return {
    id: entry.id,
    title: champ.name, detail: "Tournament",
    when: [starts && `Starts ${dayName(starts, now)}`, closes && `Enter by ${dayName(closes, now)}`].filter(Boolean).join(". "),
    tournament: entry,
  };
}
