import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { format } from "date-fns";
import { southernAfricaMinutes, southernAfricaToday } from "@/lib/member-pilot";
import { fromExt, rpcExt } from "@/lib/supabase-ext";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useAskFirst } from "@/components/AskFirst";
import { useMinute } from "@/hooks/use-minute";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CalendarClock, Loader2 } from "lucide-react";
import {
  buildSlots,
  champsSlotStarts,
  daySlotBoard,
  isSlotFreeForMatch,
  isChampsReservation,
  timeToMinutes,
  minutesToTime,
  type SelfScheduleMatchLike,
} from "@/lib/tournaments/self-schedule";
import { matchParticipantIds, bookingConflictsWithParticipants, scheduledFixtureBlockers } from "@/lib/tournaments/self-schedule";
import { fixtureScheduleState } from "@/lib/tournaments/fixture-scheduling";


interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  clubId?: string | null;
  match: (SelfScheduleMatchLike & { id: string; booking_id?: string | null }) | null;
  opponentName?: string;
  /** Match length in minutes; falls back to the club's slot size. */
  durationMinutes?: number;
  /** Organiser/admin override — also allows clearing the court & time. */
  canManage?: boolean;
  /**
   * Courts explicitly chosen in tournament setup. When provided (non-empty)
   * only those courts are offered; otherwise external courts are excluded.
   */
  allowedCourtIds?: number[] | null;
  initialSlot?: { date: string; courtId: number; time: string } | null;
}


/**
 * Court picker for a single tournament fixture.
 *
 * Used by players (self-scheduling) and by organisers (authoritative override
 * on any generated fixture — first round, semi-final or final). Saving links
 * the booking to the existing fixture id via `self_schedule_champ_match`, so a
 * reschedule moves the same booking and never creates a duplicate fixture.
 * The final availability re-check happens server-side, so a stale slot is
 * rejected cleanly.
 */
export function ScheduleMatchDialog({
  open,
  onOpenChange,
  clubId,
  match,
  opponentName,
  durationMinutes,
  canManage,
  allowedCourtIds,
  initialSlot,
}: Props) {
  const qc = useQueryClient();
  const [ask, askWindow] = useAskFirst();
  const [date, setDate] = useState<string>(() => {
    const planned = match?.scheduled_date, today = southernAfricaToday();
    return planned && (canManage || planned > today) ? planned : today; // a player can only move it to a day that is still to come
  });
  const [courtId, setCourtId] = useState<number | null>(match?.court_id ?? null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open && initialSlot) { setDate(initialSlot.date); setCourtId(initialSlot.courtId); } }, [open, initialSlot]);


  const { data: club, isFetched: clubChecked } = useQuery({
    queryKey: ["club-booking-window", clubId],
    queryFn: async () => {
      const { data } = await fromExt("clubs")
        .select("booking_slot_minutes, booking_open_time, booking_last_slot_time")
        .eq("id", clubId!)
        .maybeSingle();
      return data as any;
    },
    enabled: !!clubId && open,
  });

  // Tournament games: the server resolves the bookable courts (stage override →
  // selected venue courts → host club's normal courts). The same function guards
  // saving, so the window can never offer a court the booking then refuses.
  const champId: string | null = (match as any)?.champ_id ?? null;
  const { data: resolved } = useQuery({
    queryKey: ["tournament-bookable-courts", champId, (match as any)?.stage ?? null, (match as any)?.round_label ?? null],
    queryFn: async () => {
      const { data, error } = await rpcExt("tournament_bookable_court_ids", {
        _champ: champId, _stage: (match as any)?.stage ?? null, _round_label: (match as any)?.round_label ?? null,
      });
      if (error) throw error;
      return ((data as number[] | null) ?? []).map(Number);
    },
    enabled: !!champId && open,
  });
  const effectiveAllowed = champId ? resolved ?? null : allowedCourtIds;
  const allowedKey = (effectiveAllowed || []).join(",");

  const { data: courts = [] } = useQuery({
    queryKey: ["club-courts-self-schedule", clubId, champId, allowedKey],
    queryFn: async () => {
      const ids = (effectiveAllowed || []).filter((n) => Number.isFinite(n));
      if (champId) {
        if (ids.length === 0) return [];
        const { data } = await fromExt("courts").select("id, name, is_external, club_id").in("id", ids).order("name");
        return (data || []) as Array<{ id: number; name: string; is_external?: boolean; club_id?: string }>;
      }
      let q = fromExt("courts").select("id, name, is_external, club_id").eq("club_id", clubId!);
      if (ids.length > 0) q = q.in("id", ids);
      else q = q.eq("is_external", false);
      const { data } = await q.order("name");
      return (data || []) as Array<{ id: number; name: string; is_external?: boolean; club_id?: string }>;
    },
    enabled: open && (champId ? resolved !== undefined : !!clubId),
  });

  const courtOptions = useMemo(() => {
    if (champId) return courts;
    const allowed = effectiveAllowed && effectiveAllowed.length > 0 ? new Set(effectiveAllowed) : null;
    return courts.filter((court) => {
      if (allowed) return allowed.has(court.id);
      return !court.is_external;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowedKey, courts, champId]);
  // The venue's diary (may differ from the acting admin's club or the owner).
  const bookingClubId = courts.find((c) => c.id === courtId)?.club_id || clubId;

  // GoBook API mode at the venue: "Open" (non-Champs) slots on the day board
  // become real paid GoBook bookings in the player's own name. They are never
  // linked to the fixture — the match still needs its own Club Champs slot.
  const { data: venueGobook } = useQuery({
    queryKey: ["venue-gobook-mode", bookingClubId],
    queryFn: async () => {
      const { data } = await fromExt("clubs")
        .select("uses_gobook, gobook_api_enabled")
        .eq("id", bookingClubId!)
        .maybeSingle();
      return data as { uses_gobook?: boolean; gobook_api_enabled?: boolean } | null;
    },
    enabled: !!bookingClubId && open,
  });
  const gobookApiMode = !!venueGobook?.uses_gobook && !!venueGobook?.gobook_api_enabled;
  const [gobookBooking, setGobookBooking] = useState<string | null>(null);


  useEffect(() => {
    if (courtOptions.length === 0) return;
    if (courtId != null && courtOptions.some((c) => c.id === courtId)) return;

    if (courtId != null) {
      const current = courts.find((c) => c.id === courtId);
      if (current) {
        const replacement = courtOptions.find(
          (c) => String(c.name || "").trim().toLowerCase() === String(current.name || "").trim().toLowerCase(),
        );
        if (replacement) {
          setCourtId(replacement.id);
          return;
        }
      }
    }

    setCourtId(courtOptions[0].id);
  }, [courtOptions, courtId, courts]);

  const { data: bookings = [], isFetching, isError: availabilityError, refetch: refetchBookings } = useQuery({
    queryKey: ["court-bookings-self-schedule", bookingClubId, date, match?.id, durationMinutes],
    queryFn: async () => {
      if (gobookApiMode) {
        const { data: sync, error: syncError } = await supabase.functions.invoke("gobook-api", {
          body: { action: "sync_core_day", club_id: bookingClubId, booking_date: date },
        });
        if (syncError || sync?.error) throw new Error(sync?.error || "Could not verify GoBook availability");
      }
      const { data, error: bookingsError } = await fromExt("bookings")
        .select("id, external_id, court_id, start_time, end_time, status, source, user_id, opponent_id, club_member_id, opponent_member_id, external_booker_name")
        .eq("club_id", bookingClubId!)
        .eq("date", date)
        .eq("status", "active");
      if (bookingsError) throw bookingsError;
      // Scheduled games without a booking row still hold their court.
      const { data: champs, error: champsError } = await fromExt("club_champs").select("id").eq("club_id", bookingClubId!);
      if (champsError) throw champsError;
      const champIds = ((champs || []) as any[]).map((c) => c.id);
      let fixtures: any[] = [];
      if (champIds.length) {
        const { data: fx, error: fixtureError } = await fromExt("club_champs_matches")
          .select("id, court_id, scheduled_time, booking_id, status, player_a_member_id, player_b_member_id, partner_a_member_id, partner_b_member_id")
          .in("champ_id", champIds)
          .eq("scheduled_date", date)
          .not("court_id", "is", null);
        if (fixtureError) throw fixtureError;
        fixtures = (fx || []) as any[];
      }
      const dur = Math.max(15, durationMinutes || Number(club?.booking_slot_minutes) || 45);
      return [...((data || []) as any[]), ...scheduledFixtureBlockers(fixtures, dur, match?.id ?? null)];
    },
    enabled: !!bookingClubId && !!date && open,
    // Keep the board fresh while the dialog is open — slots taken elsewhere
    // (e.g. a GoBook booking) show as taken within half a minute.
    refetchInterval: 30000,
  });

  // Upcoming "Club Championships" holds at the venue. While any exist, players
  // may only book their match into those reserved slots (organisers keep the
  // full picker). Clubs without holds are unaffected.
  const today = southernAfricaToday();
  const { data: reservedDates = [], isFetched: reservedChecked } = useQuery({
    queryKey: ["champs-reserved-dates", bookingClubId, today],
    queryFn: async () => {
      const { data } = await fromExt("bookings")
        .select("date, external_booker_name, user_id, opponent_id, club_member_id, opponent_member_id")
        .eq("club_id", bookingClubId!)
        .eq("status", "active")
        .gte("date", today)
        .ilike("external_booker_name", "club championship%");
      return [...new Set(((data || []) as any[]).filter((b) => isChampsReservation(b)).map((b) => String(b.date)))].sort();
    },
    enabled: !!bookingClubId && open,
  });
  // Organisers also start in Champs-only mode and must opt in to the full list,
  // so nobody books a Champs match outside the reserved slots by accident.
  const [showAllTimes, setShowAllTimes] = useState(false);
  const hasPlayerBlocks = (bookings as any[]).some((b) => String(b.external_id ?? "").includes(":player-block:"));
  const mayShowAllTimes = canManage || hasPlayerBlocks;
  const champsOnly = (gobookApiMode || reservedDates.length > 0) && !(mayShowAllTimes && showAllTimes);
  useEffect(() => {
    if (!gobookApiMode && champsOnly && reservedDates.length > 0 && !reservedDates.includes(date)) setDate(reservedDates[0]);
  }, [gobookApiMode, champsOnly, reservedDates, date]);

  const slotMinutes = Number(club?.booking_slot_minutes) || 60;
  const duration = Math.max(15, durationMinutes || slotMinutes);
  // Club Champs has its own slots: games book into the match-length grid
  // (e.g. 35 minutes), not the club's normal booking slots.
  const stepMinutes = champId && durationMinutes ? duration : slotMinutes;
  const slots = useMemo(
    () => buildSlots(stepMinutes, club?.booking_open_time, club?.booking_last_slot_time),
    [stepMinutes, club?.booking_open_time, club?.booking_last_slot_time],
  );

  const alreadyScheduled = !!match && fixtureScheduleState(match) === "scheduled";
  const pastPlayBy = !!match?.play_by && date > String(match.play_by).slice(0, 10);


  // A player can't book a time that is over, but still the one that runs now. An organiser can record any.
  const minute = useMinute(); // a time that passes while this window is open goes away
  const over = useCallback((time: string, minutes = duration) =>
    !canManage && (date < southernAfricaToday() || (date === southernAfricaToday() && timeToMinutes(time) + minutes <= southernAfricaMinutes())), [canManage, date, duration, minute]); // eslint-disable-line react-hooks/exhaustive-deps
  // The club's own times and slot length must be in before any time is offered.
  const checking = isFetching || (!!clubId && !clubChecked);
  const freeSlots = useMemo(() => {
    if (!courtId) return [];
    return slots.filter((slot) =>
      match && !over(slot)
        ? isSlotFreeForMatch(slot, duration, courtId, match, bookings, match?.booking_id ?? null)
        : false
    );
  }, [slots, duration, courtId, bookings, match, over]);


  // Club Championships holds on any tournament court this day: free for Champs players.
  // The evening's holds merge into one span per court and the Champs' own
  // match-length slots (e.g. 35 minutes) are offered inside it.
  const champsSlots = useMemo(() => {
    if (!match || availabilityError || isFetching) return [] as { courtId: number; courtName: string; time: string; minutes?: number }[];
    const ids = new Set(courtOptions.map((c) => c.id));
    const playerBlocks = (bookings as any[]).filter((b) => ids.has(b.court_id) && String(b.external_id ?? "").includes(":player-block:"));
    const out: { courtId: number; courtName: string; time: string; minutes?: number }[] = [];
    for (const b of playerBlocks) {
      const minutes = Number(String(b.external_id).split(":").at(-1));
      const actual = timeToMinutes(b.end_time) - timeToMinutes(b.start_time);
      if (minutes >= 15 && actual === minutes && isChampsReservation(b) && isSlotFreeForMatch(String(b.start_time).slice(0,5), minutes, b.court_id, match, bookings, match.booking_id)) out.push({ courtId: b.court_id, courtName: courtOptions.find((c) => c.id === b.court_id)?.name || `Court ${b.court_id}`, time: String(b.start_time).slice(0,5), minutes });
    }
    const starts = champsSlotStarts((bookings as any[]).filter((b) => ids.has(b.court_id) && !String(b.external_id ?? "").includes(":player-block:")), duration);
    for (const [court, times] of starts) {
      for (const time of times) {
        if (isSlotFreeForMatch(time, duration, court, match, bookings, match?.booking_id ?? null))
          out.push({ courtId: court, time, courtName: courtOptions.find((c) => c.id === court)?.name || `Court ${court}` });
      }
    }
    return out.filter((slot) => !over(slot.time, (slot as { minutes?: number }).minutes)).sort((a, b) => a.time.localeCompare(b.time) || a.courtName.localeCompare(b.courtName));
  }, [bookings, courtOptions, duration, match, availabilityError, isFetching, over]);

  // Full-day board for Champs-only mode: every normal club slot on every
  // tournament court, marked free-Champs / reserved / taken / open. Open slots
  // are normal paid club bookings (e.g. via GoBook) and are not bookable here.
  const dayBoard = useMemo(() => {
    if (!champsOnly || !match) return [] as { courtId: number; courtName: string; slots: { time: string; status: string }[] }[];
    const normalSlots = buildSlots(slotMinutes, club?.booking_open_time, club?.booking_last_slot_time);
    return courtOptions.map((c) => ({
      courtId: c.id,
      courtName: c.name,
      slots: daySlotBoard(normalSlots, slotMinutes, c.id, bookings as any[], {
        champsFree: new Set(champsSlots.filter((s) => s.courtId === c.id).map((s) => s.time)),
        ignoreBookingId: match?.booking_id ?? null,
      }),
    }));
  }, [champsOnly, match, slotMinutes, club?.booking_open_time, club?.booking_last_slot_time, courtOptions, bookings, champsSlots]);

  // The players' own existing bookings that day. Times overlapping them are
  // hidden (the server refuses them too), so say why instead of silently
  // leaving a gap — e.g. a player's earlier GoBook booking at 18:00. Each can
  // be explicitly linked to the fixture instead: the booking stays the
  // player's own paid booking, the fixture just displays its court and time.
  const playerClashes = useMemo(() => {
    if (!match) return [] as { id: string; time: string; court: string; source: string }[];
    const ids = matchParticipantIds(match);
    return (bookings as any[])
      .filter((b) => b.id !== match.booking_id && bookingConflictsWithParticipants(b, ids))
      .map((b) => ({
        id: String(b.id),
        time: `${String(b.start_time).slice(0, 5)}–${String(b.end_time).slice(0, 5)}`,
        court: courts.find((c) => c.id === b.court_id)?.name || `Court ${b.court_id}`,
        source: String(b.source ?? ""),
      }))
      .sort((x, y) => x.time.localeCompare(y.time));
  }, [bookings, match, courts]);

  const selectedCourtId = courtId;
  const bookQuestion = (court: number, time: string) =>
    `Book ${courts.find((c) => c.id === court)?.name || `Court ${court}`} on ${format(new Date(`${date}T00:00:00`), "EEE d MMM")} at ${time.slice(0, 5)}?`;
  // When the fixture is linked to the player's own paid booking (e.g. GoBook),
  // clearing only unlinks it — the booking itself is never cancelled.
  const linkedIsPersonal = !!(bookings as any[]).find((b) => b.id === match?.booking_id && b.source && b.source !== "club_event");
  const confirm = async (time: string, courtOverride?: number, blockMinutes?: number) => {
    const courtId = courtOverride ?? selectedCourtId;
    if (!match || !courtId) return;
    if (courtOptions.length > 0 && !courtOptions.some((c) => c.id === courtId)) {
      toast.error("That court is not available for this tournament.");
      return;
    }
    // One tap on a time is easily a mistake. An organiser places many games in a row, so isn't asked.
    if (!canManage && !(await ask({ title: bookQuestion(courtId, time), text: `${opponentName ? `Your game against ${opponentName}. ` : ""}Both players are notified.`, yes: "Book" }))) return;
    if (over(time, blockMinutes)) {
      toast.error("That time is over. Please pick another one.");
      return;
    }

    setSaving(true);
    try {
      const normalizedTime = time.length === 5 ? time : time.slice(0, 5);
      // The opponent may have booked while this window was open. Going on would move that booking without either knowing.
      const [fresh, now] = await Promise.all([refetchBookings(), canManage ? null : fromExt("club_champs_matches").select("booking_id, scheduled_date, scheduled_time, court_id").eq("id", match.id).maybeSingle()]);
      if (fresh.error || now?.error) throw fresh.error || now?.error;
      const { booking_id: booked, scheduled_date: on, scheduled_time: at, court_id: court } = now?.data || {};
      // Moving a game keeps its booking, so the day, time and court count too.
      if (booked && (booked !== match.booking_id || on !== match.scheduled_date || at?.slice(0, 5) !== match.scheduled_time?.slice(0, 5) || court !== match.court_id)) {
        const courtName = courts.find((c) => c.id === court)?.name;
        toast.error(`This game has just been booked${on ? `: ${format(new Date(`${on}T00:00:00`), "EEE d MMM")}${at ? ` at ${at.slice(0, 5)}` : ""}` : ""}${courtName ? `, ${courtName}` : ""}.`);
        invalidateAll();
        onOpenChange(false);
        return;
      }
      const freshBookings = (fresh.data || []) as any[];
      if (gobookApiMode && !champsSlotStarts(freshBookings, duration).get(courtId)?.includes(normalizedTime)) {
        toast.error("No free Club Champs reservation remains at that time.");
        return;
      }
      const stillFree = isSlotFreeForMatch(
        normalizedTime,
        blockMinutes ?? duration,
        courtId,
        match,
        freshBookings,
        match?.booking_id ?? null,
      );
      if (!stillFree) {
        toast.error("That slot is no longer available. Please pick another time.");
        qc.invalidateQueries({ queryKey: ["court-bookings-self-schedule", clubId, date] });
        return;
      }

      const { error } = await rpcExt("self_schedule_champ_match", {
        p_match_id: match.id,
        p_court_id: courtId,
        p_date: date,
        p_time: `${normalizedTime}:00`,
        p_duration_minutes: blockMinutes ?? duration,
      });
      if (error) {
        toast.error(error.message || "Could not book that slot — please try another one.");
        qc.invalidateQueries({ queryKey: ["court-bookings-self-schedule"] });
        return;
      }
      toast.success(
        alreadyScheduled
          ? "Match rescheduled — the court booking was moved."
          : "Match scheduled — both players have been notified.",
      );
      invalidateAll();
      onOpenChange(false);
    } catch (error: any) {
      toast.error(error?.message || "Could not book that slot — please try another one.");
    } finally {
      setSaving(false);
    }
  };

  /**
   * Book an "Open" (non-Champs) slot as a normal paid GoBook booking in the
   * player's own name. Deliberately separate from `confirm`: this never
   * touches the fixture — the match still needs its own Club Champs slot.
   */
  const bookViaGobook = async (court: number, time: string) => {
    if (!bookingClubId) return;
    if (!(await ask({ title: bookQuestion(court, time), text: "This is a normal paid booking in your own name.", yes: "Book" }))) return;
    if (over(time, slotMinutes)) {
      toast.error("That time is over. Please pick another one.");
      return;
    }
    const key = `${court}-${time}`;
    setGobookBooking(key);
    try {
      const start = time.slice(0, 5);
      const end = minutesToTime(timeToMinutes(start) + slotMinutes);
      const { data, error } = await supabase.functions.invoke("gobook-api", {
        body: {
          action: "book",
          club_id: bookingClubId,
          court_id: court,
          booking_date: date,
          start_time: start,
          end_time: end,
          notes: "Booked via SquashHub",
        },
      });
      if (error) {
        const context = (error as { context?: Response }).context;
        const details = context ? await context.clone().json().catch(() => null) : null;
        throw new Error(details?.error || error.message);
      }
      const result = data as any;
      if (result?.error) {
        throw new Error(
          result.needsLink
            ? "Your GoBook account isn't linked yet — ask a club admin to link it under Club Admin → Courts."
            : result.error,
        );
      }
      toast.success(
        result?.alreadyBooked
          ? `You already have this slot in GoBook at ${start}.`
          : `Booked via GoBook at ${start} — your own paid booking. To play this fixture in it, tap "Use for this fixture" next to your booking below.`,
      );
      // Mirror the new GoBook booking into the club calendar so the board
      // shows it as taken straight away.
      await supabase.functions
        .invoke("gobook-api", { body: { action: "sync_core_day", club_id: bookingClubId, booking_date: date } })
        .catch(() => null);
      // Reschedule: move the fixture onto the new booking so the old Club
      // Champs slot is released straight away (never left double-booked).
      if (match && !result?.alreadyBooked) {
        const { data: fresh } = await supabase
          .from("bookings")
          .select("id")
          .eq("club_id", bookingClubId)
          .eq("court_id", court)
          .eq("date", date)
          .eq("start_time", `${start}:00`)
          .eq("status", "active")
          .eq("source", "gobook")
          .order("created_at", { ascending: false })
          .limit(1);
        const newId = (fresh as any[])?.[0]?.id;
        if (newId) {
          const { error: linkErr } = await rpcExt("link_booking_to_champ_match", { p_match_id: match.id, p_booking_id: newId });
          if (!linkErr) {
            toast.success("Fixture moved to your new booking — the old Club Champs slot has been released.");
            invalidateAll();
          }
        }
      }
      qc.invalidateQueries({ queryKey: ["court-bookings-self-schedule"] });
      qc.invalidateQueries({ queryKey: ["bookings"] });
      qc.invalidateQueries({ queryKey: ["my-bookings"] });
    } catch (e: any) {
      toast.error(e?.message || "GoBook rejected the booking");
    } finally {
      setGobookBooking(null);
    }
  };

  /**
   * Explicitly link one of the player's own bookings (e.g. a paid GoBook
   * booking) to this fixture. The fixture displays the booking's court and
   * time and follows it if it moves; the booking stays the player's own paid
   * booking and is never cancelled by clearing or moving the fixture.
   */
  const linkBooking = async (bookingId: string) => {
    if (!match) return;
    setSaving(true);
    try {
      const { error } = await rpcExt("link_booking_to_champ_match", {
        p_match_id: match.id,
        p_booking_id: bookingId,
      });
      if (error) {
        toast.error(error.message || "Could not link that booking to the fixture.");
        return;
      }
      toast.success(
        "Fixture linked — it now shows your booking's court and time. The booking stays your own paid booking.",
      );
      invalidateAll();
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ["tournaments-all-matches"] });
    qc.invalidateQueries({ queryKey: ["champ-booking-reminder"] });
    qc.invalidateQueries({ queryKey: ["my-champ-matches-dashboard"] });
    qc.invalidateQueries({ queryKey: ["club-champ-matches"] });
    qc.invalidateQueries({ queryKey: ["court-bookings-self-schedule"] });
    qc.invalidateQueries({ queryKey: ["bookings"] });
    qc.invalidateQueries({ queryKey: ["my-bookings"] });
  };

  const clearSlot = async () => {
    if (!match) return;
    setSaving(true);
    const { error } = await rpcExt("unschedule_champ_match", { p_match_id: match.id });
    setSaving(false);
    if (error) {
      toast.error(error.message || "Could not clear this match's court and time.");
      return;
    }
    toast.success("Court and time cleared — the fixture and any result are unchanged.");
    invalidateAll();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[90vh] flex flex-col overflow-hidden">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <CalendarClock className="w-4 h-4" />{" "}
            {alreadyScheduled ? "Reschedule your court booking" : "Make your court booking"}
          </DialogTitle>
          <DialogDescription className="text-xs">
            {opponentName ? <>vs {opponentName}. </> : null}
            Pick a court and time to book it. Both players are notified.
            {match?.play_by && <> Play by {format(new Date(`${String(match.play_by).slice(0, 10)}T00:00:00`), "EEE d MMM")}.</>}
          </DialogDescription>
        </DialogHeader>


        <div className="space-y-3 overflow-y-auto pr-1">
          {hasPlayerBlocks && <p className="rounded border border-border bg-muted/40 p-2 text-xs">Use a free tournament slot below for no light fee. Other available times have normal light fees.</p>}
          <div className="space-y-1">
            <Label className="text-xs">Date</Label>
            {champsOnly && !gobookApiMode && reservedDates.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {reservedDates.map((d) => (
                  <Button key={d} type="button" size="sm" variant={date === d ? "default" : "outline"} className="h-11 text-sm sm:h-9" onClick={() => setDate(d)}>
                    {format(new Date(`${d}T00:00:00`), "EEE d MMM")}
                  </Button>
                ))}
              </div>
            ) : (
            <Input
              type="date"
              value={date}
              min={southernAfricaToday()}
              onChange={(e) => e.target.value && setDate(e.target.value)}
              className="h-11 text-sm sm:h-9"
            />
            )}
            {pastPlayBy && (
              <p className="text-[11px] text-amber-600 dark:text-amber-400">
                This is after the round's play-by date ({match?.play_by}). You can still book, but let the organiser
                know so the round isn't closed without your result.
              </p>
            )}
          </div>


          {playerClashes.length > 0 && (
            <div className="rounded-md border border-border bg-muted/40 p-2 text-[11px]" data-testid="player-clash-note" role="note">
              <p className="font-semibold">A player in this match already has a booking this day</p>
              <ul className="mt-1 space-y-1">
                {playerClashes.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-2">
                    <span className="tabular-nums">{c.time} · {c.court}{c.source === "gobook" ? " · GoBook" : ""}</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={saving}
                      className="h-11 px-2.5 text-xs sm:h-8"
                      onClick={() => linkBooking(c.id)}
                    >
                      Use for this fixture
                    </Button>
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-muted-foreground">
                Times that overlap these are not offered as free slots. "Use for this fixture" makes the fixture show
                that booking's court and time — the booking stays your own paid booking and is never cancelled if the
                fixture is moved or cleared.
              </p>
            </div>
          )}

          {champsSlots.length > 0 && (
            <div className="space-y-1 rounded-md border border-primary/40 bg-primary/5 p-2">
              <Label className="text-xs font-semibold">Club Champs slots — free</Label>
              <p className="text-[11px] text-muted-foreground">
                These free slots are shared by all play-by categories. Tap one to book it for your match; once booked, it is no longer available to anyone else and will show your names.
              </p>
              <div className="grid grid-cols-2 gap-1.5 [&>button]:h-11 [&>button]:text-sm sm:max-h-48 sm:overflow-y-auto sm:[&>button]:h-9">
                {champsSlots.map((s) => (
                  <Button
                    key={`${s.courtId}-${s.time}`}
                    type="button"
                    size="sm"
                    disabled={saving || isFetching}
                    className="h-7 text-xs"
                    onClick={() => confirm(s.time, s.courtId, s.minutes)}
                  >
                    {s.time} · {s.courtName}{s.minutes ? ` · ${s.minutes} min` : ""}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {champsOnly && champsSlots.length === 0 && (
            <p className="text-xs text-muted-foreground">
              {isFetching ? "Checking availability…" : "No free Club Champs slots available on this day."}
            </p>
          )}
          {champsOnly && dayBoard.length > 0 && (
            <div className="space-y-1.5 rounded-md border border-border p-2" data-testid="champs-day-board">
              <Label className="text-xs font-semibold">All slots this day</Label>
              <p className="text-[11px] text-muted-foreground">
                Free Champs slots are highlighted — tap one to book it for the fixture.
                {gobookApiMode
                  ? " \"Open\" slots are normal paid bookings — tap one to book it via GoBook in your own name. It stays your personal booking and does not schedule this fixture."
                  : " \"Open\" slots are normal paid bookings through the club's usual booking system and can't be booked here."}
              </p>
              {dayBoard.map((court) => (
                <div key={court.courtId} className="space-y-1">
                  <p className="text-[11px] font-medium text-muted-foreground">{court.courtName}</p>
                  <div className="flex flex-wrap gap-1">
                    {court.slots.map((s) =>
                      s.status === "champs-free" ? (
                        <Button
                          key={s.time}
                          type="button"
                          size="sm"
                          disabled={saving}
                          className="h-6 px-1.5 text-[10px]"
                          onClick={() => confirm(s.time, court.courtId)}
                        >
                          {s.time} Free
                        </Button>
                      ) : s.status === "open" && gobookApiMode && !over(s.time, slotMinutes) ? (
                        <Button
                          key={s.time}
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={saving || gobookBooking !== null}
                          className="h-6 px-1.5 text-[10px]"
                          onClick={() => bookViaGobook(court.courtId, s.time)}
                        >
                          {gobookBooking === `${court.courtId}-${s.time}` ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            `${s.time} Book`
                          )}
                        </Button>
                      ) : (
                        <span
                          key={s.time}
                          className={
                            s.status === "taken"
                              ? "inline-flex h-6 items-center rounded-md bg-muted px-1.5 text-[10px] text-muted-foreground line-through"
                              : s.status === "champs"
                                ? "inline-flex h-6 items-center rounded-md border border-primary/40 px-1.5 text-[10px] text-muted-foreground"
                                : "inline-flex h-6 items-center rounded-md border border-border px-1.5 text-[10px] text-muted-foreground"
                          }
                        >
                          {s.time} {s.status === "taken" ? "Taken" : s.status === "champs" ? "Champs" : "Open"}
                        </span>
                      ),
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
          {champsOnly && (
            <p className="text-[11px] text-muted-foreground">
              Club Champs matches can only be booked in the slots the club reserved. Contact the organiser if none suit you.
            </p>
          )}
          {mayShowAllTimes && reservedDates.length > 0 && (
            <Button type="button" variant="link" size="sm" className="h-auto p-0 text-[11px]" onClick={() => setShowAllTimes((v) => !v)}>
              {showAllTimes ? "Show only Club Champs slots" : hasPlayerBlocks ? "Show other times — normal light fees apply" : "Organiser: show all courts and times"}
            </Button>
          )}

          {!champsOnly && !reservedChecked && !!bookingClubId && (
            <p className="text-xs text-muted-foreground">Checking Club Champs slots…</p>
          )}
          {!champsOnly && (reservedChecked || !bookingClubId) && (<>
          <div className="space-y-1">
            <Label className="text-xs">Court</Label>
            <div className="flex flex-wrap gap-1.5">
              {courtOptions.map((c) => (
                <Button
                  key={c.id}
                  type="button"
                  size="sm"
                  variant={courtId === c.id ? "default" : "outline"}
                  className="h-11 text-sm sm:h-9"
                  onClick={() => setCourtId(c.id)}
                >
                  {c.name}
                </Button>
              ))}
              {courtOptions.length === 0 && (
                <span className="text-xs text-muted-foreground">No courts configured for this club.</span>
              )}
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs">Available times</Label>
            {!courtId ? (
              <p className="text-xs text-muted-foreground">Choose a court first.</p>
            ) : checking ? (
              <p className="text-xs text-muted-foreground flex items-center gap-1">
                <Loader2 className="w-3 h-3 animate-spin" /> Checking availability…
              </p>
            ) : freeSlots.length === 0 ? (
              <p className="text-xs text-muted-foreground">No free slots on this court that day — try another date or court.</p>
            ) : (
              <div className="grid grid-cols-4 gap-1.5 sm:max-h-56 sm:overflow-y-auto">
                {freeSlots.map((s) => (
                  <Button
                    key={s}
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={saving}
                    className="h-11 text-sm sm:h-9"
                    onClick={() => confirm(s)}
                  >
                    {s}
                  </Button>
                ))}
              </div>
            )}
          </div>
          </>)}

          {alreadyScheduled && (
            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={saving}
                className="h-11 text-sm sm:h-9 text-destructive hover:text-destructive"
                onClick={clearSlot}
                title={linkedIsPersonal
                  ? "Remove the court and time — your paid booking stays active and is simply unlinked"
                  : "Remove the court and time — the fixture and any result are kept"}
              >
                Clear court & time
              </Button>
            </div>
          )}


        </div>
        {askWindow}
      </DialogContent>
    </Dialog>
  );
}
