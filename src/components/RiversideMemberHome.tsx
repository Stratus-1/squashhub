import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { ChevronRight } from "lucide-react";
import { MemberCourtStage } from "@/components/MemberCourtStage";
import { AvailableToSpendCard } from "@/components/dashboard/AvailableToSpendCard";
import { memberAgenda } from "@/lib/member-pilot";
import { matchesNeedingBooking, type ReminderMatch } from "@/lib/tournaments/booking-reminder";
import { isMatchTerminal, isParticipant, isUnscheduled } from "@/lib/tournaments/self-schedule";

export function RiversideMemberHome({
  club, clubId, memberId, bookingsEnabled, eventsEnabled = true, barEnabled, bookings, fixtures, tournamentMatches = [], notices, deviceControls, accountSlot, courtSlot, eventsSlot,
}: {
  club: any;
  clubId: string;
  memberId: string | null;
  bookingsEnabled: boolean;
  eventsEnabled?: boolean;
  barEnabled?: boolean;
  bookings: any[];
  fixtures: any[];
  tournamentMatches?: ReminderMatch[];
  notices?: ReactNode;
  deviceControls?: ReactNode;
  accountSlot?: ReactNode;
  courtSlot?: ReactNode;
  eventsSlot?: ReactNode;
}) {
  const agenda = memberAgenda(bookings, []);
  const games = memberAgenda([], fixtures.filter((fixture) => !fixture.isTournament), fixtures.length);
  const needCourt = matchesNeedingBooking(tournamentMatches, memberId);
  const scheduledGames = tournamentMatches.filter((match) => isParticipant(match, memberId) && !isMatchTerminal(match) && !isUnscheduled(match) && String(match.scheduled_date) >= format(new Date(), "yyyy-MM-dd"));
  const beforeCourts = <>
    {notices && <div className="member-pilot-notices">{notices}</div>}
    {(needCourt.length > 0 || scheduledGames.length > 0 || games.length > 0) && <section className="member-pilot-game-actions" aria-label="Upcoming game actions">
      <h2>Coming up</h2>
      <ul>
        {needCourt.map((match) => <li key={match.id}>
          <p><strong>Tournament game · court booking needed</strong><span>{match.play_by ? `Play by ${format(parseISO(String(match.play_by)), "EEE d MMM")}` : "Please arrange your court booking"}</span></p>
          <Link className="member-pilot-button primary" to={match.champ_id ? `/club-champs/${match.champ_id}` : "/tournaments"}>Book a court</Link>
        </li>)}
        {scheduledGames.map((match) => <li key={match.id}>
          <time dateTime={String(match.scheduled_date)}>{format(parseISO(String(match.scheduled_date)), "EEE")}<b>{format(parseISO(String(match.scheduled_date)), "d")}</b></time>
          <p><strong>Tournament game</strong><span>{String(match.scheduled_time).slice(0, 5)} · Court booking arranged</span></p>
          <Link className="member-pilot-button secondary" to={match.champ_id ? `/club-champs/${match.champ_id}` : "/tournaments"}>Open</Link>
        </li>)}
        {games.map((game) => <li key={game.id}>
          <time dateTime={game.date}>{format(parseISO(game.date), "EEE")}<b>{format(parseISO(game.date), "d")}</b></time>
          <p><strong>{game.title}</strong><span>{game.subtitle}</span></p>
          <Link className="member-pilot-button secondary" to={game.to}>{game.action}</Link>
        </li>)}
      </ul>
    </section>}
    {deviceControls && <div className="member-pilot-device-controls">{deviceControls}</div>}
  </>;
  return (
    <div className="member-pilot-home-content">
      {bookingsEnabled ? (courtSlot ? <>{beforeCourts}{courtSlot}</> : <MemberCourtStage club={club} clubId={clubId} beforeCourts={beforeCourts} />) : beforeCourts}

      <div className="member-pilot-below">
        {eventsEnabled && eventsSlot && <div className="member-pilot-events">{eventsSlot}</div>}
        <div className="member-pilot-two-up">
          <section aria-labelledby="member-pilot-coming-up">
            <h2 id="member-pilot-coming-up">Coming up</h2>
            {agenda.length > 0 ? (
              <ul className="member-pilot-agenda">
                {agenda.map((item) => {
                  const date = parseISO(`${item.date}T12:00:00`);
                  return (
                    <li key={item.id}>
                      <time dateTime={item.date}>{format(date, "EEE")}<b>{format(date, "d")}</b></time>
                      <p><strong>{item.title}</strong><span>{item.subtitle}</span></p>
                      <Link className="member-pilot-small-button" to={item.to}>{item.action}</Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="member-pilot-empty-light">No upcoming bookings or league games.</p>
            )}
            {eventsEnabled && <Link className="member-pilot-text-link" to="/events">See club events <ChevronRight /></Link>}
          </section>

          <section aria-labelledby="member-pilot-account">
            <h2 id="member-pilot-account">Account</h2>
            {accountSlot ?? <AvailableToSpendCard clubId={clubId} memberId={memberId} club={club} />}
            <ul className="member-pilot-account-links">
              <li><Link to="/my-account">Membership &amp; statement<span>View account <ChevronRight /></span></Link></li>
              <li><Link to="/my-account">Top up credit<span>Pay by card or EFT <ChevronRight /></span></Link></li>
              {(barEnabled ?? club?.honesty_bar_enabled) && <li><Link to="/honesty-bar">Bar / POS<span>Open your tab <ChevronRight /></span></Link></li>}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
