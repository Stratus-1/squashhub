import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useMatchDayDevice, useMdNavigate } from "@/contexts/MatchDayDevice";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { fromExt } from "@/lib/supabase-ext";
import { SEO } from "@/components/SEO";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { useMemberFrame } from "@/lib/member-frame";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { ArrowLeft, Gavel, Radio } from "lucide-react";
import { useChampMarkerLock } from "@/hooks/use-champ-marker-lock";
import { useAuth } from "@/contexts/AuthContext";
import { getTournamentFormat } from "@/lib/tournament-formats";
import { MarkerTakeoverDialog } from "@/components/tournaments/MarkerTakeoverDialog";
import { useMemberContext } from "@/contexts/MemberContext";
import { isPlayoffGame } from "@/lib/tournaments/round-plan";
import { applyPlayoffSettings, effectiveTournamentSettings } from "@/lib/tournaments/effective-settings";
import { LiveScore, LiveScoreLine } from "@/components/LiveScore";

type Sets = Array<{ a: number; b: number }>;

function parseSets(raw: any): Sets {
  try {
    const parsed = typeof raw === "string" && raw.trim() ? JSON.parse(raw) : raw;
    const sets = Array.isArray(parsed?.sets) ? parsed.sets : [];
    return sets.map((s: any) => ({ a: Number(s?.a) || 0, b: Number(s?.b) || 0 }));
  } catch {
    return [];
  }
}

const nameOf = (p: any) => p?.name || p?.profiles?.name || null;

const PLAYERS = `
          player_a:player_a_member_id(id, name, profiles:user_id(name)),
          player_b:player_b_member_id(id, name, profiles:user_id(name)),
          partner_a:partner_a_member_id(id, name, profiles:user_id(name)),
          partner_b:partner_b_member_id(id, name, profiles:user_id(name)),
          court:court_id(name)`;

/**
 * Read-only live scoreboard for a single tournament match.
 * Opened from the LIVE chip on the Tournament Games list — spectators watch
 * here instead of being bounced into (or out of) the marker.
 */
export default function TournamentMatchLive() {
  const { matchId } = useParams<{ matchId: string }>();
  const md = useMatchDayDevice();
  const navigate = useMdNavigate();
  const { user: sessionUser } = useAuth();
  const user = md ? (md.deviceUser as any) : sessionUser;
  const { activeMember: sessionMember } = useMemberContext();
  const activeMember = md ? null : sessionMember;
  const [match, setMatch] = useState<any>(null);
  const [champ, setChamp] = useState<any>(null);
  const [others, setOthers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [takeoverOpen, setTakeoverOpen] = useState(false);

  const memberPage = useMemberFrame();
  const { lock, fresh, offline } = useChampMarkerLock(matchId, user?.id);

  useEffect(() => {
    if (!matchId) return;
    let cancelled = false;
    const load = async () => {
      const { data } = await fromExt("club_champs_matches")
        .select(`*, ${PLAYERS}`)
        .eq("id", matchId)
        .maybeSingle();
      if (cancelled) return;
      const row = data as any;
      setMatch(row || null);
      if (row?.champ_id) {
        const { data: champRow } = await fromExt("club_champs")
          .select("id, name, match_type, scoring_mode, best_of, points_per_game")
          .eq("id", row.champ_id)
          .maybeSingle();
        if (cancelled) return;
        setChamp(champRow || null);
        if (memberPage) {
          // What else is on in this tournament, for the lines under the scoreboard.
          const { data: rows } = await fromExt("club_champs_matches").select(`*, ${PLAYERS}`).eq("champ_id", row.champ_id).eq("status", "in_progress");
          if (cancelled) return;
          setOthers(((rows as any[]) || []).filter((m) => m.id !== matchId));
        }
      } else {
        setChamp(null);
        setOthers([]);
      }
      setLoading(false);
    };
    load();
    const poll = setInterval(load, 5000);
    const ch = supabase
      .channel(`champ-match-live:${matchId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "club_champs_matches", filter: `id=eq.${matchId}` }, () => load())
      .subscribe();
    return () => { cancelled = true; clearInterval(poll); supabase.removeChannel(ch); };
  }, [matchId, memberPage]);

  // The marker's own rules, which can differ per category, so the scoreboard has a place for every game that can be played.
  const { data: settings } = useQuery({
    queryKey: ["live-score-rules", match?.champ_id],
    enabled: memberPage && !!match?.champ_id,
    queryFn: async () => {
      const [{ data: tournament }, { data: rules }] = await Promise.all([
        fromExt("tournaments").select("league_scoring_modes, league_best_of, league_playoff_points_per_game, league_playoff_match_formats").eq("id", match.champ_id).maybeSingle(),
        fromExt("tournament_rules").select("scoring_mode, best_of").eq("tournament_id", match.champ_id).maybeSingle(),
      ]);
      // An empty rule falls back to the tournament's own.
      return Object.fromEntries(Object.entries({ ...(rules as any), ...(tournament as any) }).filter(([, value]) => value != null));
    },
  });
  const rulesOf = (m: any) => effectiveTournamentSettings({ ...champ, ...settings }, m?.group_number);
  const poolRules = rulesOf(match);
  const rules = match && isPlayoffGame(match) ? applyPlayoffSettings(poolRules, settings, match.group_number) : poolRules;
  const isDoubles = champ?.match_type === "doubles" || champ?.match_type === "mixed";
  const teamOf = (m: any, side: "a" | "b") => {
    const player = nameOf(m[`player_${side}`]) || m[`placeholder_${side}`] || "TBD";
    // A tournament for singles can have a category for pairs.
    const partner = isDoubles || memberPage ? nameOf(m[`partner_${side}`]) : null;
    return partner ? `${player} & ${partner}` : player;
  };
  const teamA = match ? teamOf(match, "a") : "Side A";
  const teamB = match ? teamOf(match, "b") : "Side B";

  const sets = parseSets(match?.game_scores);
  const gamesA = sets.filter((s) => s.a > s.b).length;
  const gamesB = sets.filter((s) => s.b > s.a).length;
  const curA = Number(match?.side_a_points) || 0;
  const curB = Number(match?.side_b_points) || 0;
  const completed = match?.status === "completed";
  const points = !sets.length && (rules.scoringMode === "time_capped_points" || (completed && curA + curB > 0));
  const live = match?.status === "in_progress";

  const markRoute = match ? getTournamentFormat(champ?.scoring_mode).markerRoute(match.id) : "";
  const requesterName = activeMember?.name || user?.email || "A marker";

  const takeOverOrResume = () => {
    if (!markRoute) return;
    // An offline-reserved match cannot answer a takeover request (the scoring
    // phone may have no internet) — send the marker straight to the game.
    if (fresh && lock && lock.user_id !== user?.id && !offline) {
      setTakeoverOpen(true);
      return;
    }
    navigate(markRoute);
  };

  const state = <>
    {live && fresh && (
      <span
        className="live-indicator text-[11px] px-2.5 py-1"
        title={offline ? "Being scored offline — the score auto-syncs when the marker's phone reconnects" : undefined}
      >
        <Radio className="w-3 h-3" /> LIVE{offline ? <span className="font-normal opacity-80"> · offline</span> : null}
      </span>
    )}
    {live && !fresh && (
      <Badge variant="outline" className="text-[11px] border-amber-500/60 text-amber-700 dark:text-amber-300">
        Paused · no marker
      </Badge>
    )}
    {completed && <Badge variant="secondary" className="text-[11px]">Final</Badge>}
  </>;

  return (
    <div className={memberPage ? "bottom-nav-safe" : "min-h-screen bg-background p-3 sm:p-6"}>
      <SEO title={`${teamA} vs ${teamB} | Live score`} description="Live tournament match score" />
      {memberPage && <PageHeader title={completed ? "Result" : "Live score"} subtitle={champ?.name} />}
      <div className={memberPage ? "member-live-score px-4 space-y-3" : "max-w-3xl mx-auto space-y-3"}>
        {!memberPage && <div className="flex items-center justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={() => navigate(-1)} className="gap-1">
            <ArrowLeft className="w-4 h-4" /> Back
          </Button>
          <div className="flex items-center gap-2">
            {state}
          </div>

        </div>}

        {loading && <p className="text-sm text-muted-foreground">Loading live score…</p>}
        {!loading && !match && <p className="text-sm text-muted-foreground">Match not found.</p>}

        {match && (
          <Card>
            <CardContent className="p-4 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                {memberPage && state}
                {!memberPage && champ?.name && <Badge variant="outline" className="text-[10px]">{champ.name}</Badge>}
                {match.court?.name && <Badge variant="outline" className="text-[10px]">{match.court.name}</Badge>}
                {match.scheduled_time && <span>{String(match.scheduled_time).slice(0, 5)}</span>}
              </div>

              {memberPage ? (
                <LiveScore a={{ name: teamA }} b={{ name: teamB }} games={points && completed ? [{ a: curA, b: curB }] : sets} now={live ? { a: curA, b: curB } : null} bestOf={rules.bestOf} points={points} />
              ) : <div className="grid grid-cols-2 gap-3">
                {[{ n: teamA, s: curA, g: gamesA }, { n: teamB, s: curB, g: gamesB }].map((side, i) => (
                  <div key={i} className="rounded-xl bg-muted/60 p-4 text-center">
                    <p className="font-heading font-bold text-sm sm:text-lg break-words leading-tight min-h-[2.5rem]">{side.n}</p>
                    <p className="text-6xl sm:text-7xl font-black tabular-nums leading-none mt-2">{side.s}</p>
                    <p className="text-xs text-muted-foreground mt-2">Games won: <span className="font-semibold text-foreground">{side.g}</span></p>
                  </div>
                ))}
              </div>}

              {!memberPage && sets.length > 0 && (
                <div className="flex flex-wrap gap-1.5 justify-center">
                  {sets.map((s, i) => (
                    <Badge key={i} variant="outline" className="text-[11px] tabular-nums">
                      G{i + 1}: {s.a}-{s.b}
                    </Badge>
                  ))}
                </div>
              )}

              <p className="text-xs text-center text-muted-foreground">
                {fresh && lock
                  ? <>Being marked by <span className="font-medium text-foreground">{lock.user_name}</span>{offline ? " · scoring offline — the score auto-syncs when the phone reconnects" : null}</>
                  : live
                    ? "Nobody is marking this game right now — you can take over from the current score."
                    : completed ? (memberPage && match.score && (!sets.length || match.forfeit_member_id) ? `This match is finished: ${match.score}` : "This match is finished.") : "This match has not started yet."}
              </p>


              {!completed && (
                <div className="flex justify-center">
                  <Button size="sm" variant="outline" className="gap-1" onClick={takeOverOrResume}>
                    <Gavel className="w-3.5 h-3.5" /> {fresh && lock?.user_id !== user?.id ? "Take over marking" : "Resume marking"}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        )}
        {others.length > 0 && (
          <section>
            <h2>Also on court now</h2>
            {others.map((m) => (
              <LiveScoreLine key={m.id} a={teamOf(m, "a")} b={teamOf(m, "b")} where={m.court?.name} games={parseSets(m.game_scores)} points={rulesOf(m).scoringMode === "time_capped_points"}
                now={{ a: Number(m.side_a_points) || 0, b: Number(m.side_b_points) || 0 }} onOpen={() => navigate(`/tournament-live/${m.id}`, { replace: true })} />
            ))}
          </section>
        )}
      </div>

      <MarkerTakeoverDialog
        open={takeoverOpen}
        onOpenChange={setTakeoverOpen}
        matchId={matchId || null}
        markRoute={markRoute}
        matchLabel={`${teamA} vs ${teamB}`}
        markerName={lock?.user_name}
        requesterName={requesterName}
      />
    </div>
  );
}
