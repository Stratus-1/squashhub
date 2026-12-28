import { useQuery } from "@tanstack/react-query";
import { fromExt, rpcExt } from "@/lib/supabase-ext";
import { digestDate } from "@/components/tournaments/DailyDigestCard";
import { useChampMarkerLocks } from "@/hooks/use-champ-marker-lock";
import { useFixtureLiveMarkers } from "@/hooks/use-fixture-live-markers";
import type { Row } from "@/hooks/use-member-home";
import { homeHorizon, southernAfricaToday } from "@/lib/member-pilot";
import type { LiveGame, PlayingInData } from "@/lib/playing-in";
import { fixtureScoreDetails } from "@/lib/tournaments/club-fixtures";
import { countEntries } from "@/lib/tournaments/entry-counts";
import type { ReminderMatch } from "@/lib/tournaments/booking-reminder";
import { winnersOn, type KoMatchLike } from "@/lib/tournaments/survivors";

type Champ = { id: string; name: string; start_date: string | null; end_date: string | null; scoring_mode?: string | null };
const orThrow = ({ data, error }: { data: unknown; error: unknown }) => {
  if (error) throw error;
  return (data || []) as Row[];
};
const POINTS_ONLY = "time_capped_points";
/** A game against the clock is only being played while its bell runs or is paused, as on the Tournaments page. */
const inPlay = (match: Row, champ?: Champ) => champ?.scoring_mode !== POINTS_ONLY
  || (!!match.bell_ends_at && new Date(match.bell_ends_at).getTime() > Date.now()) || match.bell_paused_seconds > 0;

/**
 * What You're playing in needs beyond the lists of Home. It only reads. Live games are asked for once a minute, and
 * every 20 seconds while there are any: Home is open on every member's phone, so never ask for whole draws here.
 */
export function usePlayingIn({ clubId, entered, tournaments, fixtures, matches }: {
  clubId: string; entered: Champ[]; tournaments: Champ[]; matches: ReminderMatch[];
  fixtures: { id: string; fixture_date?: string; association_id?: string | null; isTournament?: boolean }[];
}): PlayingInData {
  const today = southernAfricaToday(), horizon = homeHorizon(today);

  // Near their start: is there a draw, and who entered? A member with a game of their own has seen the draw.
  const near = entered.filter((champ) => (champ.start_date || champ.end_date || "9") <= horizon && !matches.some((match) => match.champ_id === champ.id)).map((champ) => champ.id).sort();
  const field = useQuery({
    queryKey: ["member-home-tournament-field", near],
    queryFn: async () => {
      const [plans, registrations, ...games] = await Promise.all([
        fromExt("tournaments").select("id, daily_schedule:beta_lifecycle->daily_schedule").in("id", near).then(orThrow),
        fromExt("club_champs_registrations").select("champ_id, club_member_id, partner_member_id, status, division_choices, confirmed_at, paid_at, fee_paid_cents, registration_status, fee_status, registration_source").in("champ_id", near).then(orThrow),
        ...near.map((id) => fromExt("club_champs_matches").select("id").eq("champ_id", id).neq("status", "placeholder").or("stage.is.null,stage.neq.placeholder").limit(1).then(orThrow)),
      ]);
      return near.map((id, i) => {
        const daily = plans.find((plan) => plan.id === id)?.daily_schedule;
        return { id, drawn: games[i].length > 0 && (!daily?.enabled || Object.values(daily.released || {}).some(Boolean)), players: countEntries(registrations.filter((row) => row.champ_id === id)).uniquePlayers };
      });
    },
    enabled: near.length > 0,
  });

  const running = tournaments.filter((champ) => (champ.start_date || today) <= today && (champ.end_date || today) >= today);
  const runningIds = running.map((champ) => champ.id).sort();
  const { data: scoring = [] } = useQuery({
    queryKey: ["member-home-live-games", runningIds],
    queryFn: () => fromExt("club_champs_matches")
      .select("id, champ_id, status, score, game_scores, side_a_points, side_b_points, bell_ends_at, bell_paused_seconds, player_a_member_id, player_b_member_id, partner_a_member_id, partner_b_member_id, court:court_id(name)")
      .in("champ_id", runningIds).eq("status", "in_progress").then(orThrow),
    enabled: runningIds.length > 0,
    refetchInterval: (query) => query.state.data?.length ? 20_000 : 60_000,
  });
  // In progress is not enough: a game left half scored stays so for days. Live is while someone scores it.
  const { freshMatchIds, offlineMatchIds } = useChampMarkerLocks(scoring.map((match) => match.id));
  const now = scoring.filter((match) => freshMatchIds.has(match.id) && inPlay(match, running.find((champ) => champ.id === match.champ_id)));
  const liveIds = [...new Set(now.map((match) => match.champ_id as string))].sort(), gameIds = now.map((match) => match.id).sort();
  const { data: names } = useQuery({
    queryKey: ["member-home-live-names", gameIds],
    // By tournament, because a player of another club can't be read in the member list.
    queryFn: async () => new Map((await Promise.all(liveIds.map((id) => rpcExt("tournament_member_names", { p_champ_id: id }).then(orThrow)))).flat().map((row) => [row.id as string, row.name as string])),
    enabled: gameIds.length > 0,
    staleTime: Infinity,
  });
  const side = (...ids: (string | null)[]) => ids.map((id) => id && names?.get(id)).filter(Boolean).join(" & ") || "Player";
  const live = now.map((match): LiveGame => {
    const champ = running.find((one) => one.id === match.champ_id);
    const { score, currentGame } = fixtureScoreDetails(match, champ?.scoring_mode === POINTS_ONLY);
    return {
      id: match.id, champId: match.champ_id, tournament: champ?.name, to: `/tournament-live/${match.id}`, title: `${side(match.player_a_member_id, match.partner_a_member_id)} vs ${side(match.player_b_member_id, match.partner_b_member_id)}`,
      detail: [match.court?.name, score && `Games ${score}`, offlineMatchIds.has(match.id) && "Offline, the score follows later"].filter(Boolean).join(". "),
      score: currentGame ? `${currentGame.a}–${currentGame.b}` : undefined,
    };
  });

  // Who went through in a knockout: yesterday, and from 22:00 today.
  const resultsDay = digestDate(new Date());
  const { data: winners } = useQuery({
    queryKey: ["member-home-winners", runningIds, resultsDay],
    queryFn: async () => {
      const results = await fromExt("club_champs_matches")
        .select("id, champ_id, group_number, scheduled_date, updated_at, status, stage, is_bye, winner_member_id, player_a_member_id, player_b_member_id, partner_a_member_id, partner_b_member_id")
        .in("champ_id", runningIds).in("status", ["completed", "walkover"]).or(`scheduled_date.eq.${resultsDay},and(scheduled_date.is.null,updated_at.gte.${resultsDay})`).then(orThrow);
      const days = await Promise.all(running.map(async (champ) => {
        const won = winnersOn(results.filter((match) => match.champ_id === champ.id) as KoMatchLike[], resultsDay);
        const members = won.size ? await rpcExt("tournament_member_names", { p_champ_id: champ.id }).then(orThrow) : [];
        return [champ.id, { name: champ.name, date: resultsDay, players: members.filter((row) => won.has(row.id)).map((row) => row.name as string).sort() }] as const;
      }));
      return new Map(days.filter(([, { players }]) => players.length));
    },
    enabled: runningIds.length > 0,
    staleTime: 5 * 60_000,
    refetchInterval: 5 * 60_000, // Home can stay open while results come in
  });

  const league = fixtures.filter((fixture) => !fixture.isTournament && fixture.fixture_date && fixture.fixture_date <= horizon);
  const { data: leagues } = useQuery({
    queryKey: ["member-home-league-pages", clubId],
    queryFn: async () => new Map((await fromExt("league_associations").select("id, platform_association_id").eq("club_id", clubId).then(orThrow)).map((row) => [row.platform_association_id as string, row.id as string])),
    enabled: league.length > 0,
    staleTime: 5 * 60_000,
  });
  const { freshFixtureIds } = useFixtureLiveMarkers(league.filter((fixture) => fixture.fixture_date === today).map((fixture) => fixture.id));

  return { ready: !field.isLoading, field: new Map((field.data || []).map((row) => [row.id, row])), live, winners: winners || new Map(), leagues: leagues || new Map(), liveFixtures: freshFixtureIds };
}
