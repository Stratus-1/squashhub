import { useState } from "react";
import { Link } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { leagueAnswer, leagueWeekDays, leagueWeekName, tournamentInviteRow } from "@/lib/member-invites";
import { eventRow, inDateOrder, openEventRow, southernAfricaToday, tournamentRow, type MemberAgendaItem } from "@/lib/member-pilot";
import type { UnfinishedEntry } from "@/lib/tournaments/member-agenda";
import type { LeagueWeek } from "@/hooks/use-league-week-availability";
import type { MemberHomeData } from "@/hooks/use-member-home";

export type HomeRow = MemberAgendaItem & { onOpen?: () => void; onHide?: () => void; /** The word on its button, which does the same as a tap on the row. Such a row always shows, also in a long list. */ action?: string };

/**
 * The rows of Coming up for you and At the club. They only inform: what is on, and what the member answered. Every
 * question is asked in MemberInvitePopup, so never give a row a yes or a no. A tap opens the page, or for league the
 * question, where the answer can be changed, and for an entry that is not finished the window to pay or withdraw; Hide is for what needs no answer. Longer lists stay short until the member asks for the rest.
 */
function HomeRows({ rows, limit }: { rows: HomeRow[]; limit: number }) {
  const [all, setAll] = useState(false);
  const short = rows.filter((row, i) => i < limit || row.action);
  return <>
    <ul className="member-pilot-agenda">
      {(all ? rows : short).map((row) => {
        const date = parseISO(`${row.date}T12:00:00`), text = <><strong>{row.title}</strong><span>{row.subtitle}{row.answer && <>. <b>{row.answer}</b></>}</span></>;
        return (
          <li key={row.id}>
            <time dateTime={row.date}>{format(date, "EEE")}<b>{format(date, "d")}</b>{row.date.slice(0, 7) !== southernAfricaToday().slice(0, 7) && format(date, "MMM")}</time>
            <p>{row.onOpen ? <button type="button" onClick={row.onOpen}>{text}</button> : <Link to={row.to}>{text}</Link>}</p>
            {row.action && <button type="button" className="member-pilot-hide" aria-label={`${row.action}: ${row.title}`} onClick={row.onOpen}>{row.action}</button>}
            {row.onHide && <button type="button" className="member-pilot-hide" aria-label={`Hide ${row.title}`} onClick={row.onHide}>Hide</button>}
          </li>
        );
      })}
    </ul>
    {rows.length > short.length && (
      <button type="button" className="member-pilot-text-link" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show ${rows.length - short.length} more`}</button>
    )}
  </>;
}

const leagueWeeks = (data?: MemberHomeData) => (data?.league.weeks || []).filter((week) => week.asked || week.answer);
const weekOf = (row: MemberAgendaItem, data?: MemberHomeData) => row.id.startsWith("fixture-") ? leagueWeeks(data).find((week) => row.date >= week.from && row.date <= week.to) : undefined;
const ask = (week: LeagueWeek, data?: MemberHomeData) => week.asked && data?.askLeague ? () => data.askLeague!(week.from) : undefined;
/** A league game with the member's answer for its week. */
export function answeredRow(row: MemberAgendaItem, data?: MemberHomeData): HomeRow {
  const week = weekOf(row, data);
  // No page can change this answer for every player and week. Once picked and answered, the game itself matters more.
  return week ? { ...row, answer: leagueAnswer(week), onOpen: row.picked && week.answer ? undefined : ask(week, data) } : row;
}

type AgendaRow = MemberAgendaItem & { entry?: UnfinishedEntry };
const entryRow = (row: AgendaRow, onEntry?: (id: string) => void): HomeRow => row.entry && onEntry ? { ...row, action: row.entry.action, onOpen: () => onEntry(row.entry!.id) } : row;

/** Only the entries that are not finished, for who took Coming up for you off their Home: what still has to be paid is never hidden. */
export const EntryRows = ({ rows, onEntry }: { rows: AgendaRow[]; onEntry?: (id: string) => void }) => <HomeRows rows={rows.map((row) => entryRow(row, onEntry))} limit={5} />;

/** `moved` are the rows that show in You're playing in instead. */
export function ComingUp({ rows, moved, data, bookingsEnabled, onEntry }: { rows: AgendaRow[]; moved?: Set<string>; data?: MemberHomeData; bookingsEnabled: boolean; onEntry?: (id: string) => void }) {
  const today = southernAfricaToday();
  const all: HomeRow[] = inDateOrder<HomeRow>([
    ...rows.filter((row) => !moved?.has(row.id)).map((row) => entryRow(answeredRow(row, data), onEntry)),
    // Asked without a game of their own, such as a reserve.
    ...leagueWeeks(data).filter((week) => week.asked && !rows.some((row) => weekOf(row, data) === week)).map((week) => ({
      id: `league-${week.from}`, date: week.from > today ? week.from : today, title: leagueWeekName(week), subtitle: leagueWeekDays(week), answer: leagueAnswer(week), to: "/league-games", onOpen: ask(week, data),
    })),
    ...(data?.invitations || []).filter((event) => event.status === "confirmed").map((event) => eventRow(event, data!.clubId, data!.memberId)),
  ]);
  return (
    <section aria-labelledby="member-pilot-coming-up">
      <h2 id="member-pilot-coming-up">Coming up for you</h2>
      {all.length > 0 ? <HomeRows rows={all} limit={5} /> : !data?.loading && (
        <div className="member-pilot-nothing-on">
          <p>Nothing in the next 2 weeks.</p>
          {bookingsEnabled && <Link className="member-pilot-small-button" to="/bookings">Book a court</Link>}
        </div>
      )}
    </section>
  );
}

const hiddenKey = (memberId: string | null) => `member-home-club-hidden:${memberId || "me"}`;
const readHidden = (memberId: string | null): string[] => {
  try { return JSON.parse(localStorage.getItem(hiddenKey(memberId)) || "[]"); } catch { return []; }
};

/**
 * What the club has on that the member has not said yes to, and `news`: live games and new results of tournaments that don't show in
 * You're playing in. Give it `key={memberId}`: each member hides their own.
 */
export function AtTheClub({ data, news = [], eventsEnabled }: { data: MemberHomeData; news?: MemberAgendaItem[]; eventsEnabled: boolean }) {
  const [hidden, setHidden] = useState(() => readHidden(data.memberId));
  const canHide = (row: MemberAgendaItem): HomeRow => ({ ...row, onHide: () => {
    const next = [...hidden, row.id].slice(-50);
    setHidden(next);
    try { localStorage.setItem(hiddenKey(data.memberId), JSON.stringify(next)); } catch { /* hidden for this visit only */ }
  } });
  const rows = inDateOrder<HomeRow>([
    ...news.map(canHide),
    ...data.invitations.filter((event) => event.status !== "confirmed").map((event) => {
      const row = eventRow(event, data.clubId, data.memberId);
      return event.status === "declined" ? canHide(row) : row;
    }),
    ...data.invitedTournaments.map((entry) => tournamentInviteRow(entry)),
    ...data.openEvents.map((event) => canHide(openEventRow(event))),
    ...data.openTournaments.map((champ) => canHide(tournamentRow(champ, southernAfricaToday()))),
  ]).filter((row) => !hidden.includes(row.id));
  return (
    <section aria-labelledby="member-pilot-at-the-club">
      <h2 id="member-pilot-at-the-club">At the club</h2>
      {data.failed ? <p className="member-pilot-soft-line" role="alert">Could not load everything at the club. Please try again.</p>
        : rows.length === 0 && !data.loading && <p className="member-pilot-soft-line">Nothing else to show here.</p>}
      {rows.length > 0 && <HomeRows rows={rows} limit={3} />}
      {eventsEnabled && <Link className="member-pilot-text-link" to="/events">See all club events</Link>}
    </section>
  );
}
