/**
 * Dashboard nudge: "Please make your court booking for your next upcoming game."
 *
 * Fires once per day per member when they are drawn into a tournament match
 * that still has no court/date/time. Tapping the toast opens the Tournaments
 * page where the match list and booking action live.
 */
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { fromExt } from "@/lib/supabase-ext";
import { splitTournamentsByLifecycle } from "@/lib/tournaments/lifecycle";
import { hiddenFromPlayers } from "@/lib/tournaments/daily-schedule";
import { fixedSetupRounds, fixtureStage, resolveFixtureSchedule, stageScheduleIndex } from "@/lib/tournaments/stage-schedule";
import { isPlayoffGame, playoffDeadline, stageModeForGame, stageSchedulingFromChamp } from "@/lib/tournaments/round-plan";
import { deadlineForStage, mergeRoundDeadlines, parseRoundDeadlines } from "@/lib/tournaments/round-deadlines";
import { parseMilestones } from "@/lib/tournaments/round-definitions";
import { matchesNeedingBooking, bookingReminderMessage } from "@/lib/tournaments/booking-reminder";

const pad = (n: number) => String(n).padStart(2, "0");
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export function useChampBookingReminder(
  clubId?: string | null,
  memberId?: string | null,
  enabled: boolean = true,
  /** False where the page shows these games itself: then this only loads them. */
  nudge: boolean = true,
) {
  const navigate = useNavigate();

  const { data: matches } = useQuery({
    queryKey: ["champ-booking-reminder", clubId, memberId],
    queryFn: async () => {
      const { data: champs, error: cErr } = await fromExt("club_champs")
        .select("id, status, start_date, end_date, scheduling_mode, milestone_play_by, round_play_by, match_duration_minutes")
        .eq("club_id", clubId!);
      if (cErr) throw cErr;
      const ids = splitTournamentsByLifecycle((champs || []) as any[]).current.map((c: any) => c.id);
      if (!ids.length) return [] as any[];
      const [{ data, error }, { data: plans, error: pErr }, { data: rounds, error: rErr }] = await Promise.all([
        fromExt("club_champs_matches")
          .select(
            "id, champ_id, status, stage, stage_key, stage_label, round_id, round_number, group_number, section_number, booking_id, is_bye, winner_member_id, scheduled_date, scheduled_time, court_id, play_by, player_a_member_id, player_b_member_id, partner_a_member_id, partner_b_member_id",
          )
          .in("champ_id", ids)
          .or(
            `player_a_member_id.eq.${memberId},player_b_member_id.eq.${memberId},partner_a_member_id.eq.${memberId},partner_b_member_id.eq.${memberId}`,
          ),
        // An organiser can keep the games of a day to themselves until they release it.
        fromExt("tournaments").select("id, builder_architecture, divisions:builder_spec->divisions, stages:beta_lifecycle->answers->stages, daily_schedule:beta_lifecycle->daily_schedule").in("id", ids),
        fromExt("club_champs_rounds").select("id, champ_id, round_number, group_number, section_number, stage_key, label, play_by, scheduling_mode").in("champ_id", ids),
      ]);
      if (error || pErr || rErr) throw error || pErr || rErr;
      const daily = new Map(((plans || []) as { id: string; daily_schedule: { enabled?: boolean; released?: Record<string, string> } | null }[]).map((plan) => [plan.id, plan.daily_schedule]));
      // The same rule as the games on the Tournaments page: who sets the court and time, and until when it can be played.
      const setup = new Map(((plans || []) as any[]).map((plan) => [plan.id, {
        stages: plan.builder_architecture === "structured" ? stageScheduleIndex({ divisions: plan.divisions }) : undefined, fixed: fixedSetupRounds(plan.stages),
      }]));
      return ((data || []) as any[]).filter((m) => !hiddenFromPlayers(m, daily.get(m.champ_id)?.enabled === true, daily.get(m.champ_id)?.released ?? {})).map((m) => {
        const champ = (champs as any[]).find((c) => c.id === m.champ_id), plan = setup.get(m.champ_id);
        const rows = ((rounds || []) as any[]).filter((round) => round.champ_id === m.champ_id), milestones = parseMilestones(champ?.milestone_play_by);
        const organiser = !m.stage_key && stageModeForGame(m, stageSchedulingFromChamp(champ), champ?.scheduling_mode) === "club";
        const schedule = resolveFixtureSchedule(m, {
          stage: fixtureStage(m, plan?.stages, plan?.fixed), rows,
          organiserScheduled: organiser && !m.booking_id && !!m.scheduled_date && !!m.scheduled_time,
          // Tournaments from before the stages keep their dates on the tournament itself.
          fallback: () => m.stage_key ? null : isPlayoffGame(m) ? playoffDeadline(milestones, m.stage_label, m.stage)
            : deadlineForStage(mergeRoundDeadlines(parseRoundDeadlines(champ?.round_play_by), rows), m.round_number, m.stage_label, milestones),
        });
        // Without a date to play by, a game in a tournament the organiser runs waits for the organiser.
        return { ...m, round_label: rows.find((round) => round.id === m.round_id)?.label, play_by: schedule.playBy, organiser_plans: schedule.mode === "scheduled" || (organiser && !schedule.playBy), duration: champ?.match_duration_minutes };
      });
    },
    enabled: !!clubId && !!memberId && enabled,
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    if (!nudge || !clubId || !memberId || !matches?.length) return;

    const pending = matchesNeedingBooking(matches as any[], memberId);
    const message = bookingReminderMessage(pending.length);
    if (!message) return;

    const key = `sh.champ.booking.nudge.${clubId}.${memberId}`;
    try {
      if (localStorage.getItem(key) === today()) return;
      localStorage.setItem(key, today());
    } catch {
      /* ignore */
    }

    toast("🎾 Court booking needed", {
      description: message,
      duration: 12000,
      id: `champ-booking-${memberId}`,
      action: {
        label: "Make your court booking",
        onClick: () => navigate("/tournaments"),
      },
    });
  }, [nudge, clubId, memberId, matches, navigate]);
  return matches || [];
}
