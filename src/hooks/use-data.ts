import { format } from "date-fns";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { clubBooksThroughGobook } from "@/lib/bookings/gobook-change";
import { isGameOver } from "@/lib/bookings/end-game";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useMemberContext } from "@/contexts/MemberContext";
import { useClubContext } from "@/contexts/ClubContext";
import { compareLadderPositions } from "@/lib/ladder/ladder-order";
import { competitionLadderPlacement } from "@/lib/ladder/active-ladder";

// Bypass strict typing for tables/functions that exist in the external Supabase
// but aren't reflected in the generated types.
const rpc: any = supabase.rpc.bind(supabase);
const fromAny = (table: string) => (supabase as any).from(table);

export type CourtBusynessRow = { slot: string; bookings_count: number };

export type SquashTotals = {
  matches: number;
  wins: number;
  losses: number;
  win_rate: number;
  avg_duration_min: number | null;
  last_match_date: string | null;
  current_streak: string;
  best_win_streak: number;
  best_loss_streak: number;
  sets_for: number;
  sets_against: number;
  points_for: number;
  points_against: number;
};

export function useSquashTotals(playerId?: string | null, opts?: { memberId?: string | null }) {
  const { user } = useAuth();
  const memberId = opts?.memberId;
  return useQuery({
    queryKey: ["squash-totals", memberId || playerId],
    queryFn: async () => {
      if (memberId) {
        const { data, error } = await rpc("get_squash_totals_by_member", { target_member_id: memberId });
        if (error) throw error;
        return data as unknown as SquashTotals;
      }
      if (!playerId) return null;
      const { data, error } = await rpc("get_squash_totals", { target_user_id: playerId });
      if (error) throw error;
      return data as unknown as SquashTotals;
    },
    enabled: !!user && !!(memberId || playerId),
  });
}

export type HeadToHeadRow = {
  opponent_id: string;
  opponent_name: string;
  matches: number;
  wins: number;
  losses: number;
  win_rate: number;
  last_match_date: string | null;
  avg_duration_min: number | null;
  sets_for: number;
  sets_against: number;
  points_for: number;
  points_against: number;
};

export function useHeadToHead(playerId?: string | null, limit = 20, opts?: { memberId?: string | null }) {
  const { user } = useAuth();
  const memberId = opts?.memberId;
  return useQuery({
    queryKey: ["head-to-head", memberId || playerId, limit],
    queryFn: async () => {
      if (memberId) {
        const { data, error } = await rpc("get_head_to_head_by_member", {
          target_member_id: memberId,
          limit_count: limit,
        } as any);
        if (error) throw error;
        return (data || []) as HeadToHeadRow[];
      }
      if (!playerId) return [] as HeadToHeadRow[];
      const { data, error } = await rpc("get_head_to_head", {
        target_user_id: playerId,
        limit_count: limit,
      } as any);
      if (error) throw error;
      return (data || []) as HeadToHeadRow[];
    },
    enabled: !!user && !!(memberId || playerId),
  });
}

export function useCourtBusyness(daysBack = 30) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["court-busyness", user?.id, daysBack],
    queryFn: async () => {
      const { data, error } = await rpc("get_court_busyness", { days_back: daysBack });
      if (error) throw error;
      return (data || []) as CourtBusynessRow[];
    },
    enabled: !!user,
  });
}

export type HomeInsights = {
  range: { from: string; to: string; days: number };
  totals: { sessions: number; avg_session_minutes: number };
  busiest: { slot: string | null; slot_count: number; day: string | null; day_count: number };
  top_players: Array<{ id: string; name: string; sessions: number }>;
  top_pairs: Array<{ a_id: string; a_name: string; b_id: string; b_name: string; sessions: number }>;
  me: { sessions: number; avg_session_minutes: number };
};

export function useHomeInsights(daysBack = 30) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["home-insights", user?.id, daysBack],
    queryFn: async () => {
      const { data, error } = await rpc("get_home_insights", { days_back: daysBack });
      if (error) throw error;
      return data as unknown as HomeInsights;
    },
    enabled: !!user,
  });
}

export function useUnreadNotificationsCount() {
  const { user } = useAuth();
  const { activeMember, linkedMembers } = useMemberContext();

  return useQuery({
    queryKey: ["notifications-unread-count", user?.id, activeMember?.id, linkedMembers.map((member) => member.id).join(",")],
    queryFn: async () => {
      if (!user) return 0;

      const linkedMemberIds = Array.from(new Set(linkedMembers.map((member) => member.id).filter(Boolean)));

      let userNotices = supabase.from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("read", false).eq("user_id", user.id)
        .or("data->>app_silent.is.null,data->>app_silent.eq.false");
      // Count user-addressed away-club rows too, but never count a linked row twice.
      if (linkedMemberIds.length) userNotices = userNotices.or(`club_member_id.is.null,club_member_id.not.in.(${linkedMemberIds.join(",")})`);

      const [memberResult, legacyResult] = await Promise.all([
        linkedMemberIds.length > 0
          ? supabase
              .from("notifications")
              .select("id", { count: "exact", head: true })
              .eq("read", false)
              .in("club_member_id", linkedMemberIds)
              .or("data->>app_silent.is.null,data->>app_silent.eq.false")
          : Promise.resolve({ count: 0, error: null }),
        userNotices,
      ]);

      if (memberResult.error) throw memberResult.error;
      if (legacyResult.error) throw legacyResult.error;

      return (memberResult.count ?? 0) + (legacyResult.count ?? 0);
    },
    enabled: !!user,
  });
}

export function useBookings(date: string, clubId?: string) {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["bookings", date, clubId],
    queryFn: async () => {
      let query = supabase
        .from("bookings")
        .select("*")
        .eq("date", date)
        .eq("status", "active");
      if (clubId) {
        query = query.eq("club_id", clubId);
      }
      const { data: bookings, error } = await query;
      if (error) throw error;

      // Collect all member IDs and user IDs for name resolution
      const memberIds = [
        ...new Set(
          bookings
            .flatMap((b: any) => [b.club_member_id, b.opponent_member_id])
            .filter(Boolean)
        ),
      ];
      const userIds = [
        ...new Set(
          bookings
            .flatMap((b: any) => [b.user_id, b.opponent_id])
            .filter(Boolean)
        ),
      ];

      // Fetch member names (priority source for family accounts)
      let memberMap = new Map<string, any>();
      if (memberIds.length > 0) {
        const { data: members } = await (supabase as any)
          .from("club_members")
          .select("id, name, user_id")
          .in("id", memberIds);
        memberMap = new Map((members || []).map((m: any) => [m.id, m]));
      }

      // Resolve court display names (never expose internal court ids)
      const earlyCourtIds = [...new Set(bookings.map((b: any) => b.court_id).filter(Boolean))];
      let earlyCourtNameMap = new Map<number, string>();
      if (earlyCourtIds.length > 0) {
        const { data: courts } = await (supabase as any)
          .from("courts")
          .select("id, name")
          .in("id", earlyCourtIds);
        earlyCourtNameMap = new Map((courts || []).map((c: any) => [c.id, c.name]));
      }

      // Fetch profile names as fallback
      if (userIds.length === 0) return bookings.map((b: any) => {
        const bookerMember = b.club_member_id ? memberMap.get(b.club_member_id) : null;
        const opponentMember = b.opponent_member_id ? memberMap.get(b.opponent_member_id) : null;
        const isTournamentOrClubEvent = b.source === "club_event" && !!b.guest_name;
        return {
          ...b,
          player_name: isTournamentOrClubEvent ? b.guest_name : (bookerMember?.name || b.external_booker_name || b.guest_name || null),
          opponent_name: isTournamentOrClubEvent ? null : (b.guest_name || opponentMember?.name || null),
          court_name: earlyCourtNameMap.get(b.court_id) || null,
        };
      });



      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, name, rank")
        .in("id", userIds);

      const profileMap = new Map(profiles?.map((p: any) => [p.id, p]) || []);

      // For IDs not found in profiles, try club_members
      const unmatchedIds = userIds.filter((id: string) => !profileMap.has(id));
      let clubMemberMap = new Map<string, any>();
      if (unmatchedIds.length > 0) {
        const { data: members } = await (supabase as any)
          .from("club_members")
          .select("id, name, user_id")
          .in("id", unmatchedIds);
        clubMemberMap = new Map((members || []).map((m: any) => [m.id, m]));
      }

      const getNameByUserId = (id: string | null) => {
        if (!id) return null;
        const profile = profileMap.get(id);
        if (profile) return profile.name;
        const member = clubMemberMap.get(id);
        if (member) return member.name || null;
        return null;
      };

      // Court display names (already resolved above)
      const courtNameMap = earlyCourtNameMap;


      return bookings.map(b => {
        // Prioritise club_member_id name (supports family/switched accounts)
        const bookerMember = (b as any).club_member_id ? memberMap.get((b as any).club_member_id) : null;
        const opponentMember = (b as any).opponent_member_id ? memberMap.get((b as any).opponent_member_id) : null;
        const isTournamentOrClubEvent = (b as any).source === "club_event" && !!(b as any).guest_name;

        return {
          ...b,
          player_name: isTournamentOrClubEvent ? (b as any).guest_name : (bookerMember?.name || getNameByUserId((b as any).user_id) || (b as any).external_booker_name || (b as any).guest_name || null),
          player_rank: null,
          opponent_name: isTournamentOrClubEvent ? null : ((b as any).guest_name || opponentMember?.name || getNameByUserId((b as any).opponent_id)),
          opponent_rank: null,
          court_name: courtNameMap.get((b as any).court_id) || null,
        };

      });
    },
    enabled: !!user,
  });
}

export type PublicLeaderboardRow = {
  id: string;
  name: string;
  rank: number;
  matches_played: number;
  wins: number;
  losses: number;
  win_rate: number;
};

export function usePublicLeaderboard(limit = 10) {
  return useQuery({
    queryKey: ["public-leaderboard", limit],
    queryFn: async () => {
      const { data, error } = await rpc("get_public_leaderboard", { limit_count: limit });
      if (error) throw error;
      return (data || []) as PublicLeaderboardRow[];
    },
  });
}

export function useCreateBooking() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async ({
      bookingId,
      courtId,
      date,
      startTime,
      endTime,
      opponentId,
      isFriendly,
      challengeId,
      guestName,
      clubMemberId,
      bookedByMemberId,
      opponentMemberId,
      source,
      externalId,
      externalBookerName,
      messageChoices,
      lightFeeSplit,
    }: {
      bookingId?: string;
      courtId: number;
      date: string;
      startTime: string;
      endTime: string;
      opponentId?: string | null;
      isFriendly?: boolean;
      challengeId?: string | null;
      guestName?: string | null;
      clubMemberId?: string | null;
      /** Set when a permitted member books for somebody else; the server swaps in that member's login. */
      bookedByMemberId?: string | null;
      opponentMemberId?: string | null;
      source?: string | null;
      externalId?: string | null;
      externalBookerName?: string | null;
      messageChoices?: { confirmation: string[]; reminder: string[] };
      /** Known while the booking is saved, so the other player gets one message, with the question in it. */
      lightFeeSplit?: "booker" | "shared";
    }) => {
      if (!user) throw new Error("Must be logged in");

      // Shared logins must never extend another family member's booking.
      // Opponent and friendly flags also need to match.
      if (source !== "gobook") {
        const { data: adjacent } = await supabase
          .from("bookings")
          .select("id, club_member_id, start_time, end_time, opponent_id, opponent_member_id, guest_name, is_friendly, challenge_id")
          .eq("court_id", courtId)
          .eq("date", date)
          .eq("user_id", user.id)
          .eq("status", "active") as any;

        const sameOpponent = (b: any) =>
          (b.club_member_id ?? null) === (clubMemberId ?? null)
          && (b.opponent_id ?? null) === (opponentId ?? null)
          && (b.opponent_member_id ?? null) === (opponentMemberId ?? null)
          && (b.guest_name ?? null) === (guestName ?? null)
          && !!b.is_friendly === !!isFriendly
          && (b.challenge_id ?? null) === (challengeId ?? null);

        const existingMerge = (adjacent || []).find((b: any) =>
          (b.end_time === startTime || b.start_time === endTime) && sameOpponent(b)
          && !isGameOver(date, b) // a game that was played stays as it was
        );

        if (existingMerge) {
          const newStart = existingMerge.start_time <= startTime ? existingMerge.start_time : startTime;
          const newEnd = existingMerge.end_time >= endTime ? existingMerge.end_time : endTime;
          const { data, error } = await supabase
            .from("bookings")
            .update({
              start_time: newStart,
              end_time: newEnd,
              ...(lightFeeSplit ? { light_fee_split: lightFeeSplit } : {}), // "I'll pay" also counts when it makes a shared game longer
            } as any)
            .eq("id", existingMerge.id)
            .select()
            .single();
          if (error) throw error;
          return data;
        }
      }

      const id = bookingId || crypto.randomUUID();
      const { data, error } = await supabase
        .from("bookings")
        .upsert({
          id,
          court_id: courtId,
          user_id: user.id,
          club_member_id: clubMemberId ?? null,
          date,
          start_time: startTime,
          end_time: endTime,
          opponent_id: opponentId ?? null,
          opponent_member_id: opponentMemberId ?? null,
          is_friendly: !!isFriendly,
          challenge_id: challengeId ?? null,
          guest_name: guestName ?? null,
          source: source ?? "squashhub",
          external_id: externalId ?? null,
          external_booker_name: externalBookerName ?? null,
          ...(messageChoices ? { message_choices: messageChoices } : {}),
          ...(lightFeeSplit ? { light_fee_split: lightFeeSplit } : {}),
          ...(bookedByMemberId ? { booked_by_member_id: bookedByMemberId } : {}),
        } as any, { onConflict: "id" })
        .select()
        .single();
      if (error) {
        if (error.code === "23505") throw new Error("This slot is already booked");
        throw error;
      }
      return data;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["bookings", variables.date] });
      queryClient.invalidateQueries({ queryKey: ["bookings", "days-ahead"] });
      queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
    },
  });
}

export function useCancelBooking() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (bookingId: string) => {
      const { data: booking, error: loadError } = await supabase
        .from("bookings")
        .select("id, source, external_id, club_id, club_member_id")
        .eq("id", bookingId)
        .maybeSingle();
      if (loadError) throw loadError;

      const externalId = String((booking as any)?.external_id || "");
      const isTournamentBooking =
        (booking as any)?.source === "club_event" &&
        externalId.startsWith("champ:") &&
        externalId.includes(":match:");

      if (isTournamentBooking) {
        const matchId = externalId.split(":match:")[1];
        if (matchId) {
          const { error } = await supabase.rpc("unschedule_champ_match", { p_match_id: matchId });
          if (!error) return;
          // Fall through if the fixture link is already gone so the booking still cancels.
        }
      }

      // Bookings mirrored into GoBook must be released at the provider too,
      // otherwise the slot stays blocked there after cancelling locally.
      const gobookBookingId = externalId.match(/^gobook:(\d+)$/)?.[1] || "";
      if (gobookBookingId && (booking as any)?.club_id) {
        const { data: club } = await supabase
          .from("clubs")
          .select("gobook_api_enabled, external_booking_provider, uses_gobook")
          .eq("id", (booking as any).club_id)
          .maybeSingle();
        // A club that has left GoBook no longer owns the booking there: cancel here only.
        if ((club as any)?.gobook_api_enabled && clubBooksThroughGobook(club as any)) {
          const { data, error } = await supabase.functions.invoke("gobook-api", {
            body: {
              action: "cancel",
              club_id: (booking as any).club_id,
              club_member_id: (booking as any).club_member_id,
              booking_id: gobookBookingId,
            },
          });
          const providerError = error?.message || (data as any)?.error;
          if (providerError) {
            throw new Error(`GoBook cancellation failed: ${providerError}`);
          }
        }
      }

      // Rule-checked cancel: enforces the club's opt-in peak late-cancellation
      // rules on the backend (admins must give a reason inside the late window).
      const run = (reason: string | null) =>
        (supabase.rpc as any)("cancel_booking_checked", { _booking_id: bookingId, _reason: reason });
      let { data, error } = await run(null);
      if (error && /reason is required/i.test(error.message || "")) {
        const reason = typeof window !== "undefined"
          ? window.prompt("This peak booking is inside the late-cancellation window. Reason for cancelling (logged, no penalty):")
          : null;
        if (!reason || !reason.trim()) throw new Error("Cancellation not done — a reason is required.");
        ({ data, error } = await run(reason.trim()));
      }
      if (error) throw error;
      const fee = Number((data as any)?.fee || 0);
      if ((data as any)?.penalty === "late_cancel" && fee > 0) {
        const { toast } = await import("sonner");
        toast.info(`Late-cancellation penalty of ${fee} has been added to the account.`);
      }
    },

    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bookings"] });
      queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
    },
  });
}

export function useMyBookings(overrideUserId?: string | null, opts?: { memberId?: string | null }) {
  const { user } = useAuth();
  const { club: activeClub } = useClubContext();
  const activeClubId = activeClub?.id;
  const memberId = opts?.memberId;
  const targetId = overrideUserId || user?.id;
  const queryId = memberId || targetId;

  return useQuery({
    queryKey: ["my-bookings", queryId, activeClubId ?? null],
    queryFn: async () => {
      if (!queryId) return [];
      let query = supabase
        .from("bookings")
        .select("*")
        .eq("status", "active")
        .gte("date", new Date().toISOString().split("T")[0])
        .order("date")
        .order("start_time");

      // Scope to the active club so users who belong to multiple clubs (e.g.
      // super-admins) don't see bookings from other clubs leak across tenants.
      if (activeClubId) {
        query = query.eq("club_id", activeClubId);
      }

      // Filter by club_member_id when available, else fall back to user_id
      if (memberId) {
        query = query.eq("club_member_id", memberId);
      } else {
        query = query.eq("user_id", targetId!);
      }

      const { data, error } = await query;
      if (error) throw error;

      // Resolve court names from the courts table (court IDs differ per club,
      // so a hardcoded id===1 check mislabels everything outside the first club).
      const courtIds = [...new Set((data as any[]).map((b) => b.court_id).filter(Boolean))] as number[];
      const courtNameMap = new Map<number, string>();
      if (courtIds.length > 0) {
        const { data: courts } = await (supabase as any)
          .from("courts")
          .select("id,name")
          .in("id", courtIds);
        (courts || []).forEach((c: any) => courtNameMap.set(c.id, c.name));
      }

      // Resolve opponent names: prioritise club_members (member identity), fallback to profiles
      const opponentMemberIds = [...new Set((data as any[]).map((b) => b.opponent_member_id).filter(Boolean))] as string[];
      const opponentUserIds = [...new Set((data as any[]).map((b) => b.opponent_id).filter(Boolean))] as string[];
      let opponentMemberMap = new Map<string, any>();
      let opponentProfileMap = new Map<string, any>();

      if (opponentMemberIds.length > 0) {
        const { data: members } = await (supabase as any)
          .from("club_members")
          .select("id,name,user_id")
          .in("id", opponentMemberIds);
        (members || []).forEach((m: any) => opponentMemberMap.set(m.id, m));
      }
      if (opponentUserIds.length > 0) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id,name,rank")
          .in("id", opponentUserIds);
        (profiles || []).forEach((p: any) => opponentProfileMap.set(p.id, p));
      }

      const now = new Date();
      const todayStr = now.toISOString().split("T")[0];
      const nowTime = now.toTimeString().slice(0, 5);

      return data
        .filter((b: any) => {
          if (b.date === todayStr && b.end_time && b.end_time.slice(0, 5) <= nowTime) return false;
          return true;
        })
        .map((b: any) => {
          // Prioritise member name over profile name for family account accuracy
          const memberName = b.opponent_member_id ? opponentMemberMap.get(b.opponent_member_id)?.name : null;
          const profileName = b.opponent_id ? opponentProfileMap.get(b.opponent_id)?.name : null;
          return {
            ...b,
            court_name: courtNameMap.get(b.court_id) || "Court",
            opponent_name: b.guest_name || memberName || profileName || (b.opponent_id ? "Unknown" : null),
            opponent_rank: null,
          };
        });
    },
    enabled: !!queryId,
  });
}

export function useMyScheduledMatches(overrideUserId?: string | null) {
  const { user } = useAuth();
  const targetId = overrideUserId || user?.id;

  return useQuery({
    queryKey: ["my-scheduled-matches", targetId],
    queryFn: async () => {
      if (!targetId) return [];
      const today = new Date().toISOString().split("T")[0];

      const { data: challenges, error: challengesError } = await supabase
        .from("challenges")
        .select("id, challenger_id, opponent_id")
        .or(`challenger_id.eq.${targetId},opponent_id.eq.${targetId}`);
      if (challengesError) throw challengesError;
      if (!challenges || challenges.length === 0) return [];

      const challengeIds = challenges.map((c) => c.id);
      const challengeMap = new Map(challenges.map((c) => [c.id, c]));

      const { data: schedules, error: schedulesError } = await supabase
        .from("challenge_schedules")
        .select("id, challenge_id, booking_id, proposed_date, start_time, end_time, status")
        .in("challenge_id", challengeIds)
        .eq("status", "accepted")
        .not("booking_id", "is", null)
        .gte("proposed_date", today)
        .order("proposed_date", { ascending: true })
        .order("start_time", { ascending: true });
      if (schedulesError) throw schedulesError;

      return (schedules || []).map((s) => {
        const challenge = challengeMap.get(s.challenge_id);
        return {
          id: s.id,
          booking_id: s.booking_id,
          scheduled_date: s.proposed_date,
          start_time: s.start_time,
          end_time: s.end_time,
          status: s.status === "accepted" ? "scheduled" : s.status,
          player_a: challenge?.challenger_id || null,
          player_b: challenge?.opponent_id || null,
        };
      });
    },
    enabled: !!targetId,
  });
}

export function useLadder(clubId?: string) {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["ladder", clubId],
    queryFn: async () => {
      const toNumber = (value: unknown) => {
        const parsed = Number(value ?? 0);
        return Number.isFinite(parsed) ? parsed : 0;
      };
      const normalizeNsaCode = (value: unknown) =>
        String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

      // 1. Get club members scoped to the user's club.
      // Exclude promoted visitor shadow rows (role='visitor') — they exist only
      // as FK targets for tournament tables and must never appear on the ladder.
      let query = supabase
        .from("club_members")
        .select("id, name, email, user_id, gender, skill_level, plays_league, ladder_position, cross_gender_ladder_position, avatar_url, role, ranking_points, ladder_admin_status")
        .neq("role", "visitor")
        // Resigned members keep their history but never appear on the ladder.
        .neq("status", "resigned");
      if (clubId) {
        query = query.eq("club_id", clubId);
      }
      const { data: members, error: mErr } = await query;
      if (mErr) throw mErr;

      const recentResults = new Map<string, number>();
      let activeOnly = false;
      if (clubId) {
        const { data: cfg, error: cfgError } = await fromAny("ladder_configs").select("active_only").eq("club_id", clubId).maybeSingle();
        if (cfgError) throw cfgError;
        activeOnly = cfg?.active_only === true;
        if (activeOnly) {
          const { data: activity, error: activityError } = await rpc("club_recent_competition_activity", { _club_id: clubId });
          if (activityError) throw activityError;
          for (const row of activity || []) recentResults.set(row.club_member_id, Number(row.results));
        }
      }

      // 2. Get profiles for members that have user_id (for stats like wins/losses)
      const userIds = (members || []).map(m => m.user_id).filter(Boolean) as string[];
      let profileMap = new Map<string, any>();
      if (userIds.length > 0) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("*")
          .in("id", userIds);
        for (const p of profiles || []) {
          profileMap.set(p.id, p);
        }
      }

      // 3. Pull live NSA player summaries for this club's league teams.
      // NSA is the source of truth for league W/L, so prefer these values over stale profile counters.
      const memberIds = (members || []).map((m) => m.id);
      const nsaCodesByMember = new Map<string, Set<string>>();
      if (memberIds.length > 0) {
        const { data: affiliations } = await fromAny("member_association_affiliations")
          .select("club_member_id, league_association_number")
          .in("club_member_id", memberIds)
          .eq("active", true);

        for (const row of affiliations || []) {
          const code = normalizeNsaCode((row as any).league_association_number);
          if (!code) continue;
          const memberId = String((row as any).club_member_id);
          if (!nsaCodesByMember.has(memberId)) nsaCodesByMember.set(memberId, new Set());
          nsaCodesByMember.get(memberId)?.add(code);
        }
      }

      const liveStatsByCode = new Map<string, { wins: number; losses: number; matches_played: number }>();
      if (clubId) {
        const { data: leagues } = await fromAny("leagues")
          .select("nsa_team_id")
          .eq("club_id", clubId)
          .not("nsa_team_id", "is", null);
        const teamIds = [...new Set((leagues || []).map((l: any) => String(l.nsa_team_id || "").trim()).filter(Boolean))];

        await Promise.allSettled(
          teamIds.map(async (teamId) => {
            const { data, error } = await supabase.functions.invoke("nsa-proxy", {
              body: { endpoint: "team", params: { team: teamId } },
            });
            if (error || data?.error) throw new Error(error?.message || data?.error || "NSA team fetch failed");

            for (const player of data?.data?.players || []) {
              const code = normalizeNsaCode(player?.code);
              if (!code) continue;
              const existing = liveStatsByCode.get(code) || { wins: 0, losses: 0, matches_played: 0 };
              liveStatsByCode.set(code, {
                wins: existing.wins + toNumber(player?.result_summary?.won),
                losses: existing.losses + toNumber(player?.result_summary?.lost),
                matches_played: existing.matches_played + toNumber(player?.result_summary?.played),
              });
            }
          })
        );
      }

      // 3a-bis. Also pull player codes from member_league_registrations (NIL/LS may store
      // codes here rather than in member_association_affiliations).
      if (memberIds.length > 0) {
        const { data: regs } = await fromAny("member_league_registrations")
          .select("club_member_id, league_association_number")
          .in("club_member_id", memberIds);
        for (const row of regs || []) {
          const code = normalizeNsaCode((row as any).league_association_number);
          if (!code) continue;
          const memberId = String((row as any).club_member_id);
          if (!nsaCodesByMember.has(memberId)) nsaCodesByMember.set(memberId, new Set());
          nsaCodesByMember.get(memberId)?.add(code);
        }
      }

      // 3b. Pull internal-platform league results (NIL, LS, and any other non-NSA platform
      // associations stored in our DB). NSA stats are sourced from nsa-proxy above; everything
      // else is recorded directly via league_match_results.
      const allMemberCodes = new Set<string>();
      for (const codes of nsaCodesByMember.values()) {
        for (const c of codes) allMemberCodes.add(c);
      }

      // Build a name -> memberId lookup so we can also attribute results recorded with a
      // player code that isn't linked to the member yet (common for NIL/LS where captains
      // record results before player codes are wired to club_member rows).
      const normalizeName = (v: unknown) =>
        String(v || "").toLowerCase().replace(/\s+/g, " ").trim();
      const memberIdByName = new Map<string, string>();
      for (const m of members || []) {
        const n = normalizeName((m as any).name);
        if (n && !memberIdByName.has(n)) memberIdByName.set(n, m.id);
      }
      const liveStatsByMember = new Map<string, { wins: number; losses: number; matches_played: number }>();

      const { data: internalResults } = await fromAny("league_match_results")
        .select(
          "home_player_code, away_player_code, home_player_name, away_player_name, winner, is_forfeit, fixture:platform_league_fixtures!inner(association:platform_league_associations!inner(external_source))"
        )
        .not("winner", "is", null);

      for (const row of internalResults || []) {
        const platform = (row as any).fixture?.association;
        if (platform?.external_source) continue; // skip NSA (handled by proxy)
        const winner = (row as any).winner as "home" | "away" | null;
        if (!winner) continue;
        const sides = [
          { code: normalizeNsaCode((row as any).home_player_code), name: normalizeName((row as any).home_player_name), isHome: true },
          { code: normalizeNsaCode((row as any).away_player_code), name: normalizeName((row as any).away_player_name), isHome: false },
        ];
        for (const side of sides) {
          const won = (winner === "home" && side.isHome) || (winner === "away" && !side.isHome);
          // Prefer code-based attribution if the code is linked to a member
          if (side.code && allMemberCodes.has(side.code)) {
            const existing = liveStatsByCode.get(side.code) || { wins: 0, losses: 0, matches_played: 0 };
            liveStatsByCode.set(side.code, {
              wins: existing.wins + (won ? 1 : 0),
              losses: existing.losses + (won ? 0 : 1),
              matches_played: existing.matches_played + 1,
            });
            continue;
          }
          // Fallback: match by player name to a club member
          const memberId = side.name ? memberIdByName.get(side.name) : undefined;
          if (!memberId) continue;
          const existing = liveStatsByMember.get(memberId) || { wins: 0, losses: 0, matches_played: 0 };
          liveStatsByMember.set(memberId, {
            wins: existing.wins + (won ? 1 : 0),
            losses: existing.losses + (won ? 0 : 1),
            matches_played: existing.matches_played + 1,
          });
        }
      }

      // 4. Build ladder entries (single source of truth: club_members.ladder_position)
      // Members with no gender saved stay on the ladder in their own
      // "Gender not set" group so admins can see they need fixing.
      const ladder = (members || []).map(m => {
        const profile = m.user_id ? profileMap.get(m.user_id) : null;
        const placement = competitionLadderPlacement(m.ladder_position ?? null, recentResults.get(m.id) ?? 0, Number(m.ranking_points ?? 0), 0, (m as any).ladder_admin_status);
        const ladderPos = activeOnly ? placement.position : m.ladder_position ?? null;
        const liveStats = [
          ...[...(nsaCodesByMember.get(m.id) || [])].map((code) => liveStatsByCode.get(code)),
          liveStatsByMember.get(m.id),
        ]
          .filter(Boolean)
          .reduce(
            (acc, stats) => ({
              wins: acc.wins + (stats?.wins || 0),
              losses: acc.losses + (stats?.losses || 0),
              matches_played: acc.matches_played + (stats?.matches_played || 0),
            }),
            { wins: 0, losses: 0, matches_played: 0 }
          );
        const hasLiveStats = liveStats.matches_played > 0 || liveStats.wins > 0 || liveStats.losses > 0;
        return {
          id: m.id,
          club_member_id: m.id,
          name: m.name || profile?.name || null,
          avatar_url: (m as any).avatar_url || profile?.avatar_url || null,
          wins: hasLiveStats ? liveStats.wins : profile?.wins ?? 0,
          losses: hasLiveStats ? liveStats.losses : profile?.losses ?? 0,
          matches_played: hasLiveStats ? liveStats.matches_played : profile?.matches_played ?? 0,
          rank: ladderPos,
          league_rank: ladderPos,
          user_id: m.user_id,
          gender: m.gender || null,
          // Ladies who also play men's league (cross-gender rule) carry their
          // men's-ladder slot here; their own ladies' place is unaffected.
          cross_gender_rank: activeOnly && ladderPos == null ? null : (m as any).cross_gender_ladder_position ?? null,
          ladder_position: null as number | null,
          saved_ladder_position: ladderPos as number | null,
          ranking_points: activeOnly ? placement.points : Number(m.ranking_points ?? 0),
        };
      });

      // Ranked players first; unranked players always at the bottom by name.
      ladder.sort((a, b) => compareLadderPositions(a.league_rank, b.league_rank, a.name || "", b.name || ""));

      // Display numbering. On a mixed (combined) club ladder everyone shares one
      // sequence 1..N; only clubs running separate Men's / Ladies' ladders get
      // per-gender numbering.
      let mixedLadder = false;
      if (clubId) {
        const { data: clubRow } = await supabase
          .from("clubs")
          .select("mixed_ladder_enabled")
          .eq("id", clubId)
          .maybeSingle();
        mixedLadder = !!(clubRow as any)?.mixed_ladder_enabled;
      }

      if (mixedLadder) {
        ladder.forEach((entry, index) => {
          entry.ladder_position = entry.saved_ladder_position == null ? null : index + 1;
        });
      } else {
        const genderGroups = new Map<string, number>();
        for (const entry of ladder) {
          if (entry.saved_ladder_position == null) continue;
          // Members with no gender saved get their own "unknown" sequence so
          // the member-facing list matches the separate "Gender not set" group.
          const g = (entry.gender || "").toLowerCase().trim();
          const gKey = !g ? "unknown" : g === "female" || g === "ladies" || g === "f" ? "ladies" : "men";
          const pos = (genderGroups.get(gKey) ?? 0) + 1;
          genderGroups.set(gKey, pos);
          entry.ladder_position = pos;
        }
      }


      return ladder;
    },
    enabled: !!user,
  });
}

export function useProfile() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["profile", user?.id],
    queryFn: async () => {
      if (!user) return null;
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        // Auto-create profile if missing (e.g. repeated signup)
        const meta = user.user_metadata || {};
        const { data: created, error: createErr } = await supabase
          .from("profiles")
          .insert({
            id: user.id,
            name: meta.name || "",
            email: user.email || "",
            phone: meta.phone || null,
          })
          .select()
          .single();
        if (createErr) throw createErr;
        return created;
      }
      return data;
    },
    enabled: !!user,
  });
}

export function usePlayerProfile(playerId?: string | null) {
  return useQuery({
    queryKey: ["player-profile", playerId],
    queryFn: async () => {
      if (!playerId) return null;

      // Try club_members first (playerId is typically a club_member_id)
      const { data: member, error: mErr } = await supabase
        .from("club_members")
        .select("id, name, email, user_id, gender, ladder_position")
        .eq("id", playerId)
        .maybeSingle();

      if (member) {
        // If the member has a linked user_id, fetch that profile for rich data
        if (member.user_id) {
          const { data: linkedProfile } = await supabase
            .from("profiles")
            .select("*")
            .eq("id", member.user_id)
            .maybeSingle();
          if (linkedProfile) return { ...linkedProfile, club_member_id: member.id };
        }

        // Return a synthetic profile from club_members data
        return {
          id: member.id,
          club_member_id: member.id,
          name: member.name || member.email || null,
          email: member.email,
          avatar_url: null,
          wins: 0,
          losses: 0,
          matches_played: 0,
          rank: member.ladder_position,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          phone: null,
        };
      }

      // Fallback: playerId might be a legacy user_id
      const { data: profile, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", playerId)
        .maybeSingle();
      if (error) throw error;
      return profile;
    },
    enabled: !!playerId,
  });
}

export type ChallengeStatus = "pending" | "accepted" | "declined" | "completed" | "expired";

export type ChallengeWithProfiles = {
  id: string;
  challenger_id: string | null;
  opponent_id: string | null;
  challenger_member_id?: string | null;
  opponent_member_id?: string | null;
  status: ChallengeStatus;
  proposed_date: string | null;
  expires_at?: string | null;
  created_at: string;
  updated_at: string;
  challenger_name: string;
  opponent_name: string;
};

export type ChallengeScheduleStatus = "proposed" | "accepted" | "declined" | "cancelled" | "expired";

export type ChallengeSchedule = {
  id: string;
  challenge_id: string;
  proposed_by: string;
  proposed_date: string;
  start_time: string;
  end_time: string;
  court_id: number | null;
  booking_id: string | null;
  status: ChallengeScheduleStatus;
  expires_at: string;
  created_at: string;
  updated_at: string;
};

export function useChallengeSchedulesByChallengeIds(challengeIds: string[]) {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["challenge-schedules", user?.id, challengeIds.join(",")],
    queryFn: async () => {
      if (!user || challengeIds.length === 0) return [] as ChallengeSchedule[];
      const { data, error } = await fromAny("challenge_schedules")
        .select("*")
        .in("challenge_id", challengeIds)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data || []) as unknown as ChallengeSchedule[];
    },
    enabled: !!user && challengeIds.length > 0,
  });
}

export function useProposeChallengeSchedule() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async (payload: {
      challengeId: string;
      proposedDate: string;
      startTime: string;
      endTime: string;
      courtId: number;
    }) => {
      if (!user) throw new Error("Must be logged in");
      const { data, error } = await fromAny("challenge_schedules")
        .insert({
          challenge_id: payload.challengeId,
          proposed_by: user.id,
          proposed_date: payload.proposedDate,
          start_time: payload.startTime,
          end_time: payload.endTime,
          court_id: payload.courtId,
          status: "proposed",
        })
        .select()
        .single();
      if (error) throw error;
      return data as unknown as ChallengeSchedule;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["challenge-schedules"] });
      await queryClient.invalidateQueries({ queryKey: ["challenges"] });
      await queryClient.invalidateQueries({ queryKey: ["bookings"] });
    },
  });
}

export function useRespondChallengeSchedule() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ scheduleId, status }: { scheduleId: string; status: "accepted" | "declined" | "cancelled" }) => {
      const { error } = await fromAny("challenge_schedules")
        .update({ status })
        .eq("id", scheduleId);
      if (error) throw error;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["challenge-schedules"] });
      await queryClient.invalidateQueries({ queryKey: ["challenges"] });
      await queryClient.invalidateQueries({ queryKey: ["bookings"] });
      await queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
    },
  });
}

export function useAcceptChallengeSchedule() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (scheduleId: string) => {
      const { error } = await rpc("accept_challenge_schedule", { target_schedule_id: scheduleId });
      if (error) throw error;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["challenge-schedules"] });
      await queryClient.invalidateQueries({ queryKey: ["challenges"] });
      await queryClient.invalidateQueries({ queryKey: ["bookings"] });
      await queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
    },
  });
}

export function useChallenges(overrideUserId?: string | null, opts?: { memberId?: string | null }) {
  const { user } = useAuth();
  const memberId = opts?.memberId;
  const targetId = overrideUserId || user?.id;
  const queryId = memberId || targetId;

  return useQuery({
    queryKey: ["challenges", queryId],
    queryFn: async () => {
      if (!queryId) return [] as ChallengeWithProfiles[];

      let query = supabase
        .from("challenges")
        .select("*")
        .order("created_at", { ascending: false });

      // Filter by member_id when available, else fall back to user_id
      if (memberId) {
        query = query.or(`challenger_member_id.eq.${memberId},opponent_member_id.eq.${memberId}`);
      } else {
        query = query.or(`challenger_id.eq.${targetId},opponent_id.eq.${targetId}`);
      }

      const { data: challenges, error } = await query;
      if (error) throw error;

      const ids = [
        ...new Set(challenges.flatMap((c) => [c.challenger_id, c.opponent_id]).filter(Boolean)),
      ];
      const { data: profiles, error: profilesError } = await supabase
        .from("profiles")
        .select("id, name")
        .in("id", ids.length > 0 ? ids : ["00000000-0000-0000-0000-000000000000"]);
      if (profilesError) throw profilesError;

      const profileMap = new Map(profiles?.map((p) => [p.id, p.name]) || []);

      // Always resolve names from club_members (primary source of truth)
      const allMemberIds = [
        ...new Set(
          challenges
            .flatMap((c) => [
              c.challenger_member_id,
              c.opponent_member_id,
              c.challenger_id,
              c.opponent_id,
            ])
            .filter(Boolean) as string[]
        ),
      ];
      
      let memberNameMap = new Map<string, string>();
      if (allMemberIds.length > 0) {
        const { data: members, error: memberErr } = await supabase
          .from("club_members")
          .select("id, name")
          .in("id", allMemberIds);
        if (memberErr) console.warn("[useChallenges] member name lookup failed:", memberErr);
        memberNameMap = new Map((members || []).filter((m) => m.name).map((m) => [m.id, m.name!]));
      }

      return challenges.map((c) => ({
        ...c,
        challenger_name:
          memberNameMap.get(c.challenger_member_id || "") ||
          memberNameMap.get(c.challenger_id || "") ||
          profileMap.get(c.challenger_id || "") ||
          "Unknown",
        opponent_name:
          memberNameMap.get(c.opponent_member_id || "") ||
          memberNameMap.get(c.opponent_id || "") ||
          profileMap.get(c.opponent_id || "") ||
          "Unknown",
      })) as ChallengeWithProfiles[];
    },
    enabled: !!queryId,
  });
}

export function useIncomingChallengesCount(memberId?: string | null) {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["challenges", "incoming-count", memberId || user?.id],
    queryFn: async () => {
      if (!user) return 0;
      let query = supabase
        .from("challenges")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending");

      if (memberId) {
        query = query.eq("opponent_member_id", memberId);
      } else {
        query = query.eq("opponent_id", user.id);
      }

      const { count, error } = await query;
      if (error) throw error;
      return typeof count === "number" ? count : 0;
    },
    enabled: !!user,
  });
}

export function useCreateChallenge() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async ({
      opponentId,
      proposedDate,
      proposedTime,
      minutes,
      courtId,
      challengerMemberId,
      opponentMemberId,
    }: {
      opponentId: string | null;
      proposedDate?: string | null;
      proposedTime?: string | null;
      minutes?: number;
      courtId?: number;
      challengerMemberId?: string | null;
      opponentMemberId?: string | null;
    }) => {
      if (!user) throw new Error("Must be logged in");
      if (!opponentId && !opponentMemberId) throw new Error("Opponent must be specified");

      // Duplicate check using member IDs when available
      if (challengerMemberId && opponentMemberId) {
        const { data: existing, error: existingError } = await fromAny("challenges")
          .select("id, status")
          .in("status", ["pending", "accepted"])
          .or(`and(challenger_member_id.eq.${challengerMemberId},opponent_member_id.eq.${opponentMemberId}),and(challenger_member_id.eq.${opponentMemberId},opponent_member_id.eq.${challengerMemberId})`)
          .limit(1);
        if (existingError) throw existingError;
        if (existing && existing.length > 0) {
          throw new Error("A challenge between you two is already active");
        }

        // Check opponent doesn't already have an active challenge
        const { data: oppActive, error: oppActiveError } = await fromAny("challenges")
          .select("id")
          .in("status", ["pending", "accepted"])
          .or(`challenger_member_id.eq.${opponentMemberId},opponent_member_id.eq.${opponentMemberId}`)
          .limit(1);
        if (oppActiveError) throw oppActiveError;
        if ((oppActive || []).length > 0) {
          throw new Error("That player already has an active challenge. Try again later.");
        }
      } else if (opponentId) {
        const { data: existing, error: existingError } = await fromAny("challenges")
          .select("id, status")
          .in("status", ["pending", "accepted"])
          .or(`and(challenger_id.eq.${user.id},opponent_id.eq.${opponentId}),and(challenger_id.eq.${opponentId},opponent_id.eq.${user.id})`)
          .limit(1);
        if (existingError) throw existingError;
        if (existing && existing.length > 0) {
          throw new Error("A challenge between you two is already active");
        }

        const { data: oppActive, error: oppActiveError } = await fromAny("challenges")
          .select("id")
          .in("status", ["pending", "accepted"])
          .or(`challenger_id.eq.${opponentId},opponent_id.eq.${opponentId}`)
          .limit(1);
        if (oppActiveError) throw oppActiveError;
        if ((oppActive || []).length > 0) {
          throw new Error("That player already has an active challenge. Try again later.");
        }
      }

      // Insert — the DB trigger populate_challenge_ids handles bi-directional resolution
      const insertPayload: Record<string, any> = {
        challenger_id: user.id,
        proposed_date: proposedDate ?? null,
        status: "pending",
      };
      if (opponentId) insertPayload.opponent_id = opponentId;
      if (challengerMemberId) insertPayload.challenger_member_id = challengerMemberId;
      if (opponentMemberId) insertPayload.opponent_member_id = opponentMemberId;
      if (proposedTime) insertPayload.proposed_time = proposedTime;
      if (minutes) insertPayload.duration_minutes = minutes;
      if (courtId) insertPayload.court_id = courtId;

      const { data, error } = await fromAny("challenges")
        .insert(insertPayload)
        .select()
        .single();
      if (error) throw error;

      // Send notification to opponent — use club_member_id for member-scoped delivery
      if (opponentMemberId || (opponentId && opponentId !== user.id)) {
        try {
          const notifPayload: Record<string, any> = {
            title: "New Challenge!",
            message: `You have been challenged! Proposed: ${proposedDate ? format(new Date(`${proposedDate}T12:00:00`), "EEE d MMM") : "TBD"} at ${proposedTime?.slice(0, 5) || "TBD"}${minutes ? `, ${minutes} min` : ""}.`,
            type: "challenge",
            url: "/challenges",
          };

          if (opponentMemberId) {
            notifPayload.club_member_id = opponentMemberId;
            // user_id will be auto-resolved by the trigger
          }
          if (opponentId && opponentId !== user.id) {
            notifPayload.user_id = opponentId;
          }

          await fromAny("notifications").insert(notifPayload);
        } catch { /* non-critical */ }
      }

      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["challenges"] });
    },
  });
}

export function useUpdateChallengeStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      challengeId,
      status,
      proposedDate,
    }: {
      challengeId: string;
      status: ChallengeStatus;
      proposedDate?: string | null;
    }) => {
      const patch: Record<string, any> = { status };
      if (typeof proposedDate !== "undefined") patch.proposed_date = proposedDate;
      const { data, error } = await supabase
        .from("challenges")
        .update(patch as any)
        .eq("id", challengeId)
        .select()
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Challenge not found or you don't have permission to update it");
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["challenges"] });
      queryClient.invalidateQueries({ queryKey: ["matches"] });
      queryClient.invalidateQueries({ queryKey: ["bookings"] });
      queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
    },
  });
}

export type MatchWithProfiles = {
  id: string;
  player_a: string;
  player_b: string;
  score: string | null;
  game_scores: string | null;
  winner_id: string | null;
  court_id: number | null;
  match_date: string;
  submitted_by: string | null;
  confirmed: boolean;
  disputed: boolean;
  is_friendly?: boolean;
  booking_id?: string | null;
  confirm_a?: boolean;
  confirm_b?: boolean;
  confirmed_by_admin?: boolean;
  confirmed_at?: string | null;
  disputed_by?: string | null;
  disputed_at?: string | null;
  dispute_notes?: string | null;
  dispute_evidence_url?: string | null;
  challenge_id: string | null;
  duration_s?: number | null;
  notes?: string | null;
  created_at: string;
  player_a_name: string;
  player_b_name: string;
};

export function useMatches() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["matches", user?.id],
    queryFn: async () => {
      if (!user) return [] as MatchWithProfiles[];

      const { data: matches, error } = await supabase
        .from("matches")
        .select("*")
        .or(`player_a.eq.${user.id},player_b.eq.${user.id}`)
        .order("match_date", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw error;

      const ids = [...new Set(matches.flatMap((m) => [m.player_a, m.player_b]))];
      const { data: profiles, error: profilesError } = await supabase
        .from("profiles")
        .select("id, name")
        .in("id", ids);
      if (profilesError) throw profilesError;

      const profileMap = new Map(profiles?.map((p) => [p.id, p.name]) || []);

      return matches.map((m) => ({
        ...m,
        player_a_name: profileMap.get(m.player_a) || null,
        player_b_name: profileMap.get(m.player_b) || null,
      })) as MatchWithProfiles[];
    },
    enabled: !!user,
  });
}

export function useCreateMatch() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async ({
      matchId,
      playerA,
      playerB,
      winnerId,
      score,
      matchDate,
      courtId,
      challengeId,
      gameScores,
      durationS,
      notes,
      playerAMemberId,
      playerBMemberId,
      winnerMemberId,
      submittedByMemberId,
      sourceType,
    }: {
      matchId?: string;
      playerA: string;
      playerB: string;
      winnerId: string | null;
      score?: string | null;
      matchDate: string;
      courtId?: number | null;
      challengeId?: string | null;
      gameScores?: string | null;
      durationS?: number | null;
      notes?: string | null;
      playerAMemberId?: string | null;
      playerBMemberId?: string | null;
      winnerMemberId?: string | null;
      submittedByMemberId?: string | null;
      sourceType?: "ladder" | null;
    }) => {
      if (!user) throw new Error("Must be logged in");

      const id = matchId || crypto.randomUUID();

      // Both players have distinct user accounts — needs opponent confirmation
      const bothHaveAccounts = !!playerA && !!playerB && playerA !== playerB;
      const confirmed = !bothHaveAccounts;

      const { data, error } = await supabase
        .from("matches")
        .upsert({
          id,
          player_a: playerA,
          player_b: playerB,
          winner_id: winnerId,
          player_a_member_id: playerAMemberId ?? null,
          player_b_member_id: playerBMemberId ?? null,
          winner_member_id: winnerMemberId ?? null,
          submitted_by_member_id: submittedByMemberId ?? null,
          score: score ?? null,
          match_date: matchDate,
          court_id: courtId ?? null,
          challenge_id: challengeId ?? null,
          game_scores: gameScores ?? null,
          source_type: sourceType ?? null,
          duration_s: durationS ?? null,
          notes: notes ?? null,
          submitted_by: user.id,
          confirmed,
          disputed: false,
        } as any, { onConflict: "id" })
        .select()
        .single();
      if (error) throw error;

      // Note: The DB trigger notify_on_match_events handles notification creation
      // with club_member_id for member-scoped delivery. No client-side insert needed.

      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["matches"] });
      queryClient.invalidateQueries({ queryKey: ["challenges"] });
      queryClient.invalidateQueries({ queryKey: ["club-recent-matches"] });
    },
  });
}

export function useUpdateMatch() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      matchId,
      confirmed,
      disputed,
    }: {
      matchId: string;
      confirmed?: boolean;
      disputed?: boolean;
    }) => {
      // Deprecated: use confirm/dispute RPCs for the new two-party workflow.
      // Keep for backward compatibility where admin UIs may still patch fields.
      const patch: Record<string, boolean> = {};
      if (typeof confirmed === "boolean") patch.confirmed = confirmed;
      if (typeof disputed === "boolean") patch.disputed = disputed;

      const { data, error } = await supabase.from("matches").update(patch as any).eq("id", matchId).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["matches"] });
    },
  });
}

export function useConfirmMatch() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async (matchId: string) => {
      const { error } = await rpc("confirm_match", { match_id: matchId });
      if (error) throw error;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["matches", user?.id] });
      await queryClient.invalidateQueries({ queryKey: ["challenges", user?.id] });
      await queryClient.invalidateQueries({ queryKey: ["profile", user?.id] });
      await queryClient.invalidateQueries({ queryKey: ["ladder"] });
      await queryClient.invalidateQueries({ queryKey: ["admin", "matches"] });
      await queryClient.invalidateQueries({ queryKey: ["admin", "profiles"] });
    },
  });
}

export function useDisputeMatch() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async ({
      matchId,
      notes,
      evidenceUrl,
    }: {
      matchId: string;
      notes?: string | null;
      evidenceUrl?: string | null;
    }) => {
      const { error } = await rpc("dispute_match", {
        match_id: matchId,
        notes: notes ?? null,
        evidence_url: evidenceUrl ?? null,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["matches", user?.id] });
      await queryClient.invalidateQueries({ queryKey: ["challenges", user?.id] });
      await queryClient.invalidateQueries({ queryKey: ["admin", "matches"] });
    },
  });
}

export function useAdminConfirmMatch() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (matchId: string) => {
      const { error } = await rpc("admin_confirm_match", { match_id: matchId });
      if (error) throw error;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["admin", "matches"] });
      await queryClient.invalidateQueries({ queryKey: ["admin", "profiles"] });
      await queryClient.invalidateQueries({ queryKey: ["matches"] });
      await queryClient.invalidateQueries({ queryKey: ["ladder"] });
    },
  });
}

export type IntegrationProvider =
  | "strava"
  | "apple_health"
  | "samsung_health"
  | "huawei_health"
  | "garmin";

export type IntegrationAccount = {
  id: string;
  user_id: string;
  provider: IntegrationProvider;
  provider_user_id: string | null;
  display_name: string | null;
  scopes: string | null;
  status: "connected" | "error" | "disconnected";
  connected_at: string;
  updated_at: string;
};

export function useIntegrations() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["integrations", user?.id],
    queryFn: async () => {
      if (!user) return [] as IntegrationAccount[];
      const { data, error } = await fromAny("integrations_accounts")
        .select("*")
        .eq("user_id", user.id);
      if (error) throw error;
      return (data || []) as unknown as IntegrationAccount[];
    },
    enabled: !!user,
  });
}

export type AppRole = "admin" | "moderator" | "user";

export function useMyRoles() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["my-roles", user?.id],
    queryFn: async () => {
      if (!user) return [] as AppRole[];
      const { data, error } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id);
      if (error) throw error;
      return (data || []).map((r) => r.role) as AppRole[];
    },
    enabled: !!user,
  });
}
