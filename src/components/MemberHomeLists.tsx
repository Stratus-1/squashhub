import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { eventRow, inDateOrder, openEventRow, southernAfricaToday, tournamentRow, type HomeInvitation, type MemberAgendaItem } from "@/lib/member-pilot";
import type { MemberHomeData } from "@/hooks/use-member-home";

export type HomeRow = MemberAgendaItem & { actions?: ReactNode };

/**
 * The rows of Coming up for you and At the club. The whole row opens its page, so give it buttons only for an
 * answer that is saved from here. Longer lists stay short until the member asks for the rest.
 */
function HomeRows({ rows, limit }: { rows: HomeRow[]; limit: number }) {
  const [all, setAll] = useState(false);
  return <>
    <ul className="member-pilot-agenda">
      {(all ? rows : rows.slice(0, limit)).map((row) => {
        const date = parseISO(`${row.date}T12:00:00`);
        return (
          <li key={row.id}>
            <time dateTime={row.date}>{format(date, "EEE")}<b>{format(date, "d")}</b>{row.date.slice(0, 7) !== southernAfricaToday().slice(0, 7) && format(date, "MMM")}</time>
            <p><Link to={row.to}><strong>{row.title}</strong><span>{row.subtitle}</span></Link></p>
            {row.actions && <div className="member-pilot-answers">{row.actions}</div>}
          </li>
        );
      })}
    </ul>
    {rows.length > limit && (
      <button type="button" className="member-pilot-text-link" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show ${rows.length - limit} more`}</button>
    )}
  </>;
}

export function ComingUp({ rows, data, bookingsEnabled }: { rows: MemberAgendaItem[]; data?: MemberHomeData; bookingsEnabled: boolean }) {
  const league = data?.league;
  const all: HomeRow[] = inDateOrder<HomeRow>([
    ...rows.map((row) => {
      if (!league || !row.id.startsWith("fixture-") || row.date < league.from || row.date > league.to) return row;
      if (league.answer === "available") return { ...row, subtitle: `${row.subtitle}. You can play` };
      const yes = <button type="button" disabled={data.busy} onClick={() => league.save("available")} aria-label={`Yes, I can play ${row.title}`}>{league.answer ? "I can play" : "Yes"}</button>;
      return league.answer
        ? { ...row, subtitle: `${row.subtitle}. You can’t play`, actions: yes }
        : { ...row, subtitle: `${row.subtitle}. Can you play?`, actions: <>{yes}
          <button type="button" disabled={data.busy} onClick={() => league.save("unavailable")} aria-label={`No, I can’t play ${row.title}`}>No</button></> };
    }),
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

/** What the club has on that the member has not said yes to. Give it `key={memberId}`: each member hides their own. */
export function AtTheClub({ data, eventsEnabled, readOnly }: { data: MemberHomeData; eventsEnabled: boolean; /** No joining from here. */ readOnly?: boolean }) {
  const [hidden, setHidden] = useState(() => readHidden(data.memberId));
  const hide = (row: MemberAgendaItem) => (
    <button type="button" aria-label={`Hide ${row.title}`} onClick={() => {
      const next = [...hidden, row.id].slice(-50);
      setHidden(next);
      try { localStorage.setItem(hiddenKey(data.memberId), JSON.stringify(next)); } catch { /* hidden for this visit only */ }
    }}>Hide</button>
  );
  const invited = (event: HomeInvitation): HomeRow => {
    const row = eventRow(event, data.clubId, data.memberId);
    if (event.status === "declined") return { ...row, actions: hide(row) };
    return event.can_reply || readOnly ? { ...row, actions: <>
      <button type="button" className="member-pilot-event-answer" disabled={data.busy || readOnly || !event.can_reply} onClick={() => data.reply(event, "confirmed")} aria-label={`Confirm attendance for ${event.title}`}>Confirm attendance</button>
      <button type="button" disabled={data.busy || readOnly || !event.can_reply} onClick={() => data.reply(event, "declined")} aria-label={`No, I can’t go to ${event.title}`}>No</button>
    </> } : row;
  };
  const rows = inDateOrder<HomeRow>([
    ...data.invitations.filter((event) => event.status !== "confirmed").map(invited),
    ...data.openEvents.map((event) => ({ ...openEventRow(event), actions:
      <button type="button" className="member-pilot-event-answer" disabled={data.busy || readOnly} onClick={() => data.join(event.id)} aria-label={`Join group for ${event.title}`}>Join group</button> })),
    ...data.openTournaments.map((champ) => {
      const row = tournamentRow(champ, southernAfricaToday());
      return { ...row, actions: <><Link to={row.to} aria-label={`Enter ${row.title}`}>Enter</Link>{hide(row)}</> };
    }),
  ]).filter((row) => !hidden.includes(row.id));
  const asks = data.invitations.some((event) => event.can_reply && event.status !== "confirmed" && event.status !== "declined");
  return (
    <section aria-labelledby="member-pilot-at-the-club">
      <h2 id="member-pilot-at-the-club">At the club</h2>
      {readOnly && rows.length > 0 && <p className="member-pilot-soft-line">Only the member being viewed can respond or join a group.</p>}
      {data.failed ? <p className="member-pilot-soft-line" role="alert">Could not load everything at the club. Please try again.</p>
        : asks ? <p className="member-pilot-soft-line">Are you going?</p>
        : rows.length === 0 && !data.loading && <p className="member-pilot-soft-line">Nothing else needs your answer.</p>}
      {rows.length > 0 && <HomeRows rows={rows} limit={3} />}
      {eventsEnabled && <Link className="member-pilot-text-link" to="/events">See all club events</Link>}
    </section>
  );
}
