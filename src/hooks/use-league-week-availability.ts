import { useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { format, addDays, parseISO } from "date-fns";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { notSaved } from "@/lib/friendly-error";
import { fromExt } from "@/lib/supabase-ext";
import { useMemberContext } from "@/contexts/MemberContext";
import { useClubContext } from "@/contexts/ClubContext";
import { useMyClub } from "@/hooks/use-club";

export type LeagueAnswer = "available" | "unavailable";
export type LeagueWeek = { from: string; to: string; current: boolean; /** The club wants to know, answered or not. */ asked: boolean; answer: LeagueAnswer | null };

/** Whether the active member, or the given person, can play league this week and the next: what to ask, their answers so far, and saving them. */
export function useLeagueWeekAvailability(enabled = true, person?: string) {
  const { activeMember } = useMemberContext();
  // The main address names no club: then it is the member's own.
  const { club: contextClub } = useClubContext();
  const { data: mine } = useMyClub();
  const club = contextClub || mine?.club;
  const qc = useQueryClient();

  const clubId = club?.id;
  const memberId = person ?? activeMember?.id;
  const dow = (club as any)?.league_week_start_dow ?? 3; // default Wed

  // An installed app stays open for days, so the week follows the date.
  const todayStr = format(new Date(), "yyyy-MM-dd");
  // Compute the active league week_start_date — matches FillUpLeaguesTab logic.
  // Use the CURRENT squash week (the one containing today) so mid-week confirmations
  // light up the captain's planning grid for the in-progress week.
  const weekStartStr = useMemo(() => {
    const today = parseISO(todayStr);
    // Monday of this calendar week
    const monday = new Date(today);
    const todayDow = today.getDay();
    const diffToMon = (todayDow + 6) % 7;
    monday.setDate(today.getDate() - diffToMon);
    // Squash week starts on `dow` (0=Sun..6=Sat). Compute that anchor.
    let currentStart = new Date(monday);
    currentStart.setDate(monday.getDate() + ((dow + 6) % 7));
    if (currentStart > today) currentStart.setDate(currentStart.getDate() - 7);
    return format(currentStart, "yyyy-MM-dd");
  }, [dow, todayStr]);

  const weekEndStr = useMemo(
    () => format(addDays(parseISO(weekStartStr), 6), "yyyy-MM-dd"),
    [weekStartStr]
  );

  // Is the member actually on a league roster? Only a real team registration or an
  // active association affiliation counts. The `plays_league` flag defaults to true
  // for new sign-ups, so it must NOT make someone "league affiliated" on its own.
  const { data: isLeaguePlayer } = useQuery({
    queryKey: ["lwa-eligible", clubId, memberId],
    enabled: enabled && !!clubId && !!memberId,
    queryFn: async () => {
      const [regs, affs] = await Promise.all([
        fromExt("member_league_registrations")
          .select("club_member_id", { count: "exact", head: true })
          .eq("club_member_id", memberId!),
        fromExt("member_association_affiliations")
          .select("club_member_id", { count: "exact", head: true })
          .eq("club_member_id", memberId!)
          .eq("active", true),
      ]);
      if (regs.error || affs.error) throw regs.error || affs.error;
      return (regs.count ?? 0) > 0 || (affs.count ?? 0) > 0;
    },
  });


  const nextStartStr = format(addDays(parseISO(weekStartStr), 7), "yyyy-MM-dd");

  // Is there still a league fixture *coming up* for this club during the
  // current league week? Fixtures already played (or the whole season being
  // finished) must not keep asking members to confirm availability.
  const { data: fixtures } = useQuery({
    queryKey: ["lwa-has-fixture", clubId, weekStartStr, weekEndStr, todayStr],
    enabled: enabled && !!clubId,
    queryFn: async () => {
      const none = { upcoming: false, any: false };
      const { data: leagues, error } = await fromExt("leagues")
        .select("association_id")
        .eq("club_id", clubId!);
      if (error) throw error;
      const assocIds = Array.from(
        new Set(((leagues || []) as any[]).map((l) => l.association_id).filter(Boolean)),
      ) as string[];
      if (assocIds.length === 0) return none;
      const { data: assocRows, error: assocError } = await fromExt("league_associations")
        .select("id, platform_association_id")
        .in("id", assocIds);
      if (assocError) throw assocError;
      const platformIds = Array.from(
        new Set(((assocRows || []) as any[]).map((a) => a.platform_association_id || a.id)),
      ) as string[];
      if (platformIds.length === 0) return none;
      const inWeek = () => fromExt("platform_league_fixtures")
        .select("id", { count: "exact", head: true })
        .in("association_id", platformIds)
        .lte("fixture_date", weekEndStr);
      const [upcoming, any] = await Promise.all([
        inWeek().gte("fixture_date", todayStr).in("status", ["scheduled", "postponed", "pending", "confirmed"]),
        inWeek().gte("fixture_date", weekStartStr),
      ]);
      if (upcoming.error || any.error) throw upcoming.error || any.error;
      return { upcoming: (upcoming.count ?? 0) > 0, any: (any.count ?? 0) > 0 };
    },
  });

  // The club's own message asks some days before the week begins, also for leagues whose games are not in the list.
  // Read or not: reading it is no answer.
  const { data: messaged = [] } = useQuery({
    queryKey: ["lwa-messages", clubId, memberId, weekStartStr],
    enabled: enabled && !!clubId && !!memberId,
    queryFn: async () => {
      const { data, error } = await supabase.from("notifications").select("data")
        .eq("type", "league_availability").eq("club_member_id", memberId!)
        .in("data->>week_start_date", [weekStartStr, nextStartStr]);
      if (error) throw error;
      return (data || []).map((row) => String((row.data as { week_start_date?: string } | null)?.week_start_date));
    },
  });

  // Undefined until it is known, also after an error: not knowing the answer is no reason to ask for it.
  const { data: answers } = useQuery({
    queryKey: ["lwa-status", clubId, memberId, weekStartStr],
    enabled: enabled && !!clubId && !!memberId,
    queryFn: async () => {
      const answered = async (table: string, answer: LeagueAnswer) => {
        const { data, error } = await fromExt(table).select("week_start_date")
          .eq("club_id", clubId).eq("club_member_id", memberId!).in("week_start_date", [weekStartStr, nextStartStr]);
        if (error) throw error;
        return ((data || []) as { week_start_date: string }[]).map((row) => [row.week_start_date, answer]);
      };
      const [no, yes] = await Promise.all([answered("league_week_unavailability", "unavailable"), answered("league_week_availability", "available")]);
      return Object.fromEntries([...no, ...yes]) as Record<string, LeagueAnswer>;
    },
  });

  const respond = useMutation({
    networkMode: "always", // without a connection: say so at once, instead of holding the answer back
    mutationFn: async ({ response, week = weekStartStr }: { response: LeagueAnswer; week?: string; /** The screen itself says what was answered. */ quiet?: boolean }) => {
      const { error } = await supabase.rpc("respond_league_week_availability" as any, {
        _club_member_id: memberId,
        _week_start_date: week,
        _response: response,
      });
      if (error) throw error;
      // The message that asked is dealt with too. If this fails it only stays unread.
      await supabase.from("notifications").update({ read: true }).eq("read", false).eq("type", "league_availability")
        .eq("club_member_id", memberId!).filter("data->>week_start_date", "eq", week);
    },
    onSuccess: (_, { response, quiet }) => {
      qc.invalidateQueries({ queryKey: ["lwa-status", clubId, memberId, weekStartStr] });
      qc.invalidateQueries({ queryKey: ["my-lwa", clubId, memberId] });
      qc.invalidateQueries({ queryKey: ["my-lwu", clubId, memberId] });
      for (const key of ["notifications", "notifications-unread-count", "unread-notifications-modal"]) qc.invalidateQueries({ queryKey: [key] });
      if (!quiet) toast.success(response === "available" ? "Marked available" : "Marked unavailable");
    },
    onError: (e: any) => toast.error(notSaved(e, "Failed to update availability")),
  });

  // A league player whose club still has a game this week.
  const asked = !!clubId && !!memberId && !!isLeaguePlayer && !!fixtures?.upcoming;
  const week = (from: string, current: boolean, wanted: boolean): LeagueWeek => ({
    from, to: format(addDays(parseISO(from), 6), "yyyy-MM-dd"), current, asked: wanted, answer: answers?.[from] ?? null,
  });
  return {
    asked, status: answers?.[weekStartStr] ?? null, weekStartStr, weekEndStr, respond,
    /** For MemberInvitePopup and the Home lists. Empty until the answers are known. */
    weeks: answers ? [
      week(weekStartStr, true, asked || (!!fixtures && !fixtures.any && messaged.includes(weekStartStr))),
      week(nextStartStr, false, messaged.includes(nextStartStr)),
    ] : [],
  };
}
