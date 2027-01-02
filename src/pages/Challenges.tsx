import { cn } from "@/lib/utils";
import { useMemberFrame } from "@/lib/member-frame";
import { useMemo, useState } from "react";
import { format, parseISO, differenceInHours } from "date-fns";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";
import {
  Check, Clock, Loader2, Swords, Trophy, X, CalendarDays,
  ArrowRightLeft, Ban, BarChart3
} from "lucide-react";

import { useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/PageHeader";
import { ChallengeResultLine, ChallengeResultWindow, type ChallengeMatch } from "@/components/ChallengeResult";
import { BackToDashboard } from "@/components/BackToDashboard";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader,
  DialogTitle, DialogDescription
} from "@/components/ui/dialog";
import { SEO } from "@/components/SEO";
import { useAuth } from "@/contexts/AuthContext";
import { useMemberContext } from "@/contexts/MemberContext";
import { useMyClub } from "@/hooks/use-club";
import {
  ChallengeWithProfiles, useChallenges, useUpdateChallengeStatus,
  useSquashTotals, useHeadToHead
} from "@/hooks/use-data";
import { supabase } from "@/integrations/supabase/client";
import { fromExt } from "@/lib/supabase-ext";
import { ChallengeWhen, useChallengeTimes } from "@/components/ChallengeWhen";
import { challengeLengths, challengeMinutes, courtAt } from "@/lib/challenge-times";
import { southernAfricaMinutes, southernAfricaToday } from "@/lib/member-pilot";
import { toMin } from "@/lib/peak-hours";

function initials(name: string) {
  return name.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2);
}

const statusConfig: Record<string, { color: string; icon: any; label: string }> = {
  pending: { color: "bg-accent/20 text-accent-foreground", icon: Clock, label: "Pending" },
  accepted: { color: "bg-primary/15 text-primary", icon: Check, label: "Accepted" },
  declined: { color: "bg-destructive/15 text-destructive", icon: X, label: "Declined" },
  completed: { color: "bg-muted text-muted-foreground", icon: Trophy, label: "Completed" },
};

/** Can this challenge still be cancelled? Before it is accepted always: no court is booked yet. After that up to 1 hour before. */
function canCancel(c: ChallengeWithProfiles): boolean {
  if (c.status === "pending") return true;
  if (c.status !== "accepted") return false;
  const matchDate = (c as any).counter_date || c.proposed_date;
  const matchTime = (c as any).counter_time || (c as any).proposed_time;
  if (!matchDate || !matchTime) return true; // no date set yet, can always cancel
  try {
    const matchDateTime = parseISO(`${matchDate}T${matchTime}`);
    return differenceInHours(matchDateTime, new Date()) >= 1;
  } catch {
    return true;
  }
}

/** Does this accepted challenge need a result entered? (match date is in the past) */
function needsResult(c: ChallengeWithProfiles): boolean {
  if (c.status !== "accepted") return false;
  const matchDate = (c as any).counter_date || c.proposed_date;
  if (!matchDate) return false;
  try {
    return parseISO(matchDate) < new Date();
  } catch {
    return false;
  }
}

// ---------- Opponent Stats Panel ----------
function OpponentStatsPanel({ memberId, userId, myMemberId }: { memberId?: string; userId?: string | null; myMemberId?: string; }) {
  const { data: stats, isLoading } = useSquashTotals(null, { memberId });
  const { data: h2h } = useHeadToHead(null, 20, { memberId: myMemberId });

  const h2hRecord = useMemo(() => {
    if (!h2h || !userId) return null;
    return h2h.find((r) => r.opponent_id === userId) || null; // these rows go by login, not by member
  }, [h2h, userId]);

  if (isLoading) return <div className="text-xs text-muted-foreground py-2">Loading stats…</div>;
  if (!stats) return null;

  return (
    <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1">
        <BarChart3 className="w-3 h-3" /> Opponent Stats
      </p>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div>
          <p className="text-lg font-bold text-foreground">{stats.wins}</p>
          <p className="text-[10px] text-muted-foreground">Wins</p>
        </div>
        <div>
          <p className="text-lg font-bold text-foreground">{stats.losses}</p>
          <p className="text-[10px] text-muted-foreground">Losses</p>
        </div>
        <div>
          <p className="text-lg font-bold text-primary">{stats.win_rate}%</p>
          <p className="text-[10px] text-muted-foreground">Win Rate</p>
        </div>
      </div>
      {stats.current_streak && (
        <p className="text-[11px] text-muted-foreground">Streak: {stats.current_streak}</p>
      )}
      {h2hRecord && (
        <div className="pt-1 border-t">
          <p className="text-[11px] font-medium">
            Head-to-head: <span className="text-primary">{h2hRecord.wins}W</span>–<span className="text-destructive">{h2hRecord.losses}L</span>
            {" "}in {h2hRecord.matches} match{h2hRecord.matches !== 1 ? "es" : ""}
          </p>
        </div>
      )}
    </div>
  );
}

export default function Challenges() {
  const memberPage = useMemberFrame();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { activeMember } = useMemberContext();
  const myMemberId = activeMember?.id || null;
  const { data: challenges, isLoading } = useChallenges(undefined, { memberId: myMemberId });
  const updateChallenge = useUpdateChallengeStatus();
  const queryClient = useQueryClient();
  const refresh = () => { for (const key of ["challenges", "bookings", "my-bookings"]) queryClient.invalidateQueries({ queryKey: [key] }); };
  const { data: clubData } = useMyClub();

  // Fetch match results linked to completed challenges
  const completedChallengeIds = useMemo(
    () => (challenges || []).filter((c) => c.status === "completed").map((c) => c.id),
    [challenges]
  );

  const [challengeMatches, setChallengeMatches] = useState<Record<string, ChallengeMatch>>({});
  const [resultOf, setResultOf] = useState<ChallengeWithProfiles | null>(null);
  useMemo(() => {
    if (completedChallengeIds.length === 0) return;
    supabase
      .from("matches")
      .select("challenge_id, score, game_scores, match_date, player_a, player_a_member_id, winner_id, winner_member_id, confirmed")
      .in("challenge_id", completedChallengeIds)
      .then(({ data }) => {
        if (!data) return;
        const map: typeof challengeMatches = {};
        for (const m of data) {
          if (m.challenge_id) map[m.challenge_id] = m;
        }
        setChallengeMatches(map);
      });
  }, [completedChallengeIds.join(",")]);

  // Counter-propose dialog
  const [counterDialog, setCounterDialog] = useState<{
    open: boolean;
    challenge: ChallengeWithProfiles | null;
    /** Why the time that was asked for can't be played. */
    why?: string;
  }>({ open: false, challenge: null });
  const [accepting, setAccepting] = useState(false);
  const [counterDate, setCounterDate] = useState("");
  const [counterTime, setCounterTime] = useState("18:00");
  const lengths = challengeLengths(clubData?.club);
  const [longer, setLonger] = useState(false);
  const minutes = lengths[longer ? lengths.length - 1 : 0];
  const when = useChallengeTimes({ club: clubData?.club, date: counterDate, wanted: counterTime, players: [counterDialog.challenge?.challenger_member_id, counterDialog.challenge?.opponent_member_id], minutes });

  // Stats dialog
  const [statsDialog, setStatsDialog] = useState<{
    open: boolean;
    opponentMemberId: string;
    opponentId?: string | null;
    opponentName: string;
  }>({ open: false, opponentMemberId: "", opponentName: "" });

  const { incoming, outgoing, past } = useMemo(() => {
    if (!challenges) return { incoming: [], outgoing: [], past: [] };
    const active = challenges.filter((c) => c.status === "pending" || c.status === "accepted");
    const done = challenges.filter((c) => c.status === "declined" || c.status === "completed");

    // Use member_id matching when available, fall back to user_id
    const isMyChallenge = (id: string | null, memberId: string | null) => {
      if (myMemberId && memberId) return memberId === myMemberId;
      return id === user?.id;
    };

    return {
      incoming: active.filter((c) => isMyChallenge(c.opponent_id, c.opponent_member_id)),
      outgoing: active.filter((c) => isMyChallenge(c.challenger_id, c.challenger_member_id)),
      past: done.slice(0, 20),
    };
  }, [challenges, user, myMemberId]);

  // The time on the table: the one suggested last, else the one first asked for.
  const planned = (c: any) => ({ date: (c.counter_date || c.proposed_date) as string | null, time: ((c.counter_time || c.proposed_time) as string | null)?.slice(0, 5) });
  const isOver = (c: ChallengeWithProfiles) => {
    const { date, time } = planned(c), today = southernAfricaToday();
    return !!date && (date < today || (date === today && !!time && toMin(time) <= southernAfricaMinutes()));
  };
  const chooseTime = (c: ChallengeWithProfiles, why?: string) => {
    const { date, time } = planned(c);
    setCounterDate((isOver(c) ? southernAfricaToday() : date) || "");
    setCounterTime(time || "18:00");
    setLonger(challengeMinutes(c, clubData?.club) > lengths[0]);
    setCounterDialog({ open: true, challenge: c, why });
  };
  const tell = async (userId: string | null, title: string, message: string) => {
    if (!userId) return;
    try { await fromExt("notifications").insert({ user_id: userId, title, message, type: "challenge", url: "/challenges" }); } catch { /* non-critical */ }
  };

  /** Saves only while the challenge is as it was shown: the other player may have answered or changed it meanwhile. */
  const save = async (c: any, patch: Record<string, any>) => {
    const { data, error } = await fromExt("challenges").update(patch).eq("id", c.id).eq("status", "pending").eq("updated_at", c.updated_at).select("*").maybeSingle();
    if (error) throw error;
    if (!data) {
      setCounterDialog({ open: false, challenge: null });
      refresh();
      throw new Error("This challenge has just changed. Look at it again.");
    }
    return data;
  };

  /** Yes to the time on the table. Nothing kept the court meanwhile: if it is gone another free one will do, and without one a new time is chosen. */
  const handleAccept = async (c: any) => {
    const { date, time } = planned(c), answersCounter = challengedByMe(c) && !!c.counter_date;
    setAccepting(true);
    try {
      let court: { id: number; name: string } | undefined, saved = c;
      if (isOver(c)) return chooseTime(c, "This time is over.");
      if (date && time && c.court_id) {
        const [courts, bookings] = await Promise.all([
          supabase.from("courts").select("id, name").eq("club_id", c.club_id).eq("is_external", false).order("blocked_pair_under_age", { nullsFirst: true }).order("id"), // a court not every pair may use comes last
          supabase.from("bookings").select("court_id, start_time, end_time, club_member_id, opponent_member_id").eq("club_id", c.club_id).eq("date", date).eq("status", "active"),
        ]);
        if (courts.error || bookings.error) throw courts.error || bookings.error;
        const { courtId, no } = courtAt(courts.data, bookings.data, [c.challenger_member_id, c.opponent_member_id], time, challengeMinutes(c, clubData?.club), c.court_id);
        if (no) return chooseTime(c, no);
        court = courts.data.find(({ id }) => id === courtId);
        // Accepting books the court that is saved, so another court is saved first.
        if (courtId && courtId !== c.court_id) saved = await save(c, { court_id: courtId });
      }
      await save(saved, { status: "accepted", ...(answersCounter && { proposed_date: c.counter_date, proposed_time: c.counter_time, confirmed_by: user!.id, ...(c.counter_duration_minutes && { duration_minutes: c.counter_duration_minutes }) }) });

      const at = date ? `${day(date)}${time ? ` at ${time}` : ""}${court ? `, ${court.name}` : ""}` : "";
      if (answersCounter) await tell(c.opponent_id, "Counter-Proposal Accepted", `${c.challenger_name} accepted your new time: ${at}.${court ? " Court booked!" : ""}`);
      else await tell(c.challenger_id, "Challenge Accepted!", `${c.opponent_name} has accepted your challenge${at && ` on ${at}`}.`);
      toast.success(court ? `Accepted. ${court.name} is booked for ${day(date!)} at ${time}.` : "Challenge accepted.");
    } catch (e: any) {
      toast.error(e?.message || "Failed to accept");
    } finally {
      setAccepting(false);
      refresh();
    }
  };

  const handleDecline = async (c: ChallengeWithProfiles) => {
    if (!canCancel(c)) {
      toast.error("Cannot cancel less than 1 hour before the match.");
      return;
    }
    try {
      await updateChallenge.mutateAsync({ challengeId: c.id, status: "declined" });

      // Notify the other party
      const isChallenger = myMemberId
        ? (c as any).challenger_member_id === myMemberId
        : c.challenger_id === user?.id;
      const otherUserId = isChallenger ? c.opponent_id : c.challenger_id;
      if (otherUserId) {
        try {
          await fromExt("notifications").insert({
            user_id: otherUserId,
            title: "Challenge Cancelled",
            message: `The challenge has been cancelled.`,
            type: "challenge",
            url: "/challenges",
          });
        } catch { /* non-critical */ }
      }

      toast.success("Challenge cancelled");
    } catch (e: any) {
      toast.error(e?.message || "Failed to cancel");
    }
  };

  const handleNewTime = async () => {
    const c = counterDialog.challenge as any;
    if (!c || !when.chosen) return;
    const { time, courtId } = when.chosen, mine = challengedByMe(c);
    try {
      // The challenger asks again with a new time or length; the other player suggests one. Either way the other one answers, and the database tells them.
      const patch: Record<string, any> = mine ? { proposed_date: counterDate, proposed_time: time, duration_minutes: minutes, counter_date: null, counter_time: null, counter_duration_minutes: null } : { counter_date: counterDate, counter_time: time, counter_duration_minutes: minutes === challengeMinutes({ ...c, counter_date: null }, clubData?.club) ? null : minutes }; // only another length is a suggestion, so an app that doesn't know it can still accept a time
      if (courtId) patch.court_id = courtId;
      await save(c, patch);
      refresh();
      setCounterDialog({ open: false, challenge: null });
    } catch (e: any) {
      toast.error(e?.message || "Failed to counter-propose");
      refresh();
    }
  };

  // By member where the challenge has one, else (an old challenge) by login.
  const challengedByMe = (c: ChallengeWithProfiles) => myMemberId && c.challenger_member_id ? c.challenger_member_id === myMemberId : c.challenger_id === user?.id;

  const handleEnterResult = (c: ChallengeWithProfiles) => {
    const isChallenger = challengedByMe(c);
    const oppMemberId = isChallenger ? (c as any).opponent_member_id : (c as any).challenger_member_id;
    const oppUserId = isChallenger ? c.opponent_id : c.challenger_id;
    navigate(`/add-result?challengeId=${c.id}${oppUserId ? `&opponentId=${oppUserId}` : ""}${oppMemberId ? `&opponentMemberId=${oppMemberId}` : ""}`);
  };

  const day = (date: string) => memberPage ? format(new Date(`${date}T12:00:00`), "EEE d MMM") : date;
  const renderChallengeCard = (c: ChallengeWithProfiles, type: "incoming" | "outgoing" | "past") => {
    // Somebody else's challenge to me: the other player is the challenger, in the history too.
    const isIncoming = type === "incoming" || (type === "past" && !challengedByMe(c));
    const opponentName = isIncoming ? c.challenger_name : c.opponent_name;
    const opponentId = isIncoming ? c.challenger_id : c.opponent_id;
    const opponentMemberId = isIncoming ? (c.challenger_member_id || "") : (c.opponent_member_id || "");
    const cfg = statusConfig[c.status] || statusConfig.pending;
    const StatusIcon = cfg.icon;
    const hasCounter = c.status === "pending" && !!(c as any).counter_date;
    const showResult = needsResult(c);
    const isCancellable = canCancel(c);
    const over = c.status === "pending" && isOver(c);
    const isChallenger = challengedByMe(c);

    // For outgoing with counter: challenger needs to accept or decline counter
    const needsCounterResponse = type === "outgoing" && c.status === "pending" && hasCounter;

    return (
      <Card key={c.id} className="p-3">
        <div className="flex items-start gap-3">
          <PlayerAvatar initials={initials(opponentName)} size="sm" />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <p className="text-sm font-medium truncate">{opponentName}</p>
              <Badge className={cn("text-[10px]", cfg.color, memberPage && c.status === "pending" && "text-foreground")}>
                <StatusIcon className="w-3 h-3 mr-0.5" />
                {cfg.label}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1 text-[11px] text-muted-foreground">
              {c.proposed_date && (
                <span className={cn("flex items-center gap-1", hasCounter && "line-through")}>
                  <CalendarDays className="w-3 h-3" />
                  {day(c.proposed_date)} {(c as any).proposed_time && `at ${(c as any).proposed_time?.slice(0, 5)}${type !== "past" && (c.status === "pending" || (c as any).duration_minutes) ? `, ${challengeMinutes({ ...c, counter_date: null }, clubData?.club)} min` : ""}`}
                </span>
              )}
              {hasCounter && (
                <span className="flex items-center gap-1 text-primary">
                  <ArrowRightLeft className="w-3 h-3" />
                  {type === "incoming" ? "Your new time" : "New time"}: {day((c as any).counter_date)} at {(c as any).counter_time?.slice(0, 5)}, {challengeMinutes(c, clubData?.club)} min
                </span>
              )}
              <span>{memberPage && "Asked "}{format(new Date(c.created_at), memberPage && new Date(c.created_at).getFullYear() === new Date().getFullYear() ? "d MMM" : "d MMM yyyy")}</span>
            </div>
          </div>

          {/* View stats button */}
          {type !== "past" && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-[10px] shrink-0"
              aria-label={`Stats of ${opponentName}`}
              onClick={() => setStatsDialog({ open: true, opponentMemberId, opponentId, opponentName })}
            >
              <BarChart3 className="w-3 h-3" />
            </Button>
          )}
        </div>

        {/* Incoming pending: Accept / Counter / Decline */}
        {over ? <p className="pt-2 text-xs">This time is over. Choose another one, or {type === "incoming" ? "decline" : "withdraw"}.</p>
          : type === "incoming" && hasCounter && <p className="mt-3 text-[11px] text-muted-foreground">Waiting for {opponentName} to answer your new time.</p>}
        {type === "incoming" && c.status === "pending" && (
          <div className="mt-3 flex flex-wrap gap-2">
            {!hasCounter && !over && <Button size="sm" className="flex-1 h-8 text-xs" disabled={accepting} onClick={() => handleAccept(c)}>
              <Check className="w-3.5 h-3.5 mr-1" /> Accept
            </Button>}
            <div className={cn("flex gap-2", over && "flex-1")}>
              <Button size="sm" variant={over ? "default" : "outline"} className={cn("h-8 text-xs", over && "flex-1")} onClick={() => chooseTime(c)}>
                <ArrowRightLeft className="w-3.5 h-3.5 mr-1" /> {over ? "Choose another time" : lengths.length > 1 ? "Change time or length" : hasCounter ? "Change the time" : "Counter"}
              </Button>
              <Button size="sm" variant="ghost" className="h-8 text-xs text-destructive" aria-label="Decline" disabled={updateChallenge.isPending} onClick={() => handleDecline(c)}>
                <X className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        )}

        {/* Outgoing with counter-proposal: Challenger accepts or declines counter */}
        {needsCounterResponse && (
          <div className="mt-3 flex flex-wrap gap-2">
            {over ? <Button size="sm" className="flex-1 h-8 text-xs" onClick={() => chooseTime(c)}>
              <ArrowRightLeft className="w-3.5 h-3.5 mr-1" /> Choose another time
            </Button> : <Button size="sm" className="flex-1 h-8 text-xs" disabled={accepting} onClick={() => handleAccept(c)}>
              <Check className="w-3.5 h-3.5 mr-1" /> Accept new time & book
            </Button>}
            {!over && <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => chooseTime(c)}>
              <ArrowRightLeft className="w-3.5 h-3.5 mr-1" /> {lengths.length > 1 ? "Change time or length" : "Counter"}
            </Button>}
            <Button size="sm" variant="ghost" className="h-8 text-xs text-destructive" onClick={() => handleDecline(c)}>
              Withdraw
            </Button>
          </div>
        )}

        {/* Outgoing pending without counter: can withdraw */}
        {type === "outgoing" && c.status === "pending" && !hasCounter && (
          <div className="mt-3 flex gap-2">
            {over && <Button size="sm" className="flex-1 h-8 text-xs" onClick={() => chooseTime(c)}>
              <ArrowRightLeft className="w-3.5 h-3.5 mr-1" /> Choose another time
            </Button>}
            <Button size="sm" variant="ghost" className="h-8 text-xs text-destructive" disabled={updateChallenge.isPending} onClick={() => handleDecline(c)}>
              <X className="w-3.5 h-3.5 mr-1" /> Withdraw
            </Button>
          </div>
        )}

        {/* Accepted: show cancel (if >1hr before) or enter result (if date passed) */}
        {c.status === "accepted" && (
          <div className="mt-3 flex gap-2">
            {showResult && isChallenger && (
              <Button size="sm" className="flex-1 h-8 text-xs" onClick={() => handleEnterResult(c)}>
                <Trophy className="w-3.5 h-3.5 mr-1" /> Enter your result
              </Button>
            )}
            {showResult && !isChallenger && (
              <p className="text-[11px] text-muted-foreground italic flex-1">
                Waiting for {c.challenger_name} to enter the result…
              </p>
            )}
            {isCancellable && (
              <Button size="sm" variant="ghost" className="h-8 text-xs text-destructive" onClick={() => handleDecline(c)}>
                <Ban className="w-3.5 h-3.5 mr-1" /> Cancel
              </Button>
            )}
            {!isCancellable && !showResult && (
              <p className="text-[11px] text-muted-foreground italic">
                Match is less than 1 hour away — cancellation closed.
              </p>
            )}
          </div>
        )}

        {/* Completed: who won, and the games behind a tap */}
        {c.status === "completed" && challengeMatches[c.id] && <ChallengeResultLine challenge={c} match={challengeMatches[c.id]} onOpen={() => setResultOf(c)} />}
      </Card>
    );
  };

  return (
    <div className="bottom-nav-safe">
      <SEO title="Challenges" path="/challenges" noIndex />
      <PageHeader title="Challenges" subtitle="Manage your ladder challenges" />

      <div className="px-4 mt-3">
        <Button size="sm" className="w-full sm:w-auto gap-1.5" onClick={() => navigate("/ladder")}>
          <Swords className="w-3.5 h-3.5" /> Challenge a player
        </Button>
      </div>



      {isLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </div>
      ) : (
        <div className="px-4 mt-3 mb-4 space-y-5">
          {incoming.length > 0 && (
            <div>
              <p className="text-xs font-heading font-bold uppercase tracking-wide text-foreground mb-2">
                Incoming <Badge variant="secondary" className="ml-1 text-[10px]">{incoming.length}</Badge>
              </p>
              <div className="member-lines space-y-2">
                {incoming.map((c) => renderChallengeCard(c, "incoming"))}
              </div>
            </div>
          )}

          {outgoing.length > 0 && (
            <div>
              <p className="text-xs font-heading font-bold uppercase tracking-wide text-foreground mb-2">
                Outgoing <Badge variant="secondary" className="ml-1 text-[10px]">{outgoing.length}</Badge>
              </p>
              <div className="member-lines space-y-2">
                {outgoing.map((c) => renderChallengeCard(c, "outgoing"))}
              </div>
            </div>
          )}

          {incoming.length === 0 && outgoing.length === 0 && (
            <Card className="p-6 text-center">
              <Swords className="w-8 h-8 mx-auto text-muted-foreground mb-2" />
              <p className="text-sm text-muted-foreground">No active challenges</p>
              <p className="text-xs text-muted-foreground mt-1">Go to the ladder and challenge a player above you!</p>
              <Button size="sm" className="mt-3" onClick={() => navigate("/ladder")}>
                View Ladder
              </Button>
            </Card>
          )}

          {past.length > 0 && (
            <div>
              <p className="text-xs font-heading font-bold uppercase tracking-wide text-muted-foreground mb-2">
                History
              </p>
              <div className="member-lines space-y-2">
                {past.map((c) => renderChallengeCard(c, "past"))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Counter-propose dialog */}
      <Dialog open={counterDialog.open} onOpenChange={(open) => setCounterDialog((s) => ({ ...s, open }))}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{lengths.length > 1 && !counterDialog.why ? "Change time or length" : "Choose another time"}</DialogTitle>
            <DialogDescription>
              {counterDialog.why && <b className="block text-foreground">{counterDialog.why}</b>}
              {counterDialog.challenge && (challengedByMe(counterDialog.challenge) ? counterDialog.challenge.opponent_name : counterDialog.challenge.challenger_name)} still has to say yes to it.
            </DialogDescription>
          </DialogHeader>
          <ChallengeWhen when={when} date={counterDate} onDate={setCounterDate} onTime={setCounterTime}
            length={{ choices: lengths, chosen: minutes, onChoose: (chosen) => setLonger(chosen !== lengths[0]) }} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setCounterDialog({ open: false, challenge: null })}>Cancel</Button>
            <Button onClick={handleNewTime} disabled={!when.chosen}>
              {lengths.length > 1 && when.chosen ? `Send ${when.chosen.time}, ${minutes} min` : "Send this time"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {resultOf && challengeMatches[resultOf.id] && (
        <ChallengeResultWindow challenge={resultOf} match={challengeMatches[resultOf.id]} date={challengeMatches[resultOf.id].match_date ? day(challengeMatches[resultOf.id].match_date!) : undefined} onClose={() => setResultOf(null)} />
      )}

      {/* Opponent stats dialog */}
      <Dialog open={statsDialog.open} onOpenChange={(open) => setStatsDialog((s) => ({ ...s, open }))}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{statsDialog.opponentName} — Stats</DialogTitle>
          </DialogHeader>
          {statsDialog.open && myMemberId && (
            <OpponentStatsPanel memberId={statsDialog.opponentMemberId} userId={statsDialog.opponentId} myMemberId={myMemberId} />
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setStatsDialog((s) => ({ ...s, open: false }))}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <BackToDashboard />
    </div>
  );
}
