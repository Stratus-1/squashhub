import { Fragment, useEffect, useReducer, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { format } from "date-fns";
import { MemberCourtStage } from "@/components/MemberCourtStage";
import { HomeNotice, MemberHomeNotices, MoreHomeNotices } from "@/components/MemberHomeNotices";
import { CustomizeHome, homeSections, type HomeSection, simpleCourts } from "@/components/MemberHomeOrder";
import { FamilyQuestions } from "@/components/FamilyQuestions";
import { MemberInvitePopup } from "@/components/MemberInvitePopup";
import { MemberHomeAccount } from "@/components/MemberHomeAccount";
import { PlayingCardPlace } from "@/components/PlayingCard";
import { EntryToFinish, useEntryToFinish } from "@/components/EntryToFinish";
import { AtTheClub, ComingUp, EntryRows } from "@/components/MemberHomeLists";
import { PlayingIn } from "@/components/MemberHomePlaying";
import { useMemberAccessGate } from "@/hooks/use-member-access-gate";
import { useMemberHome, type MemberHomeData } from "@/hooks/use-member-home";
import { askLeague } from "@/hooks/use-member-invites";
import { usePlayingIn } from "@/hooks/use-playing-in";
import { useAuth } from "@/contexts/AuthContext";
import { useAppOpening } from "@/lib/app-opening";
import { peopleToAsk } from "@/lib/member-invites";
import { useMemberContext } from "@/contexts/MemberContext";
import { EMPTY_PREFS, type MenuPrefs } from "@/lib/menu-order";
import { homeHorizon, memberAgenda, southernAfricaMinutes, southernAfricaToday } from "@/lib/member-pilot";
import { toMin } from "@/lib/peak-hours";
import { ScheduleMatchDialog } from "@/components/tournaments/ScheduleMatchDialog";
import { remindToBook, type ReminderMatch } from "@/lib/tournaments/booking-reminder";
import { isCourtOf, tournamentAgenda, withUnfinished } from "@/lib/tournaments/member-agenda";
import { bookLine, playingIn, tournamentNews } from "@/lib/playing-in";

/**
 * The member Home. Phone first: the rules for the first screen are in MemberHomeNotices.tsx and, for the layout,
 * above `.member-pilot-stage` for `.member-pilot-home` in index.css. Read both before changing what shows here.
 */
export function RiversideMemberHome({
  club, clubId, memberId, bookingsEnabled, eventsEnabled = true, tournamentsEnabled = false, barEnabled, bookings, fixtures, tournamentMatches = [], data, notices, moreNotices, accountSlot, courtSlot, order = EMPTY_PREFS, onOrder,
}: {
  club: any;
  clubId: string;
  memberId: string | null;
  bookingsEnabled: boolean;
  eventsEnabled?: boolean;
  tournamentsEnabled?: boolean;
  barEnabled?: boolean;
  bookings: any[];
  fixtures: any[];
  tournamentMatches?: ReminderMatch[];
  /** From useMemberHome: partner bookings, events, tournaments and league weeks. */
  data?: MemberHomeData;
  /** What the member needs to know now, each as a <HomeNotice>: at most two show above the courts. */
  notices?: ReactNode;
  /** Everything else that asks for something: below the courts. */
  moreNotices?: ReactNode;
  accountSlot?: ReactNode;
  /** Replaces the courts in tests and previews. */
  courtSlot?: (beforeCourts: ReactNode) => ReactNode;
  /** The order of the parts, and what is hidden: the member's own choice. */
  order?: MenuPrefs;
  onOrder?: (order: MenuPrefs) => Promise<unknown>;
}) {
  const [booking, setBooking] = useState<ReminderMatch | null>(null);
  const today = southernAfricaToday();
  const needCourt = remindToBook(tournamentMatches, memberId, today);
  const tournaments = tournamentAgenda({ matches: tournamentMatches, entered: data?.enteredTournaments || [], info: data?.matchInfo, memberId, today });
  // Checked here and not only when they load: Home stays open for hours. An end of 00:00 is midnight.
  const over = (booking: { date?: string; end_time?: string }) => booking.date! < today || (booking.date === today && (toMin(booking.end_time!) || 24 * 60) <= southernAfricaMinutes());
  const agenda = [
    ...memberAgenda([...bookings, ...(data?.partnerBookings || [])].filter((booking) => !over(booking) && !isCourtOf(tournaments.shown, booking)),
      fixtures.filter((fixture) => !fixture.isTournament && fixture.fixture_date >= today && fixture.fixture_date <= homeHorizon(today))),
    ...tournaments.rows,
  ];
  const beforeCourts = <>
    <PlayingCardPlace />
    {notices}
    {needCourt.length > 0 && <section aria-label="Upcoming game actions">
      {needCourt.map((match) => {
        const { title, by } = bookLine(match, data?.matchInfo, today);
        const cup = needCourt.length > 1 && data?.matchInfo?.get(match.id!)?.tournament; // a bar for each tournament: say which
        return (
          <HomeNotice key={match.id} id={`court-needed:${match.id}:${match.play_by ?? ""}`} priority={4} title={title} detail={cup ? `${by ? `By ${by}` : "No court yet"}, ${cup}` : by ? `Tournament, by ${by}` : "Tournament, no court yet"}>
            {!data?.lookOnly && <button type="button" className="is-yes" onClick={() => setBooking(match)}>Book a court</button>}
          </HomeNotice>
        );
      })}
    </section>}
  </>;
  // Can always be moved or hidden, also when the member plays in nothing now. Hidden, its games go back to Coming up for you.
  const offered: HomeSection[] = [...(bookingsEnabled ? ["courts" as const] : []), ...(data?.playing ? ["playing" as const] : []), "agenda", ...(data && (eventsEnabled || tournamentsEnabled) ? ["club" as const] : []), "account"];
  const { competitions, moved } = data?.playing && homeSections(offered, order).shown.includes("playing")
    ? playingIn({ rows: agenda, fixtures, matches: tournamentMatches, entered: data.playing.ready ? data.enteredTournaments : [], finished: data.finishedTournaments, info: data.matchInfo, memberId, today, data: data.playing })
    : { competitions: [], moved: new Set<string>() };
  // Still loading: wait with tournament games, so that they don't jump from one part to the other.
  if (data?.playing && (data.loading || !data.playing.ready)) tournaments.rows.forEach((row) => moved.add(row.id));
  // Accepted, but the entry fee or the partner is still open: on the tournament's own line, wherever that shows.
  const waiting = !data || data.loading || (data.playing && !data.playing.ready);
  const unfinished = waiting ? [] : (data.unfinishedEntries || []).filter((entry) => !competitions.some((competition) => competition.id === entry.champId));
  const comingUp = withUnfinished(agenda, unfinished, today);
  const [entryOpen, openEntry] = useEntryToFinish(), onEntry = data?.lookOnly ? undefined : openEntry;
  const news = data?.playing?.ready ? tournamentNews(data.playing, competitions, today) : [];
  const available = offered.filter((id) => id !== "playing" || competitions.length > 0);
  const { shown } = homeSections(available, order);
  const courts = (before: ReactNode) => courtSlot ? courtSlot(before) :
    // A new day starts the courts again at today.
    <MemberCourtStage key={format(new Date(), "yyyy-MM-dd")} club={club} clubId={clubId} beforeCourts={before} memberId={memberId} simple={simpleCourts(order)} />;
  const part = (id: HomeSection) => <Fragment key={id}>
    {id === "playing" && data && <PlayingIn competitions={competitions} data={data} onEntry={onEntry} onBook={data.lookOnly ? undefined : setBooking} />}
    {id === "agenda" && <ComingUp rows={comingUp} moved={moved} data={data} bookingsEnabled={bookingsEnabled} onEntry={onEntry} />}
    {id === "club" && data && <AtTheClub key={memberId} data={data} news={news} eventsEnabled={eventsEnabled} />}
    {id === "account" && <section aria-labelledby="member-pilot-account">
      <h2 id="member-pilot-account">Account</h2>
      {accountSlot ?? <MemberHomeAccount clubId={clubId} memberId={memberId} club={club} barEnabled={barEnabled ?? !!club?.honesty_bar_enabled} />}
    </section>}
  </Fragment>;
  // The courts fill the width in their own colour, so they split the other parts in two. The notices always come first.
  const at = shown.indexOf("courts");
  const above = shown.slice(0, Math.max(at, 0)), below = shown.slice(at + 1);
  const more = <>
    <MoreHomeNotices />
    {!shown.includes("agenda") && unfinished.length > 0 && <EntryRows rows={comingUp.filter((row) => row.entry)} onEntry={onEntry} />}
    {moreNotices && <div className="member-pilot-notices">{moreNotices}</div>}
  </>;
  return (
    <MemberHomeNotices key={memberId} memberId={memberId}>
    <div className="member-pilot-home-content">
      {createPortal(<div className="member-pilot-top-edge" aria-hidden />, document.body)}
      {at === 0 ? courts(beforeCourts) : <div className="member-pilot-stage"><div className="member-pilot-stage-inner">{beforeCourts}</div></div>}
      {at > 0 && <>
        <div className="member-pilot-below">
          {more}
          <div className="member-pilot-parts">{above.map(part)}</div>
        </div>
        {courts(null)}
      </>}

      <div className="member-pilot-below">
        {at <= 0 && more}
        <div className="member-pilot-parts">
          {below.map(part)}
          {onOrder && <CustomizeHome available={offered} prefs={order} onSave={onOrder} />}
        </div>
      </div>
    </div>
    {booking?.id && <ScheduleMatchDialog open onOpenChange={() => setBooking(null)} clubId={clubId} match={{ ...booking, id: booking.id }} opponentName={bookLine(booking, data?.matchInfo, today).opponent} durationMinutes={booking.duration ?? undefined} />}
    {!!data?.unfinishedEntries?.length && !data.lookOnly && <EntryToFinish entries={data.unfinishedEntries} open={entryOpen} onOpen={openEntry} />}
    </MemberHomeNotices>
  );
}

/** The member Home with its lists loaded. Only this club's design renders it, so no other club sends these requests. */
export function RiversideMemberHomeLive({ leaguesEnabled, answersEnabled, ...home }: Omit<Parameters<typeof RiversideMemberHome>[0], "data"> & {
  leaguesEnabled: boolean;
  /** False while a membership waits for approval. */
  answersEnabled: boolean;
}) {
  // An installed app is seldom loaded again, so Home looks at the clock itself: every minute, and when the app is opened again.
  useAppOpening();
  const [, lookAgain] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    const timer = setInterval(lookAgain, 60_000);
    return () => clearInterval(timer);
  }, []);
  const data = useMemberHome({
    clubId: home.clubId, memberId: home.memberId, matches: home.tournamentMatches || [],
    events: answersEnabled && home.eventsEnabled !== false, tournaments: answersEnabled && !!home.tournamentsEnabled, leagues: answersEnabled && leaguesEnabled,
  });
  const tournamentsOn = answersEnabled && !!home.tournamentsEnabled, leaguesOn = answersEnabled && leaguesEnabled;
  const playing = usePlayingIn({ clubId: home.clubId, entered: data.enteredTournaments || [], tournaments: data.clubTournaments || [], matches: home.tournamentMatches || [], fixtures: leaguesOn ? home.fixtures : [] });
  const gate = useMemberAccessGate();
  const leagueBlocked = gate.suspended && gate.blocks.includes("league");
  // Only your own invitations and your family's: an administrator looking at someone's Home can't answer for them.
  const { user } = useAuth();
  const { linkedMembers } = useMemberContext();
  const family = linkedMembers.some((member) => member.id === home.memberId);
  const mine = answersEnabled && peopleToAsk(linkedMembers, home.memberId ?? undefined, user?.id)[0]?.id === home.memberId;
  return <>
    {/* The order is yours, for your family's Home too, but not for a member you look at as an administrator. */}
    <RiversideMemberHome {...home} data={{ ...data, playing: tournamentsOn || leaguesOn ? playing : undefined, lookOnly: !mine, askLeague: mine && !leagueBlocked ? (from) => askLeague(home.memberId, from) : undefined }} order={family ? home.order : undefined} onOrder={family ? home.onOrder : undefined} />
    <FamilyQuestions>{({ due, answer, later }) => <MemberInvitePopup key={home.memberId} due={due} onAnswer={answer} onLater={later} />}</FamilyQuestions>
  </>;
}
