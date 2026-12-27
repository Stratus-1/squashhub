import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { MemberCourtStage } from "@/components/MemberCourtStage";
import { HomeNotice, MemberHomeNotices, MoreHomeNotices } from "@/components/MemberHomeNotices";
import { MemberInvitePopup } from "@/components/MemberInvitePopup";
import { MemberHomeAccount } from "@/components/MemberHomeAccount";
import { AtTheClub, ComingUp } from "@/components/MemberHomeLists";
import { useMemberAccessGate } from "@/hooks/use-member-access-gate";
import { useMemberHome, type MemberHomeData } from "@/hooks/use-member-home";
import { useMemberInvites } from "@/hooks/use-member-invites";
import { useMemberContext } from "@/contexts/MemberContext";
import { inDateOrder, memberAgenda, southernAfricaToday } from "@/lib/member-pilot";
import { matchesNeedingBooking, type ReminderMatch } from "@/lib/tournaments/booking-reminder";
import { isMatchTerminal, isParticipant, isUnscheduled } from "@/lib/tournaments/self-schedule";

/**
 * The member Home. Phone first: the rules for the first screen are in MemberHomeNotices.tsx and, for the layout,
 * above `.member-pilot-stage` for `.member-pilot-home` in index.css. Read both before changing what shows here.
 */
export function RiversideMemberHome({
  club, clubId, memberId, bookingsEnabled, eventsEnabled = true, tournamentsEnabled = false, barEnabled, bookings, fixtures, tournamentMatches = [], data, notices, moreNotices, accountSlot, courtSlot,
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
}) {
  const needCourt = matchesNeedingBooking(tournamentMatches, memberId);
  const games = inDateOrder([
    ...memberAgenda([], fixtures.filter((fixture) => !fixture.isTournament)),
    ...tournamentMatches.filter((match) => isParticipant(match, memberId) && !isMatchTerminal(match) && !isUnscheduled(match) && String(match.scheduled_date) >= southernAfricaToday()).map((match) => {
      const time = String(match.scheduled_time).slice(0, 5);
      const { opponent, tournament, court } = data?.matchInfo?.get(match.id) || {};
      return {
        id: match.id, date: String(match.scheduled_date), time, title: opponent ? `Tournament game vs ${opponent}` : "Tournament game",
        subtitle: [time, tournament, court || "Court booking arranged"].filter(Boolean).join(". "), to: match.champ_id ? `/club-champs/${match.champ_id}` : "/tournaments",
      };
    }),
  ]);
  const beforeCourts = <>
    {notices}
    {needCourt.length > 0 && <section aria-label="Upcoming game actions">
      {needCourt.map((match) => (
        <HomeNotice key={match.id} id={`court-needed:${match.id}:${match.play_by ?? ""}`} priority={4} title="Tournament game · court booking needed"
          detail={match.play_by ? `Play by ${format(parseISO(String(match.play_by)), "EEE d MMM")}` : "Please arrange your court booking"}>
          <Link className="is-yes" to={match.champ_id ? `/club-champs/${match.champ_id}` : "/tournaments"}>Book a court</Link>
        </HomeNotice>
      ))}
    </section>}
  </>;
  return (
    <MemberHomeNotices key={memberId} memberId={memberId}>
    <div className="member-pilot-home-content">
      {createPortal(<div className="member-pilot-top-edge" aria-hidden />, document.body)}
      {bookingsEnabled ? (courtSlot ? courtSlot(beforeCourts) : <MemberCourtStage club={club} clubId={clubId} beforeCourts={beforeCourts} memberId={memberId} />) : <div className="member-pilot-stage"><div className="member-pilot-stage-inner">{beforeCourts}</div></div>}

      <div className="member-pilot-below">
        <MoreHomeNotices />
        {moreNotices && <div className="member-pilot-notices">{moreNotices}</div>}
        <div className="member-pilot-parts">
          <ComingUp rows={[...memberAgenda([...bookings, ...(data?.partnerBookings || [])]), ...games]} data={data} bookingsEnabled={bookingsEnabled} />
          {data && (eventsEnabled || tournamentsEnabled) && <AtTheClub key={memberId} data={data} eventsEnabled={eventsEnabled} />}

          <section aria-labelledby="member-pilot-account">
            <h2 id="member-pilot-account">Account</h2>
            {accountSlot ?? <MemberHomeAccount clubId={clubId} memberId={memberId} club={club} barEnabled={barEnabled ?? !!club?.honesty_bar_enabled} />}
          </section>
        </div>
      </div>
    </div>
    </MemberHomeNotices>
  );
}

/** The member Home with its lists loaded. Only this club's design renders it, so no other club sends these requests. */
export function RiversideMemberHomeLive({ leaguesEnabled, answersEnabled, ...home }: Omit<Parameters<typeof RiversideMemberHome>[0], "data"> & {
  leaguesEnabled: boolean;
  /** False while a membership waits for approval. */
  answersEnabled: boolean;
}) {
  const data = useMemberHome({
    clubId: home.clubId, memberId: home.memberId, matches: home.tournamentMatches || [],
    events: answersEnabled && home.eventsEnabled !== false, tournaments: answersEnabled && !!home.tournamentsEnabled, leagues: answersEnabled && leaguesEnabled,
  });
  const gate = useMemberAccessGate();
  const eventsBlocked = gate.suspended && gate.blocks.includes("events"), leagueBlocked = gate.suspended && gate.blocks.includes("league");
  // Only your own invitations and your family's: an administrator looking at someone's Home can't answer for them.
  const { linkedMembers } = useMemberContext();
  const mine = answersEnabled && linkedMembers.some((member) => member.id === home.memberId);
  const invites = useMemberInvites({
    clubId: home.clubId, memberId: home.memberId, events: mine && !eventsBlocked ? data.invitations : [], tournaments: mine && !gate.suspended && !!home.tournamentsEnabled,
    league: mine && !leagueBlocked ? data.league : undefined, games: memberAgenda([], home.fixtures.filter((fixture) => !fixture.isTournament)),
  });
  return <>
    <RiversideMemberHome {...home} data={{ ...data, askLeague: mine && !leagueBlocked ? invites.askLeague : undefined }} />
    <MemberInvitePopup key={home.memberId} due={invites.due} onAnswer={invites.answer} onLater={invites.later} />
  </>;
}
