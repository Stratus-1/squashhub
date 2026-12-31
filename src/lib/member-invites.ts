import { dashboardAttendanceDue } from "@/lib/events/dashboard-visibility";
import type { LinkedMember } from "@/contexts/MemberContext";
import type { LeagueWeek } from "@/hooks/use-league-week-availability";
import type { LeagueStatus } from "@/lib/leagues/league-status";
import type { LightShare } from "@/hooks/use-light-share";
import { inviteePath } from "@/lib/tournaments/invite-link";
import { NOT_ANSWERED, shortDay, southernAfricaToday, type HomeInvitation, type MemberAgendaItem } from "@/lib/member-pilot";

export type TournamentInvite = {
  id: string; champ_id: string; status: string; confirmed_at: string | null; invite_token: string | null;
  champ: { name: string; start_date: string | null; entries_locked: boolean | null; registration_closes_at: string | null; match_type?: string | null; partner_mode?: string | null; league_match_types?: unknown } | null;
};

/** Something the member has not answered: an invitation, or whether they can play league. */
export type MemberInvite = {
  id: string;
  title: string; when: string; detail: string;
  event?: HomeInvitation; tournament?: TournamentInvite; league?: LeagueWeek;
  /** The once-a-year interest question, saved by set_league_interest. */
  annualLeague?: { season: number };
  /** To pay half of the lights of a game someone else booked. `always`: they ticked it for every game with this player. */
  lights?: LightShare; always?: boolean;
  /** The member tapped to change their answer. */
  again?: boolean;
  /** Whose question it is. */
  memberId?: string;
  /** Their name, when more than one person uses this login. */
  who?: string;
};

/**
 * Who on this login is asked, the selected person first. The server takes no answer for someone with a login of their own, and an
 * administrator who is looking at another member answers for nobody. Two profiles of one person are asked once.
 */
export function peopleToAsk(linked: Pick<LinkedMember, "id" | "name" | "user_id" | "person_id">[], selectedId?: string, userId?: string): { id: string; who?: string }[] {
  if (!userId || !linked.some((member) => member.id === selectedId)) return [];
  const people = linked.filter((member) => member.user_id === userId)
    .sort((a, b) => Number(b.id === selectedId) - Number(a.id === selectedId))
    .filter((member, i, all) => !member.person_id || all.findIndex((other) => other.person_id === member.person_id) === i);
  const first = (name?: string | null) => name?.trim().split(/\s+/)[0] || "Family member";
  return people.map(({ id, name }) => ({
    id, who: people.length < 2 ? undefined : people.filter((other) => first(other.name) === first(name)).length > 1 ? name?.trim() || first(name) : first(name),
  }));
}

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

export const tournamentEntryPath = (entry: TournamentInvite) => entry.invite_token ? inviteePath(entry.invite_token) : `/club-champs/${entry.champ_id}`;

/** The same invitation in At the club, so it can be found again after Answer later. */
export function tournamentInviteRow(entry: TournamentInvite, now = new Date()): MemberAgendaItem {
  const open = tournamentInvite(entry, now), today = southernAfricaToday(now), starts = entry.champ?.start_date, closesAt = entry.champ?.registration_closes_at;
  return {
    id: `invited-${entry.id}`, date: starts && starts > today ? starts : today, title: entry.champ?.name || "Tournament",
    subtitle: ["Tournament", !open ? "Entries have closed" : closesAt && `Enter by ${shortDay(closesAt)}`].filter(Boolean).join(". "),
    answer: open ? NOT_ANSWERED : undefined, to: tournamentEntryPath(entry),
  };
}

export function annualLeagueInvite(status: LeagueStatus): MemberInvite | null {
  if (!status.interest_confirmation_due) return null;
  const season = status.interest_season;
  return {
    id: `annual-league:${season}`,
    title: `Would you like to play league in ${season}?`,
    when: `League season ${season}`,
    detail: "This only records your interest. It does not place you in a team, change your league number or charge a fee. You can change it later on your Profile.",
    annualLeague: { season },
  };
}

/** Played, not answered and no lights charged: nothing to share, or not yet. Once they are charged the question comes back. */
export const nothingToShare = (ask: LightShare) => ask.over && !ask.charged && ask.state === "asked";
/** What the other player is asked. They pay nothing until they say yes. */
export const lightShareCost = (ask: LightShare, money: (amount: number) => string) => ask.short
  ? `${ask.charged ? `${ask.booker || "The other player"} paid for all the lights. Your half is` : "Your half is about"} ${money(ask.half)}, but ${ask.short_by ? `you are ${money(ask.short_by)} short` : "you don’t have enough credit for it"}. Top up first, then say yes${ask.charged ? ` by ${shortDay(ask.last_day)}` : ""}.${ask.charged ? "" : ` Until then ${ask.booker || "the other player"} pays.`}`
  : ask.charged
  ? `${ask.booker || "The other player"} paid for all the lights. Your half is ${money(ask.half)}. You can answer until ${shortDay(ask.last_day)}.`
  : `Your half is about ${money(ask.half)}. You pay nothing unless you say yes.`;
/** After a no, without the credit for a yes. */
export const laterWithCredit = "You can still change that once you have enough credit.";

export const lightShareInvite = (ask: LightShare, money: (amount: number) => string, now = new Date()): MemberInvite => ({
  id: `lights:${ask.booking_id}`, lights: ask, title: `Pay half of the lights${ask.booker ? ` with ${ask.booker}` : ""}?`,
  when: [`${capital(dayName(ask.date, now))}, ${ask.start_time}`, ask.court].filter(Boolean).join(", "), detail: lightShareCost(ask, money),
});

export const leagueWeekName = (week: LeagueWeek) => week.current ? "League this week" : "League next week";
export const leagueWeekDays = (week: LeagueWeek) => `${shortDay(week.from)} to ${shortDay(week.to)}`;
export const leagueAnswer = (week: LeagueWeek) => week.answer === "available" ? "You can play" : week.answer === "unavailable" ? "You can’t play" : NOT_ANSWERED;

/** One question for the whole week, as the captains plan it. */
export function leagueInvite(week: LeagueWeek, games: MemberAgendaItem[]): MemberInvite {
  const own = games.filter((game) => game.date >= week.from && game.date <= week.to);
  return {
    id: `league:${week.from}`, league: week, title: `${leagueWeekName(week)}: can you play?`, when: leagueWeekDays(week),
    detail: [own.map((game) => `${game.title}, ${shortDay(game.date)}`).join(". ") || "Your captain needs to know who can play", week.answer && `Answer so far: ${week.answer === "available" ? "can play" : "can’t play"}`].filter(Boolean).join(". "),
  };
}
