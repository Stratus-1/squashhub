import { addDays, format, parseISO } from "date-fns";
import { HOME_PLACEHOLDERS, homeHorizon, type MemberAgendaItem } from "@/lib/member-pilot";
import { nextToBook, type ReminderMatch } from "@/lib/tournaments/booking-reminder";
import { isCancelledTournament, isPastTournament, type TournamentLike } from "@/lib/tournaments/lifecycle";
import { tournamentStanding, type EnteredTournament, type MatchInfo } from "@/lib/tournaments/member-agenda";
import { myFixturesHref } from "@/lib/tournaments/my-fixtures";

/** A game someone is scoring now. `score` is the running game, `detail` the court and the games won. */
export type LiveGame = { id: string; champId?: string; tournament?: string; title: string; detail: string; score?: string; to: string };
type OwnGame = { id: string; title: string; detail: string; to: string; row?: MemberAgendaItem };
/** One tournament or league the member plays in. */
export type Competition = { id: string; name: string; to: string; games: OwnGame[]; book?: { title: string; detail: string; match: ReminderMatch }; text?: string; detail?: string; answer?: string; won?: string; live: LiveGame[]; links: { label: string; to: string }[] };

/** What Home has to look up for this: from usePlayingIn. */
export type PlayingInData = {
  /** False until it is known whether the tournaments near their start have a draw. */
  ready: boolean;
  /** For each tournament: whether members can see a draw, and how many people entered. */
  field: Map<string, { drawn: boolean; players: number }>;
  live: LiveGame[];
  /** For each tournament with knockout results of the last day: that day, and who won. */
  winners: Map<string, { name: string; date: string; players: string[] }>;
  /** The club's own number for a league, from the number its games carry. */
  leagues: Map<string, string>;
  /** League games being scored now. */
  liveFixtures: Set<string>;
};

/** The game the member has to book a court for, in words. */
export const bookLine = (match: ReminderMatch, info: MatchInfo | undefined, today: string) => {
  const opponent = info?.get(match.id!)?.opponent, by = match.play_by && day(String(match.play_by).slice(0, 10), today);
  return { opponent, by, title: opponent ? `You vs ${opponent}` : "Your next game", detail: by ? `No court yet. Play it by ${by}` : "No court yet" };
};
const day = (date: string, today: string) => date === today ? "Today" : date === format(addDays(parseISO(today), 1), "yyyy-MM-dd") ? "Tomorrow" : format(parseISO(date), "EEE d MMM");
const wonBy = (names: string[]) => names.length > 4 ? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more` : names.join(", ");
const players = (count: number) => count === 1 ? "1 player has entered" : `${count} players have entered`;

/** A tournament the member was in that ended on this day. */
export type FinishedTournament = { id: string; name: string; date: string };
/** The first day of which the results still show: three days ago. */
export const resultsSince = (today: string) => format(addDays(parseISO(today), -3), "yyyy-MM-dd");
/**
 * The day a tournament ended, while its results still show, or null. One the organiser closed before its end date, or
 * without one, ended with its last game: the day it was closed is not kept.
 */
export function finishedOn(champ: TournamentLike, lastGame: string | undefined, today: string): string | null {
  if (!isPastTournament(champ, today) || isCancelledTournament(champ)) return null;
  const date = champ.end_date && champ.end_date <= today ? champ.end_date : lastGame;
  return date && date >= resultsSince(today) && date <= today ? date : null;
}

/**
 * You're playing in: the tournaments and leagues of this member, from two weeks before (`homeHorizon`) until they are
 * over, and a tournament's results three days longer. `moved` are the rows of Coming up for you that show here instead, so nothing shows twice.
 */
export function playingIn({ rows, fixtures, matches, entered, finished = [], info, memberId, today, data }: {
  rows: MemberAgendaItem[]; fixtures: { id: string; association_id?: string | null; division?: string | null; venue_name?: string | null }[];
  matches: ReminderMatch[]; entered: EnteredTournament[]; finished?: FinishedTournament[]; info?: MatchInfo; memberId: string | null; today: string; data: PlayingInData;
}): { competitions: Competition[]; moved: Set<string> } {
  const horizon = homeHorizon(today), moved = new Set<string>();

  const tournaments = entered.flatMap((champ): (Competition & { first: string })[] => {
    const { played, open, timed, out, playBy } = tournamentStanding(matches, champ, memberId, today);
    const start = champ.start_date || champ.end_date, next = timed[0];
    if (!(start && start <= horizon) && !(next && next.scheduled_date! <= horizon)) return [];
    // Without an end date it lasts until the organiser closes it, and some never do.
    if (!champ.end_date && champ.start_date! <= today && !open.length && !out) return [];
    const { drawn, players: count } = data.field.get(champ.id) || { drawn: true, players: 0 };
    moved.add(`entered-${champ.id}`);
    played.forEach((match) => moved.add(match.id));

    // The next one always shows, also when it is further away.
    const games = timed.filter((match, i) => i === 0 || match.scheduled_date! <= horizon).map((match) => {
      const { opponent, court } = info?.get(match.id) || {};
      return { id: match.id, title: opponent ? `You vs ${opponent}` : "Your next game", detail: [`${day(match.scheduled_date!, today)}, ${String(match.scheduled_time).slice(0, 5)}`, court].filter(Boolean).join(". "), to: myFixturesHref(champ.id) };
    });
    const [toBook] = nextToBook(played, memberId);
    const line = toBook && bookLine(toBook, info, today), book = line && { title: line.title, detail: line.detail, match: toBook };
    const starts = champ.start_date && champ.start_date > today && `Starts ${day(champ.start_date, today)}`, ends = champ.end_date && `Ends ${day(champ.end_date, today)}`;
    const text = games.length || book ? undefined : !drawn ? (count ? players(count) : "No draw yet") : out ? "No more games for you" : open.length ? "Your next game has no time yet" : "No next game for you yet";
    const detail = games.length || book ? undefined : [playBy ? `Play it by ${day(playBy, today)}` : starts || ends, !drawn && count && "No draw yet"].filter(Boolean).join(". ");
    const winners = data.winners.get(champ.id);
    const page = `/club-champs/${champ.id}`, mine = (game: { id: string }) => played.some((match) => match.id === game.id);
    // Your own game first: only the first few show.
    const live = data.live.filter((game) => game.champId === champ.id).sort((a, b) => Number(mine(b)) - Number(mine(a)));
    return [{
      id: champ.id, name: champ.name, to: page, games: games.filter((game) => !live.some((one) => one.id === game.id)), book, text, detail, first: next?.scheduled_date || playBy || (champ.start_date && champ.start_date > today ? champ.start_date : champ.end_date || horizon),
      answer: champ.entry === "pending" ? "Payment pending" : undefined, live,
      won: winners && `Won ${winners.date === today ? "today" : "yesterday"}: ${wonBy(winners.players)}`,
      links: drawn ? [{ label: "Fixtures", to: `/tournaments?champ=${champ.id}` }, { label: "Log", to: page }] : [{ label: "See who entered", to: page }],
    }];
  });

  // One for each league: the games Home already lists, so the same two weeks.
  const leagues = new Map<string, Competition & { first: string }>();
  for (const row of rows) {
    const fixture = row.id.startsWith("fixture-") && fixtures.find((game) => row.id === `fixture-${game.id}`);
    if (!fixture) continue;
    moved.add(row.id);
    const id = `league-${fixture.association_id}-${fixture.division}`, league = data.leagues.get(fixture.association_id || "");
    const page = (tab: string) => `/league-games?tab=${tab}${league ? `&assoc=${league}` : ""}`;
    if (!leagues.has(id)) leagues.set(id, {
      id, name: fixture.division ? `League, ${fixture.division}` : "League", to: page("fixtures"), games: [], live: [], first: row.date,
      links: [{ label: "Fixtures", to: page("fixtures") }, { label: "Log", to: page("standings") }],
    });
    const here = leagues.get(id)!;
    if (data.liveFixtures.has(fixture.id)) here.live.push({ id: fixture.id, title: row.title, detail: "Follow the scores", to: row.to });
    else here.games.push({ id: row.id, title: row.title, detail: `${day(row.date, today)}, ${row.time || HOME_PLACEHOLDERS.gameTime}. ${fixture.venue_name || HOME_PLACEHOLDERS.gameVenue}`, to: row.to, row });
  }

  // Last: what is still to be played matters more.
  const over = finished.map((champ): Competition => ({
    id: champ.id, name: champ.name, to: `/club-champs/${champ.id}`, games: [], live: [],
    text: champ.date === today ? "Ended today" : `Ended ${day(champ.date, today)}`, links: [{ label: "See the results", to: `/club-champs/${champ.id}` }],
  }));
  return { competitions: [...[...tournaments, ...leagues.values()].sort((a, b) => a.first.localeCompare(b.first)), ...over], moved };
}

/** For At the club: one line for each tournament with live games or new results that does not show in You're playing in. */
export function tournamentNews({ live, winners }: Pick<PlayingInData, "live" | "winners">, competitions: Competition[], today: string): MemberAgendaItem[] {
  const shown = (id?: string) => competitions.some((competition) => competition.id === id);
  const others = live.filter((game) => !shown(game.champId));
  const results = [...winners].filter(([id]) => !shown(id) && !others.some((game) => game.champId === id));
  return [...results.map(([id, { name, date, players }]) => ({ id: `won-${id}-${date}`, date, title: name, subtitle: `Won: ${wonBy(players)}`, to: `/club-champs/${id}` })), ...[...new Set(others.map((game) => game.champId))].map((id) => {
    const games = others.filter((game) => game.champId === id);
    return { id: `live-${id}`, date: today, title: games[0].tournament || "Tournament", subtitle: games.length === 1 ? "1 game live now" : `${games.length} games live now`, to: `/tournaments?champ=${id}` };
  })];
}
