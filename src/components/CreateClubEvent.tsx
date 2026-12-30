import { courtSlots, includedCourtSlots } from "@/lib/bookings/court-slots";
import { invitationsToRemove } from "@/lib/events/invitation-scope";
import { eventCourtIsReleased } from "@/lib/events/event-court-rebooking";
import { EventCourtReleaseDialog } from "@/components/EventCourtReleaseDialog";
import { useState, useMemo, useEffect, useRef } from "react";
import { lightFeeChoices, memberEventOccurrences, memberEventsPerMonth, memberMayCreateEvents, occurrenceOptions } from "@/lib/events/member-event-rules";
import { sendWhatsApp } from "@/lib/whatsapp-send";
import { useWhatsAppEnabled } from "@/hooks/use-whatsapp-enabled";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CalendarPlus, CalendarDays, CalendarOff, Pause, Play, Loader2, Users, Trash2, Check, X, ChevronRight, ChevronLeft, Pencil, Info, Send, LogOut, LayoutGrid } from "lucide-react";

import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { useAuth } from "@/contexts/AuthContext";
import { useClubContext } from "@/contexts/ClubContext";
import { useMemberContext } from "@/contexts/MemberContext";
import { useIsClubAdmin } from "@/hooks/use-club";
import { useHasPermission } from "@/hooks/use-club-permissions";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { EventLightsAttendancePrompt } from "@/components/EventLightsAttendance";
import { eventAlreadyHoldsSlot } from "@/lib/events/event-court-rebooking";
import { dashboardEventDetailPath, dashboardEventVisible } from "@/lib/events/dashboard-visibility";
import { EventGuestPicker, loadEventGuests, syncEventGuests, type EventGuestPlayer } from "@/components/EventGuests";
import { cn } from "@/lib/utils";
import { format, addDays, addWeeks, addMonths, addYears } from "date-fns";
import { Calendar as CalendarPicker } from "@/components/ui/calendar";
import { Link } from "react-router-dom";
import { PlayerEventInvitations } from "@/components/PlayerEventInvitations";

const fromExt = (table: string) => (supabase as any).from(table);

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const EVENT_TYPES = [
  { value: "social", label: "Social", adminOnly: false },
  { value: "coaching", label: "Coaching", adminOnly: true },
  { value: "training", label: "Training", adminOnly: true },
  { value: "league", label: "League", adminOnly: true },
  { value: "other", label: "Other", adminOnly: false },
];

const RECURRENCE_OPTIONS = [
  { value: "once", label: "Once (no repeat)" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "yearly", label: "Yearly" },
];

const REMINDER_OPTIONS = [
  { value: "0", label: "No reminder" },
  { value: "24", label: "24 hours before" },
  { value: "36", label: "36 hours before (morning of the day before)" },
  { value: "48", label: "48 hours before" },
  { value: "72", label: "72 hours before" },
];

type BookingFailure = { row: any; message: string };

function describeSlot(row: any, courtNames: Record<number, string>) {
  const court = courtNames[row.court_id] || `Court ${row.court_id}`;
  return `${court} · ${row.date} · ${String(row.start_time).slice(0, 5)}–${String(row.end_time).slice(0, 5)}`;
}

function reasonFor(message: string) {
  const m = (message || "").toLowerCase();
  if (m.includes("duplicate") || m.includes("no_double_booking") || m.includes("unique"))
    return "already booked by someone else";
  if (m.includes("row-level security") || m.includes("permission") || m.includes("policy"))
    return "not allowed for your account";
  if (m.includes("peak") || m.includes("cap") || m.includes("limit"))
    return "blocked by the club booking limit";
  if (m.includes("suspend")) return "member is suspended";
  return message || "unknown error";
}

/** Show a clear, actionable warning when court bookings could not be made. */
function reportBookingFailures(
  failures: BookingFailure[],
  total: number,
  courtNames: Record<number, string>,
) {
  if (failures.length === 0) return;
  const lines = failures.slice(0, 6).map((f) => `• ${describeSlot(f.row, courtNames)} — ${reasonFor(f.message)}`);
  if (failures.length > 6) lines.push(`• +${failures.length - 6} more slot(s)`);

  const allFailed = failures.length === total;
  const fix = [
    "",
    "What to do:",
    "1. Open Bookings for those dates and cancel/move the clashing booking.",
    "2. Or change the event time, or pick different courts.",
    "3. Then edit the event and save again to re-book the courts.",
  ].join("\n");

  const description = [...lines, fix].join("\n");

  if (allFailed) {
    toast.error("No court bookings could be made", { description, duration: 30000, closeButton: true });
  } else {
    toast.warning(`${failures.length} of ${total} court slots could not be booked`, {
      description,
      duration: 30000,
      closeButton: true,
    });
  }
}

/* ---------- Peak-hour helpers (mirror the Bookings page rules) ---------- */

function timeToMin(t: string) {
  const [h, m] = String(t).slice(0, 5).split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function peakWindowFor(club: any, dateStr: string) {
  const d = new Date(dateStr + "T00:00:00");
  const weekend = d.getDay() === 0 || d.getDay() === 6;
  const start = String(club?.[weekend ? "peak_weekend_start" : "peak_weekday_start"] ?? (weekend ? "08:00:00" : "16:00:00")).slice(0, 5);
  const end = String(club?.[weekend ? "peak_weekend_end" : "peak_weekday_end"] ?? (weekend ? "12:00:00" : "19:00:00")).slice(0, 5);
  return { ps: timeToMin(start), pe: timeToMin(end), label: `${start}–${end}` };
}

/** Minutes of the event window that fall inside / outside peak hours. */
function splitPeakMinutes(club: any, dateStr: string, startT: string, endT: string) {
  const s = timeToMin(startT);
  const e = timeToMin(endT);
  const { ps, pe, label } = peakWindowFor(club, dateStr);
  const peak = Math.max(0, Math.min(e, pe) - Math.max(s, ps));
  return { peak, offPeak: Math.max(0, e - s - peak), peakLabel: label };
}




// Recurring events: a Yes/No answer belongs to one week. Statuses shown on the
// card come from the next upcoming occurrence, falling back to the series row.
async function nextInstanceStatuses(eventIds: string[], memberIds?: string[]) {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Johannesburg" });
  const { data: inst } = await fromExt("club_event_instances")
    .select("id, event_id, instance_date")
    .in("event_id", eventIds).eq("status", "scheduled").gte("instance_date", today)
    .order("instance_date", { ascending: true });
  const nextByEvent = new Map<string, string>();
  for (const i of (inst || []) as any[]) if (!nextByEvent.has(i.event_id)) nextByEvent.set(i.event_id, i.id);
  const out = new Map<string, { status: string; rsvpId: string }>();
  const ids = [...nextByEvent.values()];
  if (!ids.length) return out;
  let q = fromExt("club_event_instance_rsvps").select("id, instance_id, club_member_id, status").in("instance_id", ids);
  if (memberIds) q = q.in("club_member_id", memberIds);
  const { data } = await q;
  const evByInst = new Map([...nextByEvent].map(([e, i]) => [i, e]));
  for (const r of (data || []) as any[]) out.set(`${evByInst.get(r.instance_id)}:${r.club_member_id}`, { status: r.status, rsvpId: r.id });
  return out;
}

export function CreateClubEvent({ onClose, dashboardMember, editEvent, showDashboardInvitations = true }: { onClose?: () => void; dashboardMember?: { memberId: string | null; userId: string | null }; editEvent?: any; showDashboardInvitations?: boolean }) {
  const { user } = useAuth();
  const { club } = useClubContext();
  const { activeMember, isAdmin } = useMemberContext();
  const isFullAdmin = useIsClubAdmin();
  const canBypassBookingLimits = useHasPermission("bookings_unlimited");
  const canBypassNonPeak = useHasPermission("bookings_unlimited_non_peak");
  const canManageEvents = useHasPermission("events");
  const adminBypass = isAdmin || isFullAdmin || canBypassBookingLimits || canBypassNonPeak;
  // Ordinary members may create events too, within the club's own limits
  // (Courts → booking rules); the database enforces the same limits on save.
  const eventsUnlimited = adminBypass || canManageEvents;
  const maxMemberOccurrences = memberEventOccurrences(club as any);
  const canCreateEvents = eventsUnlimited || memberMayCreateEvents(club as any, (activeMember as any)?.role);
  const occurrenceChoices = occurrenceOptions(eventsUnlimited, maxMemberOccurrences);
  const recurrenceChoices = occurrenceChoices.length > 0 ? RECURRENCE_OPTIONS : RECURRENCE_OPTIONS.filter((r) => r.value === "once");
  const { data: myClubData } = useQuery({
    queryKey: ["my-club-fallback", user?.id],
    queryFn: async () => {
      if (!user?.id) return null;
      // Deterministic: earliest joined membership (matches useMyClub), so users
      // who belong to more than one club always land on the same club context.
      const { data } = await (supabase as any)
        .from("club_members")
        .select("club_id, joined_at")
        .eq("user_id", user.id)
        .order("joined_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      return data?.club_id as string | null;
    },
    enabled: !club?.id && !(activeMember as any)?.club_id && !!user?.id,
    staleTime: 5 * 60 * 1000,
  });
  const queryClient = useQueryClient();
  const clubId = club?.id || (activeMember as any)?.club_id || myClubData || null;
  // Clubs on SquashHub court lighting always switch event lights on automatically (no choice).
  const clubLightsAuto = !!(club as any)?.lights_integration_enabled;
  const whatsappEnabled = useWhatsAppEnabled(clubId);
  // Club-billed WhatsApp is an admin-only channel. Ordinary members can still
  // invite over WhatsApp, but from their own number via a wa.me share link.
  const canUseClubWhatsApp = whatsappEnabled && adminBypass;

  /** wa.me draft a member sends from their own number (no club cost). */
  const buildOwnWhatsAppShareUrl = () => {
    const when = form.event_date
      ? format(new Date(form.event_date), "EEE d MMM")
      : "";
    const lines = [
      `You're invited to "${form.title || "a squash event"}"`,
      [when, form.start_time].filter(Boolean).join(" at "),
      club?.name ? `at ${club.name}` : "",
      "",
      "Open the SquashHub app to RSVP.",
    ].filter(Boolean);
    return `https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`;
  };


  const [createOpen, setCreateOpen] = useState(!!onClose);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  // True right after loading a saved event, so the automatic "tick everyone in
  // this league/category" helpers don't overwrite the saved guest list.
  const skipScopePretick = useRef(false);
  // Invitations saved on the event being edited; null until they have loaded.
  const savedInviteeIds = useRef<string[] | null>(null);
  const [step, setStep] = useState(1);
  const [deleteBookings, setDeleteBookings] = useState(true);
  // Event whose individual dates the organiser is managing (skip a week)
  const [skipEvent, setSkipEvent] = useState<any>(null);
  const [courtReleaseEvent, setCourtReleaseEvent] = useState<any>(null);
  const [memberSearch, setMemberSearch] = useState("");
  const [guestPlayers, setGuestPlayers] = useState<EventGuestPlayer[]>([]);

  const [form, setForm] = useState({
    title: "",
    description: "",
    event_type: "social",
    event_date: format(new Date(), "yyyy-MM-dd"),
    start_time: "18:00",
    end_time: "19:00",
    recurrence: "once",
    num_instances: 12,
    reminder_hours: "48",
    invite_scope: "all",
    invite_scope_id: "",
    selected_member_ids: [] as string[],
    notify_push: true,
    notify_email: true,
    notify_whatsapp: false,
    allow_self_join: false,
    /** Only when the organiser explicitly asks for it does saving send messages. */
    notify_on_change: false,
    light_fee_split: "creator",
    creator_shares_light_fees: true,
    is_club_booking: false,
    booking_member_ids: [] as string[],
    reserve_courts: "" as "" | "yes" | "no",
    court_ids: [] as number[],
  });
  const lightsAutoOn = clubLightsAuto;

  const { data: slotSettings, isLoading: slotSettingsLoading } = useQuery({
    queryKey: ["event-court-slot-settings", clubId],
    queryFn: async () => {
      const { data, error } = await supabase.from("clubs")
        .select("booking_slot_minutes, booking_open_time, booking_last_slot_time")
        .eq("id", clubId!).single();
      if (error) throw error;
      return data;
    },
    enabled: !!clubId,
  });
  const eventSlots = useMemo(() => slotSettings ? courtSlots(slotSettings) : [], [slotSettings]);
  const includedSlots = includedCourtSlots(eventSlots, form.start_time, form.end_time);
  const validSlotRange = includedSlots.length > 0;
  // Only new drafts get an aligned starting suggestion; saved events are never rewritten on viewing.
  useEffect(() => {
    if (!createOpen || editingEventId || !eventSlots.length) return;
    setForm(f => {
      if (includedCourtSlots(eventSlots, f.start_time, f.end_time).length) return f;
      const suggested = eventSlots.find(s => s.start >= f.start_time) || eventSlots[eventSlots.length - 1];
      return { ...f, start_time: suggested.start, end_time: suggested.end };
    });
  }, [createOpen, editingEventId, eventSlots]);

  // Fetch courts
  const { data: courts } = useQuery({
    queryKey: ["courts-list", clubId],
    queryFn: async () => {
      const { data, error } = await supabase.from("courts").select("id, name").eq("club_id", clubId!).eq("is_external", false).order("id");
      if (error) throw error;
      return (data || []) as { id: number; name: string }[];
    },
    enabled: !!clubId,
  });

  // Fetch club members
  const { data: members } = useQuery({
    queryKey: ["club-members-list", clubId],
    queryFn: async () => {
      const { data, error } = await supabase.from("club_members").select("id, name, user_id, role, home_club_name").eq("club_id", clubId!).order("name");
      if (error) throw error;
      return (data || []) as { id: string; name: string | null; user_id: string | null; role: string; home_club_name: string | null }[];
    },
    enabled: !!clubId,
  });

  // Fetch fee categories
  const { data: feeCategories } = useQuery({
    queryKey: ["fee-categories", clubId],
    queryFn: async () => {
      const { data, error } = await supabase.from("member_fee_categories").select("id, name").eq("club_id", clubId!).order("sort_order");
      if (error) throw error;
      return (data || []) as { id: string; name: string }[];
    },
    enabled: !!clubId && form.invite_scope === "category",
  });

  // Fetch leagues
  const { data: leagues } = useQuery({
    queryKey: ["leagues", clubId],
    queryFn: async () => {
      const { data, error } = await supabase.from("leagues").select("id, name").eq("club_id", clubId!).is("archived_at", null).order("name");
      if (error) throw error;
      return (data || []) as { id: string; name: string }[];
    },
    enabled: !!clubId && form.invite_scope === "league",
  });

  // Member IDs matching the selected league (pre-tick in checklist)
  const { data: leagueMemberIds } = useQuery({
    queryKey: ["league-member-ids", form.invite_scope_id],
    queryFn: async () => {
      const { data, error } = await fromExt("member_league_registrations")
        .select("club_member_id")
        .eq("league_id", form.invite_scope_id);
      if (error) throw error;
      return (data || []).map((r: any) => r.club_member_id as string);
    },
    enabled: form.invite_scope === "league" && !!form.invite_scope_id,
  });

  // Member IDs matching the selected fee category (pre-tick in checklist)
  const { data: categoryMemberIds } = useQuery({
    queryKey: ["category-member-ids", clubId, form.invite_scope_id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("club_members")
        .select("id")
        .eq("club_id", clubId!)
        .eq("fee_category_id", form.invite_scope_id);
      if (error) throw error;
      return (data || []).map((r: any) => r.id as string);
    },
    enabled: form.invite_scope === "category" && !!form.invite_scope_id && !!clubId,
  });

  // Fetch existing club events (for display below the create button)
  const { data: events, isLoading: eventsLoading } = useQuery({
    queryKey: ["club-events", clubId],
    queryFn: async () => {
      const { data, error } = await fromExt("club_events")
        .select("*, club_event_courts(court_id)")
        .eq("club_id", clubId!)
        // Paused events stay visible to the organiser so they can resume them;
        // reminders/invites skip them because the reminders job only looks at
        // status = 'active'.
        .in("status", ["active", "paused"])
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    },
    enabled: !!clubId,
  });

  // Filter out events whose last instance has already ended (past events)
  const upcomingEvents = useMemo(() => {
    const now = new Date();
    return (events || []).filter((e: any) => {
      if (!e.start_date) return true;
      const endTime = String(e.end_time || "23:59").slice(0, 5);
      const start = new Date(`${e.start_date}T00:00:00`);
      const count = Math.max(1, Number(e.num_instances) || 1);
      const rec = e.recurrence || "once";
      const last = new Date(start);
      if (rec === "weekly") last.setDate(last.getDate() + (count - 1) * 7);
      else if (rec === "monthly") last.setMonth(last.getMonth() + (count - 1));
      else if (rec === "yearly") last.setFullYear(last.getFullYear() + (count - 1));
      const [hh, mm] = endTime.split(":").map(Number);
      last.setHours(hh || 23, mm || 59, 59, 999);
      return last >= now;
    });
  }, [events]);

  // Get RSVP counts + confirmed member names
  const eventIds = useMemo(() => upcomingEvents.map((e: any) => e.id), [upcomingEvents]);
  const { data: rsvpData } = useQuery({
    queryKey: ["club-event-rsvps-data", eventIds.join(",")],
    queryFn: async () => {
      if (eventIds.length === 0) return { counts: {}, confirmedNames: {}, declinedNames: {}, inviteeNames: {} };
      const { data, error } = await fromExt("club_event_rsvps")
        .select("event_id, status, club_member_id")
        .in("event_id", eventIds);
      if (error) throw error;
      const weekly = await nextInstanceStatuses(eventIds);
      for (const r of (data || []) as any[]) {
        const w = weekly.get(`${r.event_id}:${r.club_member_id}`);
        const recurring = upcomingEvents.find((e: any) => e.id === r.event_id)?.recurrence !== "once";
        if (r.status !== "left") r.status = w?.status ?? (recurring ? "invited" : r.status);
      }
      const counts: Record<string, { invited: number; confirmed: number; declined: number }> = {};
      const confirmedMemberIds: Record<string, string[]> = {};
      const declinedMemberIds: Record<string, string[]> = {};
      for (const r of data || []) {
        if (!counts[r.event_id]) counts[r.event_id] = { invited: 0, confirmed: 0, declined: 0 };
        counts[r.event_id][r.status as "invited" | "confirmed" | "declined"]++;
        if (r.status === "confirmed") {
          if (!confirmedMemberIds[r.event_id]) confirmedMemberIds[r.event_id] = [];
          confirmedMemberIds[r.event_id].push(r.club_member_id);
        }
        if (r.status === "declined") {
          if (!declinedMemberIds[r.event_id]) declinedMemberIds[r.event_id] = [];
          declinedMemberIds[r.event_id].push(r.club_member_id);
        }
      }
      // Resolve the individually selected audience as well as attendance replies.
      const selectedEventIds = new Set(upcomingEvents.filter((e: any) => e.invite_scope === "selected").map((e: any) => e.id));
      const selectedInvitations = (data || []).filter((r: any) => selectedEventIds.has(r.event_id) && r.status !== "left");
      const allMemberIds = [...new Set([...Object.values(confirmedMemberIds).flat(), ...Object.values(declinedMemberIds).flat(), ...selectedInvitations.map((r: any) => r.club_member_id)])];
      const nameMap: Record<string, string> = {};
      if (allMemberIds.length > 0) {
        const { data: memberData } = await supabase
          .from("club_members")
          .select("id, name")
          .in("id", allMemberIds);
        for (const m of memberData || []) {
          nameMap[m.id] = m.name || "Unknown";
        }
      }
      const confirmedNames: Record<string, string[]> = {};
      for (const [eventId, mids] of Object.entries(confirmedMemberIds)) {
        confirmedNames[eventId] = mids.map((mid) => nameMap[mid] || "Unknown");
      }
      const declinedNames: Record<string, string[]> = {};
      for (const [eventId, mids] of Object.entries(declinedMemberIds)) {
        declinedNames[eventId] = mids.map((mid) => nameMap[mid] || "Unknown");
      }
      const inviteeNames: Record<string, string[]> = {};
      for (const r of selectedInvitations) {
        if (!inviteeNames[r.event_id]) inviteeNames[r.event_id] = [];
        inviteeNames[r.event_id].push(nameMap[r.club_member_id] || "Unknown");
      }
      for (const names of Object.values(inviteeNames)) names.sort((a, b) => a.localeCompare(b));
      return { counts, confirmedNames, declinedNames, inviteeNames, invitations: data || [] };

    },
    enabled: eventIds.length > 0,
  });
  const rsvpCounts = rsvpData?.counts;
  const confirmedNames = rsvpData?.confirmedNames;
  const declinedNames = rsvpData?.declinedNames;
  // Dashboard is personal even for administrators; the Events workspace remains unchanged.
  const visibleEvents = dashboardMember
    ? upcomingEvents.filter((event: any) => dashboardEventVisible(event, dashboardMember.memberId, dashboardMember.userId, rsvpData?.invitations || []))
    : upcomingEvents;
  // Event detail uses the same card/actions as Events, scoped to the opened
  // event and the existing organiser/admin check. Invitees keep their reply view.
  const displayedEvents = editEvent
    ? (editEvent.club_id === clubId && editEvent.status !== "cancelled" && (editEvent.created_by === user?.id || isAdmin) ? [editEvent] : [])
    : visibleEvents;

  // Next upcoming (non-cancelled) occurrence per repeating event, so the list
  // shows the next date instead of the series' first date.
  const { data: nextDates } = useQuery({
    queryKey: ["club-event-next-dates", eventIds.join(",")],
    queryFn: async () => {
      const out: Record<string, string> = {};
      if (eventIds.length === 0) return out;
      const today = format(new Date(), "yyyy-MM-dd");
      const { data } = await fromExt("club_event_instances")
        .select("event_id, instance_date, status")
        .in("event_id", eventIds)
        .gte("instance_date", today)
        .order("instance_date", { ascending: true });
      for (const i of (data || []) as any[]) {
        if (String(i.status).toLowerCase() === "cancelled") continue;
        if (!out[i.event_id]) out[i.event_id] = String(i.instance_date);
      }
      return out;
    },
    enabled: eventIds.length > 0,
  });


  // How many of each event's court slots are actually booked (spot missing bookings)
  const { data: bookingCoverage } = useQuery({
    queryKey: ["club-event-booking-coverage", clubId, eventIds.join(",")],
    queryFn: async () => {
      const out: Record<string, { booked: number; total: number }> = {};
      if (eventIds.length === 0) return out;
      const { data: insts } = await fromExt("club_event_instances")
        .select("event_id, instance_date, released_court_ids")
        .in("event_id", eventIds);
      const dates = [...new Set((insts || []).map((i: any) => i.instance_date))];
      if (dates.length === 0) return out;
      const { data: bks } = await supabase
        .from("bookings")
        .select("court_id, date, start_time")
        .eq("club_id", clubId!)
        .in("date", dates as string[])
        .eq("status", "active");
      const key = (c: any, d: any, t: any) => `${c}|${d}|${String(t).slice(0, 5)}`;
      const booked = new Set((bks || []).map((b: any) => key(b.court_id, b.date, b.start_time)));
      for (const e of upcomingEvents as any[]) {
        const courtIds = (e.club_event_courts || []).map((c: any) => c.court_id);
        const ds = (insts || []).filter((i: any) => i.event_id === e.id).map((i: any) => i.instance_date);
        let hit = 0;
        let total = 0;
        for (const d of ds) {
          for (const c of courtIds) {
            if (eventCourtIsReleased((insts || []).filter((i: any) => i.event_id === e.id), d, c)) continue;
            total++;
            if (booked.has(key(c, d, e.start_time))) hit++;
          }
        }
        out[e.id] = { booked: hit, total };
      }
      return out;
    },
    enabled: eventIds.length > 0,
  });



  // My RSVPs — check all linked members (family accounts sharing email)
  const { linkedMembers } = useMemberContext();
  const linkedMemberIds = useMemo(() => linkedMembers.map(m => m.id), [linkedMembers]);
  const myMemberId = activeMember?.id;
  const { data: myRsvps } = useQuery({
    queryKey: ["club-event-my-rsvps", linkedMemberIds.join(","), eventIds.join(",")],
    queryFn: async () => {
      if (linkedMemberIds.length === 0 || eventIds.length === 0) return {};
      const { data, error } = await fromExt("club_event_rsvps")
        .select("event_id, status, id, club_member_id")
        .in("club_member_id", linkedMemberIds)
        .in("event_id", eventIds);
      if (error) throw error;
      const weekly = await nextInstanceStatuses(eventIds, linkedMemberIds);
      // Build map: event_id -> array of RSVPs (one per linked member)
      const map: Record<string, { id: string; status: string; instanceRsvpId?: string; club_member_id: string; memberName: string }[]> = {};
      for (const r of data || []) {
        if (!map[r.event_id]) map[r.event_id] = [];
        const member = linkedMembers.find(m => m.id === r.club_member_id);
        const w = r.status !== "left" ? weekly.get(`${r.event_id}:${r.club_member_id}`) : undefined;
        const recurring = upcomingEvents.find((e: any) => e.id === r.event_id)?.recurrence !== "once";
        map[r.event_id].push({ id: r.id, status: w?.status ?? (recurring && r.status !== "left" ? "invited" : r.status), instanceRsvpId: w?.rsvpId, club_member_id: r.club_member_id, memberName: member?.name || "Unknown" });
      }
      return map;
    },
    enabled: linkedMemberIds.length > 0 && eventIds.length > 0,
  });

  // Pre-tick league/category members when selection changes — but never when we
  // have just loaded a saved event's own guest list.
  useEffect(() => {
    if (skipScopePretick.current) return;
    if (form.invite_scope === "league" && leagueMemberIds) {
      setForm((f) => ({ ...f, selected_member_ids: leagueMemberIds }));
    }
  }, [leagueMemberIds, form.invite_scope]);
  useEffect(() => {
    if (skipScopePretick.current) return;
    if (form.invite_scope === "category" && categoryMemberIds) {
      setForm((f) => ({ ...f, selected_member_ids: categoryMemberIds }));
    }
  }, [categoryMemberIds, form.invite_scope]);


  useEffect(() => {
    if (editingEventId || skipScopePretick.current) return;
    if (activeMember?.id && form.selected_member_ids.length === 0) {
      setForm((f) => ({
        ...f,
        selected_member_ids: [activeMember.id],
        booking_member_ids: [activeMember.id],
      }));
    }
  }, [activeMember?.id, editingEventId]);

  // Calculate instance dates based on recurrence
  const getInstanceDates = (): string[] => {
    const baseDate = new Date(form.event_date + "T00:00:00");
    if (form.recurrence === "once") return [form.event_date];
    const dates: string[] = [];
    const count = form.num_instances;
    for (let i = 0; i < count; i++) {
      let d: Date;
      if (form.recurrence === "weekly") d = addWeeks(baseDate, i);
      else if (form.recurrence === "monthly") d = addMonths(baseDate, i);
      else d = addYears(baseDate, i);
      dates.push(format(d, "yyyy-MM-dd"));
    }
    return dates;
  };

  // Check court availability for the selected dates/times/courts
  const instanceDatesForCheck = useMemo(() => getInstanceDates(), [form.event_date, form.recurrence, form.num_instances]);
  const { data: courtConflicts } = useQuery({
    queryKey: ["court-conflicts", form.court_ids, instanceDatesForCheck, form.start_time, form.end_time, editingEventId],
    queryFn: async () => {
      if (form.court_ids.length === 0 || instanceDatesForCheck.length === 0) return [];
      let q = supabase
        .from("bookings")
        .select("id, court_id, date, start_time, end_time, guest_name, status")
        .in("court_id", form.court_ids)
        .in("date", instanceDatesForCheck)
        .eq("status", "active")
        .lt("start_time", form.end_time + ":00")
        .gt("end_time", form.start_time + ":00");
      // When editing, this event's own court bookings are not a clash.
      if (editingEventId) q = q.or(`event_id.is.null,event_id.neq.${editingEventId}`);
      const { data, error } = await q;
      if (error) throw error;
      return data || [];
    },
    enabled: form.court_ids.length > 0 && instanceDatesForCheck.length > 0 && step >= 2,
  });

  /**
   * Booking allowance.
   * - Admins (or members with booking/event permissions): unlimited courts, any
   *   time, any number of occurrences — booked under the club, free.
   * - Ordinary members: 1 peak-hour court slot + 1 off-peak court slot per
   *   occurrence, booked in their own name.
   */
  const bookingLimit = useMemo(() => {
    if (adminBypass) return { ok: true as const, message: "" };
    const split = splitPeakMinutes(club, form.event_date, form.start_time, form.end_time);
    const courtsCount = form.court_ids.length;
    if (courtsCount > 1) {
      return {
        ok: false as const,
        message:
          "Members can book 1 peak-hour and 1 off-peak court per event occurrence. Please select a single court, or ask a club admin to create this event.",
      };
    }
    if (split.peak > 60) {
      return {
        ok: false as const,
        message: `Peak hours are ${split.peakLabel}. Members may book a maximum of 1 hour during peak. Shorten the event or move it outside peak hours.`,
      };
    }
    if (split.offPeak > 60) {
      return {
        ok: false as const,
        message: "Members may book a maximum of 1 hour outside peak time. Shorten the event or ask a club admin to create it.",
      };
    }
    return { ok: true as const, message: "" };
  }, [adminBypass, club, form.event_date, form.start_time, form.end_time, form.court_ids.length]);



  // Determine members to invite based on scope
  const getInviteeIds = async (): Promise<string[]> => {
    if (!clubId) return [];
    if (form.invite_scope === "none") return [];
    if (form.invite_scope === "selected") {
      return form.selected_member_ids;
    }
    if (form.invite_scope === "all") {
      const { data } = await supabase.from("club_members").select("id").eq("club_id", clubId);
      return (data || []).map((m) => m.id);
    }
    if (form.invite_scope === "category" && form.invite_scope_id) {
      // Use the (possibly edited) checklist selection
      if (form.selected_member_ids.length > 0) return form.selected_member_ids;
      const { data } = await supabase.from("club_members").select("id").eq("club_id", clubId).eq("fee_category_id", form.invite_scope_id);
      return (data || []).map((m) => m.id);
    }
    if (form.invite_scope === "league" && form.invite_scope_id) {
      if (form.selected_member_ids.length > 0) return form.selected_member_ids;
      const { data } = await fromExt("member_league_registrations").select("club_member_id").eq("league_id", form.invite_scope_id);
      return (data || []).map((m: any) => m.club_member_id);
    }
    return [];
  };

  const createMutation = useMutation({
    mutationFn: async () => {
      if (!user || !clubId) throw new Error("Not authenticated");
      if (!form.title.trim()) throw new Error("Title is required");
      if (!validSlotRange) throw new Error("Select complete court slots for the event time");
      if (form.reserve_courts === "") throw new Error("Choose whether courts must be booked for this event");
      if (form.reserve_courts === "yes" && form.court_ids.length === 0) throw new Error("Select at least one court");
      if (!bookingLimit.ok) throw new Error(bookingLimit.message);

      // Hard stop: never book over an existing active booking (league nights,
      // members' games, other events). Re-check live so a stale view can't slip
      // a clash through — the database rejects overlaps as well.
      if (form.reserve_courts === "yes" && !editingEventId) {
        const dates = getInstanceDates();
        const { data: clashes } = await supabase
          .from("bookings")
          .select("court_id, date, start_time, end_time, guest_name")
          .in("court_id", form.court_ids)
          .in("date", dates)
          .eq("status", "active")
          .lt("start_time", form.end_time + ":00")
          .gt("end_time", form.start_time + ":00");
        if (clashes && clashes.length > 0) {
          const names = new Map((courts || []).map((c: any) => [c.id, c.name]));
          const list = clashes
            .slice(0, 4)
            .map(
              (c: any) =>
                `${names.get(c.court_id) || `Court ${c.court_id}`} on ${c.date} at ${String(c.start_time).slice(0, 5)}${c.guest_name ? ` (${c.guest_name})` : ""}`,
            )
            .join("; ");
          throw new Error(
            `These courts are already booked: ${list}${clashes.length > 4 ? ` and ${clashes.length - 4} more` : ""}. Pick another time, other courts, or cancel the existing bookings first.`,
          );
        }
      }



      // Enforce per-member monthly event cap (admins exempt)
      if (!eventsUnlimited && form.recurrence !== "once" && form.num_instances > maxMemberOccurrences) {
        throw new Error(`Members may repeat an event at most ${maxMemberOccurrences} times. Please ask an admin to create a longer series.`);
      }
      if (!eventsUnlimited && !editingEventId) {
        const maxPerMonth = memberEventsPerMonth(club as any);
        if (maxPerMonth <= 0) {
          throw new Error("Members are not allowed to create events at this club. Please contact an admin.");
        }
        const now = new Date();
        const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
        const { count } = await (supabase as any)
          .from("club_events")
          .select("id", { count: "exact", head: true })
          .eq("club_id", clubId)
          .eq("created_by", user.id)
          .neq("status", "cancelled")
          .gte("created_at", monthStart);
        if ((count ?? 0) >= maxPerMonth) {
          throw new Error(`Monthly event limit reached (max ${maxPerMonth} per month). Please ask an admin to create more.`);
        }
      }

      const dayOfWeek = new Date(form.event_date + "T00:00:00").getDay();

      // Create event
      const { data: event, error: eventError } = await fromExt("club_events").insert({
        club_id: clubId,
        created_by: user.id,
        title: form.title.trim(),
        description: form.description.trim() || null,
        event_type: form.event_type,
        day_of_week: dayOfWeek,
        start_time: form.start_time + ":00",
        end_time: form.end_time + ":00",
        start_date: form.event_date,
        invite_scope: form.invite_scope,
        invite_scope_id: form.invite_scope_id || null,
        is_club_booking: adminBypass,
        booked_by_member_id: null,
        recurrence: form.recurrence,
        light_fee_split: form.light_fee_split,
        creator_shares_light_fees: form.light_fee_split === "attendees" ? form.creator_shares_light_fees : true,
        reminder_hours: parseInt(form.reminder_hours),
        num_instances: form.recurrence === "once" ? 1 : form.num_instances,
        notify_push: form.notify_push,
        notify_email: form.notify_email,
        notify_whatsapp: form.notify_whatsapp,
        allow_self_join: form.allow_self_join,
        lights_auto_on: lightsAutoOn,
      }).select("id").single();
      if (eventError) throw eventError;

      const eventId = event.id;

      // Insert courts (only when the organiser asked for court bookings)
      const courtRows = form.reserve_courts === "yes"
        ? form.court_ids.map((cid) => ({ event_id: eventId, court_id: cid }))
        : [];
      if (courtRows.length > 0) {
        const { error: courtError } = await fromExt("club_event_courts").insert(courtRows);
        if (courtError) throw courtError;
      }

      // Create instances
      const instanceDates = getInstanceDates();
      const instanceRows = instanceDates.map((d) => ({
        event_id: eventId,
        instance_date: d,
        status: "scheduled",
      }));
      const { data: instances, error: instError } = await fromExt("club_event_instances")
        .insert(instanceRows)
        .select("id, instance_date");
      if (instError) throw instError;

      // Invite members - create RSVPs for both event-level and first instance.
      // RSVP inserts can be heavy (members × instances) and fire DB triggers per row,
      // so we run them in the background and let the dialog close as soon as the
      // event + bookings are saved.
      // Players from other clubs. They have no member account here, so they
      // sit on their own list and never enter the member invitations.
      if (guestPlayers.length > 0) {
        try {
          const failed = await syncEventGuests(eventId, guestPlayers);
          if (failed.length > 0) toast.warning(`Event saved, but these players from other clubs could not be added: ${failed.join(", ")}`);
        } catch (guestErr) {
          console.warn("[CreateClubEvent] could not add visiting players:", guestErr);
          toast.warning("Event saved, but the players from other clubs could not be added. Edit the event to add them again.");
        }
      }

      const inviteeIds = await getInviteeIds();

      // The organiser is part of the group too — make sure they are on the
      // invite list so they get the same reminders as everyone else.
      if (inviteeIds.length > 0) {
        try {
          const { data: creatorMembers } = await supabase
            .from("club_members")
            .select("id")
            .eq("club_id", clubId)
            .eq("user_id", user.id);
          for (const cm of creatorMembers || []) {
            if (!inviteeIds.includes(cm.id)) inviteeIds.push(cm.id);
          }
        } catch (e) {
          console.warn("[CreateClubEvent] could not add organiser to invite list:", e);
        }
      }

      if (inviteeIds.length > 0) {
        (async () => {
          try {
            const eventRsvpRows = inviteeIds.map((mid) => ({
              event_id: eventId,
              club_member_id: mid,
              status: "invited",
            }));
            for (let i = 0; i < eventRsvpRows.length; i += 500) {
              await fromExt("club_event_rsvps").insert(eventRsvpRows.slice(i, i + 500));
            }
            if (instances && instances.length > 0) {
              const allInstanceRows: any[] = [];
              for (const inst of instances) {
                for (const mid of inviteeIds) {
                  allInstanceRows.push({ instance_id: inst.id, club_member_id: mid, status: "invited" });
                }
              }
              for (let i = 0; i < allInstanceRows.length; i += 500) {
                await fromExt("club_event_instance_rsvps").insert(allInstanceRows.slice(i, i + 500));
              }
            }
            queryClient.invalidateQueries({ queryKey: ["club-event-rsvps-counts"] });
          } catch (rsvpErr) {
            console.warn("[CreateClubEvent] RSVP insert failed (non-blocking):", rsvpErr);
          }
        })();
      }

      // Create court bookings for every event instance.
      // Admin events are booked under the club (free). Member events are booked
      // in the member's own name and are capped at 1 peak + 1 off-peak slot.
      const bookingRows: any[] = [];
      const bookAsClub = adminBypass;
      const eventBookingTitle = bookAsClub
        ? `${club?.name || "Club"} — ${form.title.trim()}`
        : form.title.trim();

      for (const date of form.reserve_courts === "yes" ? instanceDates : []) {
        for (const cid of form.court_ids) {
          bookingRows.push({
            court_id: cid,
            date,
            start_time: form.start_time + ":00",
            end_time: form.end_time + ":00",
            user_id: user.id,
            ...(bookAsClub ? {} : { club_member_id: activeMember?.id || null }),
            guest_name: eventBookingTitle,
            lights_requested: lightsAutoOn,
            status: "active",
            club_id: clubId,
            source: "club_event",
            event_id: eventId,
          });
        }
      }


      if (bookingRows.length > 0) {
        const { error: bookingError } = await supabase.from("bookings").insert(bookingRows as any);
        if (bookingError) {
          // A single clashing slot fails the whole bulk insert — retry one by
          // one so the event still blocks every court it can.
          const failures: BookingFailure[] = [];
          for (const row of bookingRows) {
            const { error: rowErr } = await supabase.from("bookings").insert(row as any);
            if (rowErr) failures.push({ row, message: rowErr.message });
          }
          const courtNames = (courts || []).reduce(
            (acc, c) => ({ ...acc, [c.id]: c.name }),
            {} as Record<number, string>,
          );
          reportBookingFailures(failures, bookingRows.length, courtNames);
        }
      }



      // Push bookings to GoBook if the club uses it. This mirrors the per-slot
      // booking flow on the Bookings page so events created via this wizard
      // also reach gobook.co.za (otherwise they only exist locally).
      try {
        const { data: clubInfo } = await fromExt("clubs")
          .select("uses_gobook, booking_slot_minutes")
          .eq("id", clubId)
          .maybeSingle();
        if (
          clubInfo?.uses_gobook &&
          (clubInfo.booking_slot_minutes ?? 60) === 60 &&
          bookingRows.length > 0
        ) {
          const courtNumberById = new Map<number, number>();
          for (const c of (courts || [])) {
            const n = Number(String((c as any).name || "").match(/(\d+)/)?.[1] || 0);
            courtNumberById.set((c as any).id, n);
          }
          const notesBase = form.title.trim().slice(0, 200);
          let attempted = 0;
          const failures: string[] = [];
          for (const row of bookingRows) {
            const memberIdForPush = adminBypass
              ? (activeMember?.id || null)
              : (row.club_member_id || null);
            if (!memberIdForPush) {
              failures.push(`${row.date} ${row.start_time}: no member to book under`);
              continue;
            }
            const startH = parseInt(String(row.start_time).split(":")[0]);
            const endH = parseInt(String(row.end_time).split(":")[0]);
            const courtNum = courtNumberById.get(row.court_id) || 0;
            for (let h = startH; h < endH; h++) {
              attempted++;
              try {
                const { data: gbData, error: gbErr } = await supabase.functions.invoke("gobook-book", {
                  body: {
                    action: "book",
                    club_member_id: memberIdForPush,
                    date: row.date,
                    start_hour: h,
                    court: courtNum || "any",
                    notes: notesBase,
                    sms: false,
                    email: false,
                  },
                });
                const msg = (gbData && (gbData as any).error) || gbErr?.message;
                if (msg) failures.push(`${row.date} ${String(h).padStart(2, "0")}:00 court ${courtNum || "any"}: ${msg}`);
              } catch (e: any) {
                failures.push(`${row.date} ${String(h).padStart(2, "0")}:00 court ${courtNum || "any"}: ${e?.message || "unknown"}`);
              }
            }
          }
          if (attempted > 0) {
            if (failures.length === 0) {
              toast.success(`Pushed ${attempted} booking${attempted === 1 ? "" : "s"} to GoBook.`);
            } else if (failures.length < attempted) {
              toast.warning(`GoBook: ${attempted - failures.length}/${attempted} pushed. ${failures.length} failed — check GoBook credentials.`);
              console.warn("[CreateClubEvent] GoBook push failures:", failures);
            } else {
              toast.error(`Event saved locally, but GoBook rejected all ${attempted} bookings. Check GoBook credentials in My Account.`);
              console.warn("[CreateClubEvent] GoBook push failures:", failures);
            }
          }
        }
      } catch (gbWrapErr) {
        console.warn("[CreateClubEvent] GoBook push wrapper failed (non-blocking):", gbWrapErr);
        toast.warning("Event saved, but pushing to GoBook failed. Please verify on gobook.co.za.");
      }



      // Notifications — fire-and-forget. Each row triggers email + web-push
      // delivery functions, so we don't make the user wait for ~200 trigger
      // executions. Errors are non-blocking.
      if (inviteeIds.length > 0 && (form.notify_push || form.notify_email)) {
        (async () => {
          try {
            const { data: memberData } = await supabase
              .from("club_members")
              .select("id, user_id")
              .in("id", inviteeIds);
            const recurrenceText = form.recurrence === "once"
              ? `on ${format(new Date(form.event_date), "EEE d MMM")}`
              : `${form.recurrence} from ${format(new Date(form.event_date), "EEE d MMM")}`;
            const notifRows = (memberData || []).map((m) => ({
              user_id: m.user_id || "00000000-0000-0000-0000-000000000000",
              club_member_id: m.id,
              title: `📅 ${form.event_type.charAt(0).toUpperCase() + form.event_type.slice(1)} Event Invitation`,
              message: `You're invited to "${form.title}" ${recurrenceText} at ${form.start_time}. Please confirm or decline. Plans change? You can withdraw any time on the event page.`,
              type: "booking",
              url: `/events/${eventId}`,
              data: JSON.stringify({
                event_id: eventId,
                suppress_email: form.notify_email ? "false" : "true",
                suppress_push: form.notify_push ? "false" : "true",
              }),
            }));
            if (notifRows.length > 0) {
              // Chunk so a single insert doesn't kick off 200 triggers at once.
              for (let i = 0; i < notifRows.length; i += 50) {
                await fromExt("notifications").insert(notifRows.slice(i, i + 50));
              }
            }
          } catch (notifErr) {
            console.warn("[CreateClubEvent] Notification insert failed (non-blocking):", notifErr);
          }
        })();
      }

      // WhatsApp invites — opt-in channel, billed per message to the club.
      // Each recipient gets a Yes/No question whose reply is written back into
      // club_event_rsvps by the whatsapp-inbound webhook.
      // Only club admins may spend club WhatsApp credit; members share from
      // their own number via the wa.me link instead.
      if (inviteeIds.length > 0 && form.notify_whatsapp && canUseClubWhatsApp && clubId) {
        (async () => {
          try {
            // Ask about the specific occurrence, not the whole series — each
            // week gets its own invite and its own Yes/No reply.
            const occurrenceText = `${format(new Date(form.event_date), "EEE d MMM")} at ${String(form.start_time || "").slice(0, 5)}`;
            const questionText = `Are you joining "${form.title}" on ${occurrenceText}?`;
            const detailsText = form.recurrence === "once"
              ? "Reply YES to confirm or NO to decline. Changed your mind later? Just reply NO any time before the event to withdraw."
              : "Reply YES to confirm or NO to decline. Changed your mind later? Just reply NO any time before the event to withdraw. (Weekly event — we'll ask again before each one.)";
            const { data: occurrence } = await fromExt("club_event_instances").select("id")
              .eq("event_id", eventId).eq("instance_date", form.event_date).eq("status", "scheduled").maybeSingle();
            if (!occurrence?.id) throw new Error("No occurrence found for this invitation");
            await sendWhatsApp({
              clubId,
              recipients: inviteeIds.map((id) => ({ member_id: id })),
              kind: "event_invite",
              category: "utility",
              templateKey: "rsvp_question",
              templateVariables: {
                question: questionText,
                details: detailsText,
              },
              body: `${questionText}\n\n${detailsText}`,
              interaction: {
                kind: "event_instance_rsvp",
                targetId: occurrence.id,
                prompt: `RSVP for ${form.title}`,
              },
            });
          } catch (waErr) {
            console.warn("[CreateClubEvent] WhatsApp invite failed (non-blocking):", waErr);
          }
        })();
      }

      return eventId;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["club-events"] });
      queryClient.invalidateQueries({ queryKey: ["club-event-rsvps-counts"] });
      queryClient.invalidateQueries({ queryKey: ["club-events-list"] });
      toast.success("Event created and members invited!");
      setCreateOpen(false);
      resetForm();
      onClose?.();
    },
    onError: (err: any) => toast.error(err.message || "Failed to create event"),
  });

  const respondMutation = useMutation({
    mutationFn: async ({ rsvpId, instanceRsvpId, status }: { rsvpId: string; instanceRsvpId?: string; status: string }) => {
      if (instanceRsvpId) {
        const { error } = await fromExt("club_event_instance_rsvps").update({ status, updated_at: new Date().toISOString() }).eq("id", instanceRsvpId);
        if (error) throw error;
        return;
      }
      const { error } = await fromExt("club_event_rsvps").update({ status, updated_at: new Date().toISOString() }).eq("id", rsvpId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["club-event-my-rsvps"] });
      queryClient.invalidateQueries({ queryKey: ["club-event-rsvps-data"] });
      toast.success("RSVP updated");
    },
  });

  // A member who wasn't invited joining an open event themselves. The backend
  // checks the event is open, in the same club, and owned by the caller.
  const joinMutation = useMutation({
    mutationFn: async ({ eventId, memberId }: { eventId: string; memberId: string }) => {
      const { error } = await (supabase as any).rpc("join_club_event", {
        _event_id: eventId,
        _club_member_id: memberId,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["club-event-my-rsvps"] });
      queryClient.invalidateQueries({ queryKey: ["club-event-rsvps-data"] });
      queryClient.invalidateQueries({ queryKey: ["club-event-rsvp-counts"] });
      toast.success("You're in — see you there!");
    },
    onError: (err: any) => toast.error(err?.message || "Could not join this event"),
  });

  // Leaving the group: the member stops getting invitations and reminders for
  // this event and all its future occurrences.
  const leaveMutation = useMutation({
    mutationFn: async ({ eventId, memberId }: { eventId: string; memberId: string }) => {
      const { error } = await (supabase as any).rpc("leave_club_event", {
        _event_id: eventId,
        _club_member_id: memberId,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["club-event-my-rsvps"] });
      queryClient.invalidateQueries({ queryKey: ["club-event-rsvps-data"] });
      queryClient.invalidateQueries({ queryKey: ["club-event-rsvp-counts"] });
      toast.success("You've left this event — no more invites for it");
    },
    onError: (err: any) => toast.error(err?.message || "Could not leave this event"),
  });





  // Re-send the invitation to everybody on the list, with the event's current
  // date and time. Used when an invite went out with the wrong details.
  const resendMutation = useMutation({
    mutationFn: async (evt: any) => {
      const { data: rsvpRows } = await fromExt("club_event_rsvps")
        .select("club_member_id")
        .eq("event_id", evt.id);
      const inviteeIds: string[] = Array.from(
        new Set((rsvpRows || []).map((r: any) => String(r.club_member_id))),
      );
      if (inviteeIds.length === 0) throw new Error("Nobody is on the invite list yet");

      const whenText = `${format(new Date(String(evt.start_date) + "T00:00:00"), "EEE d MMM")} at ${String(evt.start_time || "").slice(0, 5)}`;

      const { data: memberData } = await supabase
        .from("club_members")
        .select("id, user_id")
        .in("id", inviteeIds);
      const notifRows = (memberData || []).map((m) => ({
        user_id: m.user_id || "00000000-0000-0000-0000-000000000000",
        club_member_id: m.id,
        title: `📅 Invitation — ${evt.title}`,
        message: `You're invited to "${evt.title}" on ${whenText}. Please confirm or decline. Plans change? You can withdraw any time on the event page.`,
        type: "booking",
        url: `/events/${evt.id}`,
        data: JSON.stringify({ event_id: evt.id }),
      }));
      for (let i = 0; i < notifRows.length; i += 50) {
        await fromExt("notifications").insert(notifRows.slice(i, i + 50));
      }

      let waSent = 0;
      if (canUseClubWhatsApp && clubId) {
        const questionText = `Are you joining "${evt.title}" on ${whenText}?`;
        const detailsText = "Reply YES to confirm or NO to decline. Changed your mind later? Just reply NO any time before the event to withdraw.";
        const res = await sendWhatsApp({
          clubId,
          recipients: inviteeIds.map((id) => ({ member_id: id })),
          kind: "event_invite",
          category: "utility",
          templateKey: "rsvp_question",
          templateVariables: { question: questionText, details: detailsText },
          body: `${questionText}\n\n${detailsText}`,
          interaction: {
            kind: "event_rsvp",
            targetId: evt.id,
            prompt: `RSVP for ${evt.title}`,
          },
        });
        waSent = res?.sent ?? 0;
      }
      return { total: inviteeIds.length, waSent };
    },
    onSuccess: (r: any) => {
      toast.success(`Invitation re-sent to ${r.total} member${r.total === 1 ? "" : "s"}${r.waSent ? ` (${r.waSent} on WhatsApp)` : ""}`);
    },
    onError: (err: any) => toast.error(err.message || "Could not re-send the invitation"),
  });

  const cancelMutation = useMutation({
    mutationFn: async ({ eventId, cancelBookings }: { eventId: string; cancelBookings: boolean }) => {
      // Get event details to find associated bookings
      const { data: evt } = await fromExt("club_events")
        .select("club_id, start_time, end_time, start_date")
        .eq("id", eventId)
        .single();

      // Get courts linked to this event
      const { data: eventCourts } = await fromExt("club_event_courts")
        .select("court_id")
        .eq("event_id", eventId);

      // Get all instance dates
      const { data: instances } = await fromExt("club_event_instances")
        .select("instance_date")
        .eq("event_id", eventId);

      // Cancel matching bookings for all instance dates and courts
      let cancelledCount = 0;
      let cancelError: string | null = null;
      if (cancelBookings && evt && eventCourts?.length && instances?.length) {
        const courtIds = eventCourts.map((c: any) => c.court_id);
        const dates: string[] = Array.from(
          new Set((instances as any[]).map((i: any) => String(i.instance_date))),
        );

        // Legacy event bookings made before bookings were linked to events:
        // only the club's own event bookings on those courts/times — never members'.
        for (const date of dates) {
          const { data: removed, error: updErr } = await supabase
            .from("bookings")
            .update({ status: "cancelled" })
            .is("event_id", null)
            .eq("source", "club_event")
            .in("court_id", courtIds)
            .eq("date", date)
            .eq("status", "active")
            .lt("start_time", evt.end_time)
            .gt("end_time", evt.start_time)
            .select("id");
          if (updErr) cancelError = updErr.message;
          cancelledCount += removed?.length || 0;
        }
      }
      // Always release this event's own future bookings — an event that no longer
      // exists must not keep holding courts. Other people's bookings are untouched.
      {
        const todayStr = new Date().toLocaleDateString("en-CA");
        const { data: removed, error: updErr } = await supabase
          .from("bookings")
          .update({ status: "cancelled" })
          .eq("event_id", eventId)
          .eq("status", "active")
          .gte("date", todayStr)
          .select("id");
        if (updErr) cancelError = updErr.message;
        cancelledCount += removed?.length || 0;
      }


      // Cancel the event
      const { error } = await fromExt("club_events").update({ status: "cancelled" }).eq("id", eventId);
      if (error) throw error;
      return { cancelBookings, cancelledCount, cancelError };
    },
    onSuccess: ({ cancelBookings, cancelledCount, cancelError }) => {
      queryClient.invalidateQueries({ queryKey: ["club-events"] });
      queryClient.invalidateQueries({ queryKey: ["club-events-list"] });
      queryClient.invalidateQueries({ queryKey: ["club-event"] });
      queryClient.invalidateQueries({ queryKey: ["bookings"] });
      queryClient.invalidateQueries({ queryKey: ["club-event-booking-coverage"] });
      if (cancelBookings && cancelledCount === 0) {
        toast.warning("Event deleted — no court bookings were cancelled", {
          description:
            cancelError ||
            "No active bookings matched this event's courts, dates and times. Check the Bookings page and cancel them manually if needed.",
          duration: 12000,
        });
        return;
      }
      toast.success(
        cancelBookings
          ? `Event deleted — ${cancelledCount} court booking${cancelledCount === 1 ? "" : "s"} cancelled`
          : "Event deleted — court bookings kept",
      );
    },
    onError: (err: any) => toast.error(err.message || "Failed to delete event"),
  });

  // ---------------------------------------------------------------------
  // Skip a single date / pause the whole series
  // ---------------------------------------------------------------------

  // Dates of the event the organiser is managing, upcoming first.
  const { data: skipInstances } = useQuery({
    queryKey: ["club-event-instances", skipEvent?.id],
    queryFn: async () => {
      const today = format(new Date(), "yyyy-MM-dd");
      const { data, error } = await fromExt("club_event_instances")
        .select("id, instance_date, status")
        .eq("event_id", skipEvent.id)
        .gte("instance_date", today)
        .order("instance_date", { ascending: true });
      if (error) throw error;
      return (data || []) as any[];
    },
    enabled: !!skipEvent?.id,
  });

  // Skip one date: the occurrence is cancelled (confirmed members are notified
  // by the database trigger) and its court bookings are released. Restoring
  // puts the date back — courts must be re-booked by hand.
  const skipInstanceMutation = useMutation({
    mutationFn: async ({ instanceId, date, skip }: { instanceId: string; date: string; skip: boolean }) => {
      const { error } = await fromExt("club_event_instances")
        .update({ status: skip ? "cancelled" : "scheduled" })
        .eq("id", instanceId);
      if (error) throw error;

      let releasedCourts = 0;
      const courtIds = (skipEvent?.club_event_courts || []).map((c: any) => c.court_id);
      if (skip && courtIds.length > 0) {
        const { data: removed } = await supabase
          .from("bookings")
          .update({ status: "cancelled" })
          .eq("event_id", skipEvent.id)
          .eq("club_id", skipEvent.club_id)
          .in("court_id", courtIds)
          .eq("date", date)
          .eq("status", "active")
          .lt("start_time", skipEvent.end_time)
          .gt("end_time", skipEvent.start_time)
          .select("id");
        releasedCourts = removed?.length || 0;
      }
      return { skip, releasedCourts };
    },
    onSuccess: ({ skip, releasedCourts }) => {
      queryClient.invalidateQueries({ queryKey: ["club-event-instances"] });
      queryClient.invalidateQueries({ queryKey: ["club-event-next-instance"] });
      queryClient.invalidateQueries({ queryKey: ["club-event-next-dates"] });
      queryClient.invalidateQueries({ queryKey: ["club-event-rsvp-counts"] });
      queryClient.invalidateQueries({ queryKey: ["bookings"] });
      queryClient.invalidateQueries({ queryKey: ["club-event-booking-coverage"] });
      toast.success(
        skip
          ? `Date skipped${releasedCourts > 0 ? ` — ${releasedCourts} court booking${releasedCourts === 1 ? "" : "s"} released` : ""}`
          : "Date put back on — re-book the courts if you need them",
      );
    },
    onError: (err: any) => toast.error(err.message || "Could not change that date"),
  });

  // Pause / resume the whole series: no invitations or reminders while paused.
  const pauseMutation = useMutation({
    mutationFn: async ({ eventId, pause }: { eventId: string; pause: boolean }) => {
      const { error } = await fromExt("club_events")
        .update({ status: pause ? "paused" : "active" })
        .eq("id", eventId);
      if (error) throw error;
      return pause;
    },
    onSuccess: (paused) => {
      queryClient.invalidateQueries({ queryKey: ["club-events"] });
      queryClient.invalidateQueries({ queryKey: ["club-events-list"] });
      queryClient.invalidateQueries({ queryKey: ["club-event"] });
      toast.success(paused ? "Event paused — no more invitations until you resume it" : "Event resumed");
    },
    onError: (err: any) => toast.error(err.message || "Could not change the event"),
  });


  // Start editing an event — pre-fill form with everything that was saved:
  // schedule, courts, the people who were invited and the chosen channels.
  const startEdit = async (e: any) => {
    const courtIds = (e.club_event_courts || []).map((c: any) => c.court_id);
    // Don't let the scope pre-tick effects wipe the saved guest list.
    skipScopePretick.current = true;
    savedInviteeIds.current = null;
    setEditingEventId(e.id);
    setForm({
      title: e.title || "",
      description: e.description || "",
      event_type: e.event_type || "social",
      event_date: e.start_date || format(new Date(), "yyyy-MM-dd"),
      start_time: String(e.start_time).slice(0, 5),
      end_time: String(e.end_time).slice(0, 5),
      recurrence: e.recurrence || "once",
      num_instances: e.num_instances || 12,
      reminder_hours: String(e.reminder_hours || 48),
      invite_scope: e.invite_scope || "all",
      invite_scope_id: e.invite_scope_id || "",
      selected_member_ids: [],
      notify_push: e.notify_push ?? true,
      notify_email: e.notify_email ?? true,
      notify_whatsapp: e.notify_whatsapp ?? false,
      allow_self_join: e.allow_self_join ?? false,
      notify_on_change: false,
      light_fee_split: e.light_fee_split || "creator",
      creator_shares_light_fees: e.creator_shares_light_fees !== false,
      is_club_booking: e.is_club_booking || false,
      booking_member_ids: [],
      reserve_courts: courtIds.length > 0 ? "yes" : "no",
      court_ids: courtIds,
    });
    setStep(1);
    setCreateOpen(true);

    setGuestPlayers([]);
    loadEventGuests(e.id).then(setGuestPlayers).catch((err) => console.warn("[CreateClubEvent] could not load visiting players:", err));

    // Load the existing guest list so an edit never silently re-invites a
    // different group.
    try {
      const { data: rsvps } = await fromExt("club_event_rsvps")
        .select("club_member_id, status")
        .eq("event_id", e.id);
      // Members who left the group are not invited, so they are not ticked.
      const ids: string[] = Array.from(new Set(((rsvps || []) as any[]).filter((r: any) => r.status !== "left").map((r: any) => String(r.club_member_id))));
      savedInviteeIds.current = ids;
      if (ids.length > 0) {
        setForm((f) => ({ ...f, selected_member_ids: ids, booking_member_ids: ids }));
      }
    } catch (err) {
      console.warn("[CreateClubEvent] could not load existing invitees:", err);
    }
  };

  // Edit mutation — update event and rebook courts if times/courts changed
  const editMutation = useMutation({
    mutationFn: async () => {
      if (!user || !clubId || !editingEventId) throw new Error("Not authenticated");
      if (!form.title.trim()) throw new Error("Title is required");
      if (!validSlotRange) throw new Error("Select complete court slots for the event time");
      if (form.reserve_courts === "yes" && form.court_ids.length === 0) throw new Error("Select at least one court");
      if (!bookingLimit.ok) throw new Error(bookingLimit.message);

      const dayOfWeek = new Date(form.event_date + "T00:00:00").getDay();

      // Get old event for comparison
      const { data: oldEvent } = await fromExt("club_events")
        .select("start_time, end_time, start_date, title, is_club_booking, num_instances")
        .eq("id", editingEventId)
        .single();
      const { data: oldCourts } = await fromExt("club_event_courts")
        .select("court_id")
        .eq("event_id", editingEventId);
      const oldCourtIds = (oldCourts || []).map((c: any) => c.court_id);

      // Update event record
      const { error: updateErr } = await fromExt("club_events").update({
        title: form.title.trim(),
        description: form.description.trim() || null,
        event_type: form.event_type,
        day_of_week: dayOfWeek,
        start_time: form.start_time + ":00",
        end_time: form.end_time + ":00",
        start_date: form.event_date,
        invite_scope: form.invite_scope,
        invite_scope_id: form.invite_scope_id || null,
        is_club_booking: adminBypass,
        recurrence: form.recurrence,
        light_fee_split: form.light_fee_split,
        creator_shares_light_fees: form.light_fee_split === "attendees" ? form.creator_shares_light_fees : true,
        reminder_hours: parseInt(form.reminder_hours),
        num_instances: form.recurrence === "once" ? 1 : form.num_instances,
        notify_push: form.notify_push,
        notify_email: form.notify_email,
        notify_whatsapp: form.notify_whatsapp,
        allow_self_join: form.allow_self_join,
        lights_auto_on: lightsAutoOn,
        updated_at: new Date().toISOString(),
      }).eq("id", editingEventId);
      if (updateErr) throw updateErr;

      // Update courts if changed
      const courtsChanged = JSON.stringify([...oldCourtIds].sort()) !== JSON.stringify([...form.court_ids].sort());
      if (courtsChanged) {
        await fromExt("club_event_courts").delete().eq("event_id", editingEventId);
        const courtRows = form.court_ids.map((cid) => ({ event_id: editingEventId, court_id: cid }));
        await fromExt("club_event_courts").insert(courtRows);
      }

      try {
        const failed = await syncEventGuests(editingEventId, guestPlayers);
        if (failed.length > 0) toast.warning(`These players from other clubs could not be added: ${failed.join(", ")}`);
      } catch (guestErr) {
        console.warn("[CreateClubEvent] could not update visiting players:", guestErr);
        toast.warning("The players from other clubs could not be updated.");
      }

      // Add anyone newly ticked on the guest list and take off anyone unticked.
      // Invitations that stay ticked keep their answers.
      try {
        const wanted = await getInviteeIds();
        const unticked = invitationsToRemove(form.invite_scope, savedInviteeIds.current, form.selected_member_ids, activeMember?.id ? [activeMember.id] : []);
        if (unticked.length > 0) {
          const { error: removeErr } = await supabase.rpc("event_invitations_remove", { _event_id: editingEventId, _member_ids: unticked });
          if (removeErr) {
            console.warn("[CreateClubEvent] could not remove unticked invitations:", removeErr);
            toast.warning("The members you unticked could not be removed from the invitation list. Please try again.");
          }
        }
        if (wanted.length > 0) {
          const { data: existingRsvps } = await fromExt("club_event_rsvps")
            .select("club_member_id")
            .eq("event_id", editingEventId);
          const have = new Set((existingRsvps || []).map((r: any) => String(r.club_member_id)));
          const toAdd = wanted.filter((id) => !have.has(id));
          if (toAdd.length > 0) {
            for (let i = 0; i < toAdd.length; i += 500) {
              await fromExt("club_event_rsvps").insert(
                toAdd.slice(i, i + 500).map((mid) => ({ event_id: editingEventId, club_member_id: mid, status: "invited" })),
              );
            }
            const { data: insts } = await fromExt("club_event_instances")
              .select("id")
              .eq("event_id", editingEventId);
            const instRows: any[] = [];
            for (const inst of insts || []) {
              for (const mid of toAdd) instRows.push({ instance_id: (inst as any).id, club_member_id: mid, status: "invited" });
            }
            for (let i = 0; i < instRows.length; i += 500) {
              await fromExt("club_event_instance_rsvps").insert(instRows.slice(i, i + 500));
            }
          }
        }
      } catch (inviteErr) {
        console.warn("[CreateClubEvent] could not update guest list (non-blocking):", inviteErr);
      }



      // Check if times or courts changed — rebook if so
      const timesChanged = oldEvent &&
        (oldEvent.start_time !== form.start_time + ":00" ||
         oldEvent.end_time !== form.end_time + ":00" ||
         oldEvent.start_date !== form.event_date ||
         oldEvent.title !== form.title.trim() ||
         oldEvent.is_club_booking !== adminBypass);

      // Changing the number of weeks/occurrences must add the missing dates
      // (and their court bookings) or drop the removed future ones.
      const newCount = form.recurrence === "once" ? 1 : form.num_instances;
      const countChanged = !!oldEvent &&
        oldEvent.start_date === form.event_date &&
        Number(oldEvent.num_instances || 0) !== newCount;
      if (countChanged) {
        const todayStr = new Date().toLocaleDateString("en-CA");
        const wanted = getInstanceDates();
        const { data: existing } = await fromExt("club_event_instances")
          .select("id, instance_date")
          .eq("event_id", editingEventId);
        const have = new Set((existing || []).map((i: any) => i.instance_date));
        const missing = wanted.filter((d) => !have.has(d));
        if (missing.length) {
          await fromExt("club_event_instances").insert(
            missing.map((d) => ({ event_id: editingEventId, instance_date: d, status: "scheduled" })),
          );
        }
        const wantedSet = new Set(wanted);
        const removed = (existing || []).filter(
          (i: any) => !wantedSet.has(i.instance_date) && i.instance_date >= todayStr,
        );
        if (removed.length) {
          await fromExt("club_event_instances").delete().in("id", removed.map((i: any) => i.id));
          await supabase
            .from("bookings")
            .update({ status: "cancelled" })
            .eq("event_id", editingEventId)
            .in("date", removed.map((i: any) => i.instance_date))
            .eq("status", "active");
        }
      }

      if (timesChanged || courtsChanged || countChanged) {
        // Only ever touch today's and future occurrences — past bookings are history.
        const todayStr = new Date().toLocaleDateString("en-CA");

        // Get all instance dates
        const { data: instances } = await fromExt("club_event_instances")
          .select("instance_date")
          .eq("event_id", editingEventId);

        // Cancel this event's own future bookings — they are re-made below at
        // the new time/courts. Matching on the event link is exact, so other
        // people's bookings are never touched.
        // Today is cancelled separately: an occurrence that has already started
        // may be protected, and that must not stop the later dates changing.
        await supabase
          .from("bookings")
          .update({ status: "cancelled" })
          .eq("event_id", editingEventId)
          .gt("date", todayStr)
          .eq("status", "active");
        await supabase
          .from("bookings")
          .update({ status: "cancelled" })
          .eq("event_id", editingEventId)
          .eq("date", todayStr)
          .eq("status", "active");

        // Legacy events created before bookings were linked: fall back to the
        // old court/time match.
        if (oldEvent && oldCourtIds.length && instances?.length) {
          const dates = instances
            .map((i: any) => i.instance_date)
            .filter((d: string) => d >= todayStr);
          for (const date of dates) {
            await supabase
              .from("bookings")
              .update({ status: "cancelled" })
              .is("event_id", null)
              .eq("source", "club_event")
              .in("court_id", [...new Set([...oldCourtIds, ...form.court_ids])])
              .eq("date", date)
              .gte("start_time", oldEvent.start_time)
              .lte("end_time", oldEvent.end_time);
          }
        }


        // Update instance dates if start date changed
        if (oldEvent?.start_date !== form.event_date && instances?.length) {
          // Delete old instances and recreate
          await fromExt("club_event_instances").delete().eq("event_id", editingEventId);
          const instanceDates = getInstanceDates();
          const instanceRows = instanceDates.map((d) => ({
            event_id: editingEventId,
            instance_date: d,
            status: "scheduled",
          }));
          await fromExt("club_event_instances").insert(instanceRows);
        }

        // Recreate bookings for every UPCOMING instance date (never past dates)
        // so recurring events keep their courts blocked.
        const { data: freshInstances } = await fromExt("club_event_instances")
          .select("instance_date, released_court_ids")
          .eq("event_id", editingEventId);
        const rebookDates: string[] = (
          freshInstances?.length
            ? freshInstances.map((i: any) => i.instance_date)
            : [form.event_date]
        ).filter((d: string) => d >= todayStr);

        const rebookRows: any[] = [];
        const rebookAsClub = adminBypass;

        for (const date of form.reserve_courts === "yes" ? rebookDates : []) {
          for (const cid of form.court_ids) {
            if (eventCourtIsReleased(freshInstances || [], date, cid)) continue;
            rebookRows.push({
              court_id: cid,
              date,
              start_time: form.start_time + ":00",
              end_time: form.end_time + ":00",
              user_id: user.id,
              ...(rebookAsClub ? {} : { club_member_id: activeMember?.id || null }),
              guest_name: rebookAsClub
                ? `${club?.name || "Club"} — ${form.title.trim()}`
                : form.title.trim(),
              lights_requested: lightsAutoOn,
              status: "active",
              club_id: clubId,
              source: "club_event",
              event_id: editingEventId,
            });
          }
        }


        if (rebookRows.length > 0) {
          // Insert row-by-row so one clashing slot (unique index on
          // court/date/start_time) doesn't wipe out the whole rebooking.
          const failures: BookingFailure[] = [];
          for (const row of rebookRows) {
            const { error: reErr } = await supabase.from("bookings").insert(row as any);
            if (!reErr) continue;
            // The slot may still hold this event's own just-cancelled booking —
            // revive it instead of reporting a clash against ourselves.
            const { data: revived } = await supabase
              .from("bookings")
              .update({
                status: "active",
                end_time: row.end_time,
                guest_name: row.guest_name,
                lights_requested: row.lights_requested,
                event_id: editingEventId,
              })
              .eq("court_id", row.court_id)
              .eq("date", row.date)
              .eq("start_time", row.start_time)
              .eq("club_id", clubId)
              .neq("status", "active")
              .select("id");
            if (revived && revived.length > 0) continue;
            // Still held by this event's own active booking (e.g. today's
            // occurrence already played): the court is booked, not a clash.
            const { data: held } = await supabase
              .from("bookings")
              .select("court_id, date, start_time, end_time, event_id, status")
              .eq("event_id", editingEventId)
              .eq("court_id", row.court_id)
              .eq("date", row.date)
              .eq("status", "active");
            if (eventAlreadyHoldsSlot((held || []) as any, row, editingEventId)) continue;
            failures.push({ row, message: reErr.message });
          }
          const courtNames = (courts || []).reduce(
            (acc, c) => ({ ...acc, [c.id]: c.name }),
            {} as Record<number, string>,
          );
          reportBookingFailures(failures, rebookRows.length, courtNames);
        }


      }

      // If the date or time moved, everybody who was invited must be asked
      // again — with the corrected time. Old answers are reset and already-sent
      // reminders are cleared, so the normal reminder (e.g. 24h before) asks
      // again. Saving NEVER messages anyone unless the organiser ticked
      // "Tell everyone about this change now".
      const scheduleChanged = !!oldEvent &&
        (oldEvent.start_time !== form.start_time + ":00" ||
         oldEvent.end_time !== form.end_time + ":00" ||
         oldEvent.start_date !== form.event_date);

      if (scheduleChanged) {
        try {
          await (supabase as any).rpc("reset_event_invites", { _event_id: editingEventId });
        } catch (resetErr) {
          console.warn("[CreateClubEvent] could not reset invitations:", resetErr);
        }
      }

      if (scheduleChanged && form.notify_on_change) {


        const { data: rsvpRows } = await fromExt("club_event_rsvps")
          .select("club_member_id")
          .eq("event_id", editingEventId);
        const inviteeIds: string[] = Array.from(
          new Set((rsvpRows || []).map((r: any) => String(r.club_member_id))),
        );

        const whenText = `${format(new Date(form.event_date + "T00:00:00"), "EEE d MMM")} at ${String(form.start_time).slice(0, 5)}`;

        if (inviteeIds.length > 0 && (form.notify_push || form.notify_email)) {
          try {
            const { data: memberData } = await supabase
              .from("club_members")
              .select("id, user_id")
              .in("id", inviteeIds);
            const notifRows = (memberData || []).map((m) => ({
              user_id: m.user_id || "00000000-0000-0000-0000-000000000000",
              club_member_id: m.id,
              title: `📅 Updated invitation — ${form.title.trim()}`,
              message: `The time has changed. "${form.title.trim()}" is now on ${whenText}. Please confirm or decline again.`,
              type: "booking",
              url: `/events`,
              data: JSON.stringify({
                event_id: editingEventId,
                suppress_email: form.notify_email ? "false" : "true",
                suppress_push: form.notify_push ? "false" : "true",
              }),
            }));
            for (let i = 0; i < notifRows.length; i += 50) {
              await fromExt("notifications").insert(notifRows.slice(i, i + 50));
            }
          } catch (notifErr) {
            console.warn("[CreateClubEvent] update notification failed (non-blocking):", notifErr);
          }
        }

        if (inviteeIds.length > 0 && form.notify_whatsapp && canUseClubWhatsApp && clubId) {
          try {
            const questionText = `CHANGED TIME — are you joining "${form.title.trim()}" on ${whenText}?`;
            const detailsText = "Please reply again: YES to confirm or NO to decline. (Your earlier answer was for the old time.)";
            const { data: occurrence } = await fromExt("club_event_instances").select("id")
              .eq("event_id", editingEventId).eq("instance_date", form.event_date).eq("status", "scheduled").maybeSingle();
            if (!occurrence?.id) throw new Error("No occurrence found for this invitation");
            await sendWhatsApp({
              clubId,
              recipients: inviteeIds.map((id) => ({ member_id: id })),
              kind: "event_invite",
              category: "utility",
              templateKey: "rsvp_question",
              templateVariables: { question: questionText, details: detailsText },
              body: `${questionText}\n\n${detailsText}`,
              interaction: {
                kind: "event_instance_rsvp",
                targetId: occurrence.id,
                prompt: `RSVP for ${form.title.trim()}`,
              },
            });
          } catch (waErr) {
            console.warn("[CreateClubEvent] WhatsApp update invite failed (non-blocking):", waErr);
          }
        }
      }

      return editingEventId;

    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["club-events"] });
      queryClient.invalidateQueries({ queryKey: ["club-events-list"] });
      queryClient.invalidateQueries({ queryKey: ["club-event-rsvps-counts"] });
      queryClient.invalidateQueries({ queryKey: ["club-event-rsvps-data"] });
      queryClient.invalidateQueries({ queryKey: ["club-event-my-rsvps"] });
      toast.success("Event updated!");
      queryClient.invalidateQueries({ queryKey: ["club-event", editingEventId] });
      queryClient.invalidateQueries({ queryKey: ["club-event-next-instance", editingEventId] });
      queryClient.invalidateQueries({ queryKey: ["club-event-rsvp-counts", editingEventId] });
      setCreateOpen(false);
      setEditingEventId(null);
      resetForm();
      onClose?.();
    },

    onError: (err: any) => toast.error(err.message || "Failed to update event"),
  });

  const resetForm = () => {
    const selfId = activeMember?.id;
    skipScopePretick.current = false;
    setEditingEventId(null);
    setGuestPlayers([]);
    setForm({
      title: "",
      description: "",
      event_type: "social",
      event_date: format(new Date(), "yyyy-MM-dd"),
      start_time: "18:00",
      end_time: "19:00",
      recurrence: "once",
      num_instances: 12,
      reminder_hours: "48",
      invite_scope: "all",
      invite_scope_id: "",
      selected_member_ids: selfId ? [selfId] : [],
      notify_push: true,
      notify_email: true,
      notify_whatsapp: false,
      allow_self_join: false,
      notify_on_change: false,
      light_fee_split: "creator",
      creator_shares_light_fees: true,
      is_club_booking: false,
      booking_member_ids: selfId ? [selfId] : [],
      reserve_courts: "",
      court_ids: [],
    });
    setStep(1);
  };

  const toggleCourt = (courtId: number) => {
    setForm((f) => ({
      ...f,
      court_ids: f.court_ids.includes(courtId)
        ? f.court_ids.filter((id) => id !== courtId)
        : [...f.court_ids, courtId],
    }));
  };

  const toggleSelectedMember = (memberId: string) => {
    // Don't allow deselecting the organizer
    if (memberId === activeMember?.id) return;
    setForm((f) => ({
      ...f,
      selected_member_ids: f.selected_member_ids.includes(memberId)
        ? f.selected_member_ids.filter((id) => id !== memberId)
        : [...f.selected_member_ids, memberId],
    }));
  };

  // Keep a member's form inside the club's limits (the standard form starts at 12 occurrences, club pays never offered).
  useEffect(() => {
    if (eventsUnlimited) return;
    setForm((f) => {
      const recurrence = occurrenceChoices.length === 0 ? "once" : f.recurrence;
      const num_instances = occurrenceChoices.length > 0 && !occurrenceChoices.includes(f.num_instances)
        ? Math.min(maxMemberOccurrences, Math.max(2, f.num_instances)) : f.num_instances;
      const light_fee_split = f.light_fee_split === "none" ? "creator" : f.light_fee_split;
      return recurrence === f.recurrence && num_instances === f.num_instances && light_fee_split === f.light_fee_split
        ? f : { ...f, recurrence, num_instances, light_fee_split };
    });
  }, [eventsUnlimited, maxMemberOccurrences, occurrenceChoices.length, form.recurrence, form.num_instances, form.light_fee_split]);

  const canGoStep2 = !!form.event_date && validSlotRange && !slotSettingsLoading;
  const canGoStep3 =
    !!form.title.trim() &&
    form.reserve_courts !== "" &&
    (form.reserve_courts === "no" || (form.court_ids.length > 0 && bookingLimit.ok));
  const invitedVisitorMembers: EventGuestPlayer[] = (members || [])
    .filter((m) => m.role === "visitor" && form.selected_member_ids.includes(m.id))
    .map((m) => ({ memberId: m.id, name: m.name || "Visitor", clubName: m.home_club_name || "Visitor" }));

  return (
    <div className="space-y-3">
      {editEvent && (editEvent.created_by === user?.id || isAdmin) && (
        <Button size="sm" variant="outline" onClick={() => startEdit(editEvent)}>
          <Pencil className="w-3.5 h-3.5 mr-1.5" /> Edit event
        </Button>
      )}
      {!editEvent && <>
      {!onClose && showDashboardInvitations && <PlayerEventInvitations memberId={dashboardMember?.memberId} dashboard={!!dashboardMember} awayOnly={!dashboardMember} />}
      {!onClose && !dashboardMember && <EventLightsAttendancePrompt clubId={clubId} />}
      {!onClose && (
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CalendarPlus className="w-4 h-4 text-primary" />
            <p className="text-xs font-semibold font-heading">Club Events</p>
            <Popover>
              <PopoverTrigger asChild>
                <button type="button" aria-label="What are club events?" className="member-tap text-muted-foreground hover:text-foreground">
                  <Info className="w-3.5 h-3.5" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-72 max-h-[var(--radix-popover-content-available-height)] overflow-y-auto text-xs space-y-2">
                <p className="font-semibold text-sm font-heading">What belongs here?</p>
                <p className="text-muted-foreground">
                  Create one-off or recurring activities with court bookings. Open them to club members or invite selected players. Typical examples:
                </p>
                <ul className="list-disc pl-4 space-y-1 text-muted-foreground">
                  <li>Weekly coaching or junior clinics</li>
                  <li>Club night / social play every week</li>
                  <li>Ladies' or beginners' evening</li>
                  <li>Fitness or training sessions</li>
                  <li>Braai, prize-giving or AGM</li>
                </ul>
                <p className="font-semibold">Invite players from other clubs</p>
                <p className="text-muted-foreground">
                  In Edit event, turn on <strong>Include players from other clubs</strong>, search by name and add players. Keep searching to add more. Selected players stay listed even when you turn the search off; remove them individually if needed. A visitor who is not on SquashHub is added there too, with a name, cell number and email address. Under each visiting player you can choose which invited player pays his light fees; otherwise the organiser does.
                </p>
                <p className="text-muted-foreground">
                  Send invitations using the event's invitation controls. Visiting players can confirm or decline each event day from their own club login and in-app invitation, or through their private invitation link.
                </p>
                <p className="font-semibold">Visiting players' balances and payments</p>
                <p className="text-muted-foreground">
                  Tap <strong>Open</strong> on the event, then open the <strong>Visiting players' record book</strong>. The organiser records cash, EFT or other payments received and sees each player's light-fee shares and running balance across their events at this club. Super Admin can view it for checking; club admins and the Treasurer do not get access just because of their role.
                </p>
                <p className="text-muted-foreground">
                  The record book alone does not change member accounts or the club's books. Visiting players' light-fee shares are charged to the organiser's member account for collection, not to the visiting player's own club account.
                </p>
                <p className="text-muted-foreground">
                  The organiser can <strong>Send payment link by WhatsApp</strong> or <strong>Copy payment link</strong>. The player can view their balance and pay by card without signing in. Online payments go to the host club, credit the organiser's member account like a normal top-up, and appear automatically in the record book. Card fees follow the normal member top-up rules.
                </p>
                <p className="text-muted-foreground">
                  Club tournaments are <strong>not</strong> created here — set those up under Tournaments.
                </p>
              </PopoverContent>
            </Popover>
          </div>
          {canCreateEvents && (
            <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => { resetForm(); setCreateOpen(true); }}>
              <CalendarPlus className="w-3 h-3" /> Create
            </Button>
          )}
        </div>
      )}


      </>}

      {eventsLoading && !editEvent ? (
        <div className="flex justify-center py-4">
          <Loader2 className="w-4 h-4 animate-spin text-primary" />
        </div>
      ) : displayedEvents && displayedEvents.length > 0 ? (
        <div className="space-y-2">
          {displayedEvents.map((e: any) => {
            const counts = rsvpCounts?.[e.id];
            // Members who left the group keep a "left" row so they are never
            // re-invited — treat them as if they aren't on the list.
            const myRsvpList = (myRsvps?.[e.id] || []).filter((r: any) => r.status !== "left");
            const courtNames = (e.club_event_courts || []).map((c: any) => (courts || []).find((ct: any) => ct.id === c.court_id)?.name || `Court ${c.court_id}`).join(", ");
            const isCreator = e.created_by === user?.id;
            const recLabel = e.recurrence && e.recurrence !== "once" ? e.recurrence : null;

            return (
              <Card key={e.id} className="member-event">
                <CardContent className="p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      to={dashboardEventDetailPath(e.id)}
                      aria-label={`Open ${e.title}`}
                      className="min-w-0 flex-1 rounded-sm outline-none transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium truncate">{e.title}</p>
                        <span className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-success/60 bg-success/15 px-3 text-sm font-semibold text-success-foreground">
                          <CalendarDays className="w-4 h-4" />
                          Open
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {(() => {
                          const d = (recLabel && nextDates?.[e.id]) || e.start_date;
                          const txt = d ? format(new Date(d + "T00:00:00"), "EEE d MMM yyyy") : DAYS[e.day_of_week];
                          return recLabel && nextDates?.[e.id] ? `Next: ${txt}` : txt;
                        })()}
                        {recLabel ? ` · ${recLabel.charAt(0).toUpperCase() + recLabel.slice(1)}` : ""}
                        {" · "}{String(e.start_time).slice(0, 5)}–{String(e.end_time).slice(0, 5)}
                      </p>
                      {courtNames && <p className="text-[11px] text-muted-foreground">{courtNames}</p>}
                    </Link>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Badge variant="secondary" className="text-[9px] capitalize">{e.event_type}</Badge>
                      {e.is_club_booking && <Badge variant="outline" className="text-[9px]">Club</Badge>}
                      {e.status === "paused" && <Badge variant="destructive" className="text-[9px]">Paused</Badge>}
                    </div>
                  </div>

                  {e.description && (
                    <p className="text-xs text-muted-foreground line-clamp-2">{e.description}</p>
                  )}

                  {(e.invite_scope === "all" || e.invite_scope === "league" || e.invite_scope === "category" || rsvpData?.inviteeNames?.[e.id]?.length > 0) && (
                    <div className="text-[11px] text-muted-foreground" data-testid={`event-invitees-${e.id}`}>
                      <span className="font-medium text-foreground">Invited:</span>{" "}
                      {e.invite_scope === "all" ? "All members"
                        : e.invite_scope === "league" ? `Selected league${leagues?.find((l) => l.id === e.invite_scope_id)?.name ? `: ${leagues.find((l) => l.id === e.invite_scope_id)!.name}` : " members"}`
                        : e.invite_scope === "category" ? `Selected fee category${feeCategories?.find((c) => c.id === e.invite_scope_id)?.name ? `: ${feeCategories.find((c) => c.id === e.invite_scope_id)!.name}` : " members"}`
                        : rsvpData?.inviteeNames?.[e.id]?.join(", ")}
                    </div>
                  )}

                  {/* Confirmed member names */}
                  {confirmedNames?.[e.id]?.length > 0 && (
                    <div className="text-[11px] text-muted-foreground">
                      <span className="font-medium text-foreground">Confirmed:</span>{" "}
                      {confirmedNames[e.id].join(", ")}
                    </div>
                  )}

                  {/* Declined member names */}
                  {declinedNames?.[e.id]?.length > 0 && (
                    <div className="text-[11px] text-muted-foreground">
                      <span className="font-medium text-destructive">Declined ({declinedNames[e.id].length}):</span>{" "}
                      {declinedNames[e.id].join(", ")}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] text-muted-foreground">
                      {counts ? `${counts.confirmed} confirmed · ${counts.declined} declined · ${counts.invited} pending` : "No RSVPs yet"}

                      {e.light_fee_split === "attendees" && (
                        <span className="ml-1">· Lights shared</span>
                      )}
                      {(() => {
                        const cov = bookingCoverage?.[e.id];
                        if (!cov || cov.total === 0) return null;
                        if (cov.booked === 0)
                          return <span className="ml-1 text-destructive">· No courts booked</span>;
                        if (cov.booked < cov.total)
                          return <span className="ml-1 text-destructive">· {cov.booked}/{cov.total} courts booked</span>;
                        return <span className="ml-1">· {cov.booked} court slots booked</span>;
                      })()}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {/* Not invited, but the organiser left the event open to everyone */}
                      {myRsvpList.length === 0 && e.allow_self_join && (activeMember?.id || linkedMembers[0]?.id) && (
                        <Button
                          size="sm"
                          variant="default"
                          className="h-6 text-[10px] px-2"
                          disabled={joinMutation.isPending}
                          onClick={() =>
                            joinMutation.mutate({
                              eventId: e.id,
                              memberId: String(activeMember?.id || linkedMembers[0]?.id),
                            })
                          }
                        >
                          <Check className="w-3 h-3 mr-0.5" /> Join group
                        </Button>
                      )}
                      {/* Show confirm/decline for each linked member with pending invite */}
                      {myRsvpList.filter(r => r.status === "invited").map(r => (
                        <span key={r.id} className="inline-flex items-center gap-0.5">
                          {linkedMembers.length > 1 && (
                            <span className="text-[9px] text-muted-foreground mr-0.5">{r.memberName}:</span>
                          )}
                          <Button
                            size="sm"
                            variant="default"
                            className="h-6 text-[10px] px-2"
                            onClick={() => respondMutation.mutate({ rsvpId: r.id, instanceRsvpId: r.instanceRsvpId, status: "confirmed" })}
                          >
                            <Check className="w-3 h-3 mr-0.5" /> Confirm
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-6 text-[10px] px-2"
                            onClick={() => respondMutation.mutate({ rsvpId: r.id, instanceRsvpId: r.instanceRsvpId, status: "declined" })}
                          >
                            <X className="w-3 h-3 mr-0.5" /> Decline
                          </Button>
                        </span>
                      ))}
                      {/* Show status badges for already-responded members */}
                      {myRsvpList.filter(r => r.status !== "invited").map(r => (
                        <Badge key={r.id} variant={r.status === "confirmed" ? "default" : "outline"} className="text-[9px] capitalize">
                          {linkedMembers.length > 1 ? `${r.memberName}: ${r.status}` : r.status}
                        </Badge>
                      ))}
                      {/* Leave the group entirely — no further invites */}
                      {myRsvpList.map(r => (
                        <AlertDialog key={`leave-${r.id}`}>
                          <AlertDialogTrigger asChild>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-6 text-[10px] px-2 text-muted-foreground"
                              disabled={leaveMutation.isPending}
                            >
                              <LogOut className="w-3 h-3 mr-0.5" />
                              {linkedMembers.length > 1 ? `${r.memberName}: Leave` : "Leave"}
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Leave this event?</AlertDialogTitle>
                              <AlertDialogDescription>
                                {linkedMembers.length > 1 ? `${r.memberName} will be` : "You'll be"} taken off
                                "{e.title}" and won't get any more invitations or reminders for it. The organiser
                                can add {linkedMembers.length > 1 ? "them" : "you"} again later.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancel</AlertDialogCancel>
                              <AlertDialogAction
                                onClick={() =>
                                  leaveMutation.mutate({ eventId: e.id, memberId: r.club_member_id })
                                }
                              >
                                Leave event
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      ))}
                      {(isCreator || isAdmin) && e.recurrence && e.recurrence !== "once" && (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-9 w-9 border border-warning/40 bg-warning/10 text-warning-foreground hover:bg-warning/20"
                          title="Skip a date"
                          aria-label="Skip a date"
                          onClick={() => setSkipEvent(e)}
                        >
                          <CalendarOff className="w-4 h-4" />
                        </Button>
                      )}
                      {(isCreator || isAdmin) && (
                        <Button size="icon" variant="ghost" className="h-9 w-9 border border-primary/40 bg-primary/10 text-primary hover:bg-primary/20" title="Change courts for one date" aria-label="Change courts for one date" onClick={() => setCourtReleaseEvent(e)}>
                          <LayoutGrid className="w-4 h-4" />
                        </Button>
                      )}
                      {(isCreator || isAdmin) && (
                        <Button
                          size="icon"
                          variant="ghost"
                          className={cn("h-9 w-9 border", e.status === "paused" ? "border-success/40 bg-success/10 text-success-foreground hover:bg-success/20" : "border-warning/40 bg-warning/10 text-warning-foreground hover:bg-warning/20")}
                          title={e.status === "paused" ? "Resume this event" : "Pause this event (no invitations until you resume)"}
                          aria-label={e.status === "paused" ? "Resume this event" : "Pause this event"}
                          disabled={pauseMutation.isPending}
                          onClick={() => pauseMutation.mutate({ eventId: e.id, pause: e.status !== "paused" })}
                        >
                          {e.status === "paused"
                            ? <Play className="w-4 h-4" />
                            : <Pause className="w-4 h-4" />}
                        </Button>
                      )}
                      {(isCreator || isAdmin) && (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-9 w-9 border border-primary/40 bg-primary/10 text-primary hover:bg-primary/20"
                          title="Re-send invitation with the current date and time"
                          aria-label="Re-send invitation with the current date and time"
                          disabled={resendMutation.isPending}
                          onClick={() => resendMutation.mutate(e)}
                        >
                          {resendMutation.isPending
                            ? <Loader2 className="w-4 h-4 animate-spin" />
                            : <Send className="w-4 h-4" />}
                        </Button>
                      )}
                      {(isCreator || isAdmin) && (
                        <AlertDialog onOpenChange={(o) => { if (o) setDeleteBookings(true); }}>
                          <AlertDialogTrigger asChild>
                            <Button size="icon" variant="ghost" className="h-9 w-9 border border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/20" title="Delete event" aria-label="Delete event">
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Delete Event</AlertDialogTitle>
                              <AlertDialogDescription>
                                This will cancel "{e.title}". Choose whether the court bookings made for this event
                                should be cancelled too. This action cannot be undone.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <label className="flex items-start gap-2 rounded-md border border-border p-2.5 cursor-pointer">
                              <Checkbox
                                checked={deleteBookings}
                                onCheckedChange={(v) => setDeleteBookings(!!v)}
                                className="mt-0.5"
                              />
                              <span className="text-xs">
                                Also cancel the court bookings for this event
                                <span className="block text-[11px] text-muted-foreground">
                                  Leave unticked to free the event but keep the courts booked.
                                </span>
                              </span>
                            </label>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Keep Event</AlertDialogCancel>
                              <AlertDialogAction
                                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                onClick={() => cancelMutation.mutate({ eventId: e.id, cancelBookings: deleteBookings })}
                              >
                                Delete Event
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>

                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : !editEvent ? (
        <Card className="p-4 text-center">
          <p className="text-xs text-muted-foreground">No active club events yet.</p>
          <p className="text-[11px] text-muted-foreground mt-1">
            Use events for coaching sessions, weekly club nights, socials or training that need courts booked and members invited. Club tournaments are created under Tournaments.
          </p>
          {canCreateEvents && (
            <p className="text-[11px] text-muted-foreground mt-1" data-testid="member-event-hint">
              As a member you may also create a regular social event between players.
            </p>
          )}

        </Card>
      ) : null}

      {/* Create Event Dialog - Multi-step */}
      <Dialog open={createOpen} onOpenChange={(open) => { setCreateOpen(open); if (!open) resetForm(); }}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-heading">
              {editingEventId ? "Edit Event" : "Create Event"}
              <span className="text-xs font-normal text-muted-foreground ml-2">Step {step} of 3</span>
            </DialogTitle>
          </DialogHeader>

          {/* Step indicators */}
          <div className="flex gap-1 mb-2">
            {[1, 2, 3].map((s) => (
              <div
                key={s}
                className={cn(
                  "h-1 flex-1 rounded-full transition-colors",
                  s <= step ? "bg-primary" : "bg-muted"
                )}
              />
            ))}
          </div>

          {/* STEP 1: Date, Time & Recurrence */}
          {step === 1 && (
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Event Date</Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full justify-start font-normal"
                    >
                      <CalendarPlus className="w-4 h-4 mr-2 text-muted-foreground" />
                      {form.event_date
                        ? format(new Date(form.event_date + "T00:00:00"), "EEE d MMM yyyy")
                        : "Pick a date"}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-auto p-0">
                    <CalendarPicker
                      mode="single"
                      selected={form.event_date ? new Date(form.event_date + "T00:00:00") : undefined}
                      defaultMonth={form.event_date ? new Date(form.event_date + "T00:00:00") : undefined}
                      onSelect={(d) => {
                        if (!d) return;
                        setForm((f) => ({ ...f, event_date: format(d, "yyyy-MM-dd") }));
                      }}
                      initialFocus
                      className="p-3 pointer-events-auto"
                    />
                  </PopoverContent>
                </Popover>
              </div>


              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">Choose the first and last court slots included in this event. Times follow Courts → Booking rules.</p>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5">
                    <Label className="text-xs">First slot</Label>
                    <Select value={form.start_time} onValueChange={(v) => setForm(f => {
                      const first = eventSlots.find(s => s.start === v)!;
                      return { ...f, start_time: v, end_time: f.end_time > v ? f.end_time : first.end };
                    })} disabled={!eventSlots.length}>
                      <SelectTrigger aria-label="First court slot"><SelectValue placeholder="Select first slot" /></SelectTrigger>
                      <SelectContent>{eventSlots.map(s => <SelectItem key={s.start} value={s.start}>{s.start}–{s.end}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Last slot (included)</Label>
                    <Select value={form.end_time} onValueChange={v => setForm(f => ({ ...f, end_time: v }))} disabled={!eventSlots.length}>
                      <SelectTrigger aria-label="Last court slot included"><SelectValue placeholder="Select last slot" /></SelectTrigger>
                      <SelectContent>{eventSlots.filter(s => s.start >= form.start_time).map(s => <SelectItem key={s.end} value={s.end}>{s.start}–{s.end}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                </div>
                {validSlotRange ? (
                  <div className="rounded-lg border bg-muted/30 p-3 space-y-2" aria-label="Included court slots">
                    <p className="text-xs font-semibold">{includedSlots.length} {includedSlots.length === 1 ? "slot" : "slots"} included · {form.start_time}–{form.end_time}</p>
                    <div className="flex flex-wrap gap-1.5">{includedSlots.map(s => <Badge key={s.start} variant="secondary">{s.start}–{s.end}</Badge>)}</div>
                  </div>
                ) : <p className="text-xs text-destructive">{slotSettingsLoading ? "Loading court slots…" : "Select a first and last slot from the court setup to continue."}</p>}
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Repeat</Label>
                <Select value={form.recurrence} onValueChange={(v) => setForm((f) => ({ ...f, recurrence: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {recurrenceChoices.map((r) => (
                      <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {form.recurrence !== "once" && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Number of occurrences</Label>
                  <Select
                    value={String(form.num_instances)}
                    onValueChange={(v) => setForm((f) => ({ ...f, num_instances: parseInt(v) }))}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {occurrenceChoices.map((n) => (
                        <SelectItem key={n} value={String(n)}>{n} occurrences</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] text-muted-foreground">
                    {form.recurrence === "weekly" && `Every ${DAYS[new Date(form.event_date + "T00:00:00").getDay()]} for ${form.num_instances} weeks`}
                    {form.recurrence === "monthly" && `Same day each month for ${form.num_instances} months`}
                    {form.recurrence === "yearly" && `Same date each year for ${form.num_instances} years`}
                  </p>
                </div>
              )}

              <div className="space-y-1.5">
                <Label className="text-xs">Reminder</Label>
                <Select value={form.reminder_hours} onValueChange={(v) => setForm((f) => ({ ...f, reminder_hours: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {REMINDER_OPTIONS.map((r) => (
                      <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          {/* STEP 2: Event Details, Courts & Booking */}
          {step === 2 && (
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label className="text-xs">Title</Label>
                <Input
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="e.g. Friday Social Night"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">Description (optional)</Label>
                <Textarea
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  className="min-h-[60px]"
                  placeholder="Details about the event..."
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">Event Type</Label>
                <Select
                  value={form.event_type}
                  onValueChange={(v) => setForm((f) => ({ ...f, event_type: v }))}
                >

                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {EVENT_TYPES.filter((t) => !t.adminOnly || isAdmin).map((t) => (
                      <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">Must courts be booked for this event?</Label>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={form.reserve_courts === "yes" ? "default" : "outline"}
                    className="h-8 text-xs"
                    onClick={() => setForm((f) => ({ ...f, reserve_courts: "yes" }))}
                  >
                    Yes, book courts
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={form.reserve_courts === "no" ? "default" : "outline"}
                    className="h-8 text-xs"
                    onClick={() => setForm((f) => ({ ...f, reserve_courts: "no", court_ids: [] }))}
                  >
                    No courts needed
                  </Button>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {form.reserve_courts === "no"
                    ? "No court bookings will be made for this event."
                    : "Choose \"Yes\" only if courts must be reserved on the app for this event."}
                </p>
              </div>

              {form.reserve_courts === "yes" && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Courts</Label>
                  <div className="flex flex-wrap gap-2">
                    {(courts || []).map((c) => (
                      <Button
                        key={c.id}
                        type="button"
                        size="sm"
                        variant={form.court_ids.includes(c.id) ? "default" : "outline"}
                        className="h-8 text-xs"
                        onClick={() => toggleCourt(c.id)}
                      >
                        {c.name}
                      </Button>
                    ))}
                  </div>
                  {adminBypass ? (
                    <p className="text-[11px] text-muted-foreground">
                      Booked under {club?.name || "the club"} — free, no booking limits.
                    </p>
                  ) : (
                    <p className="text-[11px] text-muted-foreground">
                      Members may book 1 peak-hour and 1 off-peak court slot per occurrence.
                    </p>
                  )}
                  {!bookingLimit.ok && (
                    <p className="text-[11px] text-destructive">{bookingLimit.message}</p>
                  )}
                </div>
              )}


              </div>
          )}


          {/* STEP 3: Invites & Light Fees */}
          {step === 3 && (
            <div className="space-y-4 py-2">
              {/* Invite Scope */}
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Invite</Label>
                <Select value={form.invite_scope} onValueChange={(v) => { skipScopePretick.current = false; setForm((f) => ({ ...f, invite_scope: v, invite_scope_id: "", selected_member_ids: [] })); }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Members</SelectItem>
                    <SelectItem value="category">By Fee Category</SelectItem>
                    <SelectItem value="league">By League</SelectItem>
                    <SelectItem value="selected">Selected Members</SelectItem>
                    <SelectItem value="none">No invitation</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Notification channels */}
              {form.invite_scope !== "none" && (
                <div className="space-y-2 rounded-md border p-3">
                  <Label className="text-xs font-medium">Notify invitees via</Label>
                  <div className="flex items-center justify-between">
                    <Label htmlFor="notify-push" className="text-xs font-normal cursor-pointer">
                      Push notification
                    </Label>
                    <Switch
                      id="notify-push"
                      checked={form.notify_push}
                      onCheckedChange={(v) => setForm((f) => ({ ...f, notify_push: v }))}
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <Label htmlFor="notify-email" className="text-xs font-normal cursor-pointer">
                      Email invite
                    </Label>
                    <Switch
                      id="notify-email"
                      checked={form.notify_email}
                      onCheckedChange={(v) => setForm((f) => ({ ...f, notify_email: v }))}
                    />
                  </div>
                  {canUseClubWhatsApp ? (
                    <div className="flex items-center justify-between">
                      <Label htmlFor="notify-whatsapp" className="text-xs font-normal cursor-pointer">
                        WhatsApp invite <span className="text-muted-foreground">(Yes/No reply)</span>
                      </Label>
                      <Switch
                        id="notify-whatsapp"
                        checked={form.notify_whatsapp}
                        onCheckedChange={(v) => setForm((f) => ({ ...f, notify_whatsapp: v }))}
                      />
                    </div>
                  ) : adminBypass ? (
                    <div
                      className="flex items-center justify-between"
                      title="WhatsApp messaging is not activated for your club. Activate it in Club Admin → WhatsApp."
                    >
                      <span className="text-xs font-normal text-muted-foreground">
                        WhatsApp invite{" "}
                        <a
                          href="/club-admin?tab=whatsapp"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline text-primary"
                        >
                          Activate
                        </a>
                      </span>
                      <Switch checked={false} disabled />
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-normal text-muted-foreground">
                        WhatsApp invite <span className="text-[11px]">(from your own number)</span>
                      </span>
                      <button
                        type="button"
                        className="text-xs underline text-primary shrink-0"
                        onClick={() => window.open(buildOwnWhatsAppShareUrl(), "_blank", "noopener")}
                      >
                        Share
                      </button>
                    </div>
                  )}
                  {!form.notify_push && !form.notify_email && !form.notify_whatsapp && (
                    <p className="text-[11px] text-muted-foreground">
                      Invitees will still see the event in-app but won't be notified.
                    </p>
                  )}
                  {!adminBypass && (
                    <p className="text-[11px] text-muted-foreground">
                      Club-billed WhatsApp invites are admin-only. "Share" opens WhatsApp on your device so
                      you can send the invite yourself — no cost to the club.
                    </p>
                  )}
                  {form.notify_whatsapp && (
                    <p className="text-[11px] text-muted-foreground">
                      WhatsApp messages are billed to your club. Replies update the RSVP automatically.
                    </p>
                  )}
                  {editingEventId && (
                    <div className="flex items-center justify-between pt-2 border-t border-border">
                      <Label htmlFor="notify-change" className="text-xs font-normal cursor-pointer pr-3">
                        Tell everyone about this change now
                        <span className="block text-[11px] text-muted-foreground font-normal">
                          Off: nobody is messaged when you save — they get the normal reminder before the event.
                        </span>
                      </Label>
                      <Switch
                        id="notify-change"
                        checked={form.notify_on_change}
                        onCheckedChange={(v) => setForm((f) => ({ ...f, notify_on_change: v }))}
                      />
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between rounded-md border p-3">
                <Label htmlFor="allow-self-join" className="text-xs font-normal cursor-pointer pr-3">
                  Let other members join
                  <span className="block text-[11px] text-muted-foreground font-normal">
                    Members who weren't invited can see this event and tap "Join group".
                  </span>
                </Label>
                <Switch
                  id="allow-self-join"
                  checked={form.allow_self_join}
                  onCheckedChange={(v) => setForm((f) => ({ ...f, allow_self_join: v }))}
                />
              </div>




              {form.invite_scope === "category" && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Category</Label>
                  <Select value={form.invite_scope_id} onValueChange={(v) => { skipScopePretick.current = false; setForm((f) => ({ ...f, invite_scope_id: v })); }}>
                    <SelectTrigger><SelectValue placeholder="Select category" /></SelectTrigger>
                    <SelectContent>
                      {(feeCategories || []).map((c) => (
                        <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {form.invite_scope === "league" && (
                <div className="space-y-1.5">
                  <Label className="text-xs">League</Label>
                  <Select value={form.invite_scope_id} onValueChange={(v) => { skipScopePretick.current = false; setForm((f) => ({ ...f, invite_scope_id: v })); }}>
                    <SelectTrigger><SelectValue placeholder="Select league" /></SelectTrigger>
                    <SelectContent>
                      {(leagues || []).map((l) => (
                        <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {(form.invite_scope === "selected"
                || (form.invite_scope === "league" && form.invite_scope_id)
                || (form.invite_scope === "category" && form.invite_scope_id)) && (
                <div className="space-y-1.5">
                  <Label className="text-xs">
                    {form.invite_scope === "league"
                      ? `League members (${form.selected_member_ids.length} selected — untick to exclude)`
                      : form.invite_scope === "category"
                      ? `Category members (${form.selected_member_ids.length} selected — untick to exclude)`
                      : `Select Members (${form.selected_member_ids.length} selected)`}
                  </Label>
                  {form.selected_member_ids.length > 1 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-6 text-[11px] px-2"
                      onClick={() => setForm((f) => ({ ...f, selected_member_ids: f.selected_member_ids.filter((id) => id === activeMember?.id || guestPlayers.some((g) => g.memberId === id)) }))}
                    >
                      Untick all
                    </Button>
                  )}
                  <Input
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Search members…"
                    className="h-7 text-xs"
                  />
                  <div className="max-h-48 overflow-y-auto rounded-md border border-border p-2 space-y-1">
                    {(members || [])
                      .filter((m) => (m.name || "").toLowerCase().includes(memberSearch.trim().toLowerCase()))
                      // A visitor already on the visiting-player list must not be invited a second time here.
                      .filter((m) => !guestPlayers.some((g) => g.memberId === m.id))
                      .map((m) => (
                      <label
                        key={m.id}
                        className={cn(
                          "flex items-center gap-2 rounded-md px-2 py-1.5 cursor-pointer hover:bg-accent/50 transition-colors text-sm",
                          form.selected_member_ids.includes(m.id) && "bg-accent"
                        )}
                      >
                        <Checkbox
                          checked={form.selected_member_ids.includes(m.id)}
                          onCheckedChange={() => toggleSelectedMember(m.id)}
                        />
                        <span className="text-xs">{m.name || "Unnamed"}</span>
                      </label>
                    ))}
                    {(members || []).filter((m) => (m.name || "").toLowerCase().includes(memberSearch.trim().toLowerCase())).length === 0 && (
                      <p className="text-[11px] text-muted-foreground py-2 text-center">No members match "{memberSearch.trim()}".</p>
                    )}
                  </div>
                </div>
              )}

              <EventGuestPicker
                clubId={clubId}
                guests={guestPlayers}
                invitedMemberGuests={invitedVisitorMembers}
                payerOptions={(members || []).filter((m) => form.selected_member_ids.includes(m.id)).map((m) => ({ memberId: m.id, name: m.name || "Unnamed" }))}
                onChange={setGuestPlayers}
                onRemoveInvitedMember={toggleSelectedMember}
              />

              {/* Court Availability Warning */}
              {courtConflicts && courtConflicts.length > 0 && (
                <div className="rounded-lg border border-destructive/50 bg-destructive/5 p-3 space-y-1.5">
                  <p className="text-xs font-medium text-destructive">⚠ Court conflicts found</p>
                  <p className="text-[11px] text-muted-foreground">
                    The following courts already have bookings that overlap with your event times:
                  </p>
                  <div className="max-h-32 overflow-y-auto space-y-0.5">
                    {courtConflicts.map((c: any) => {
                      const courtName = (courts || []).find((ct) => ct.id === c.court_id)?.name || `Court ${c.court_id}`;
                      return (
                        <p key={c.id} className="text-[11px] text-destructive">
                          {courtName} · {c.date} · {String(c.start_time).slice(0, 5)}–{String(c.end_time).slice(0, 5)}
                          {c.guest_name ? ` (${c.guest_name})` : ""}
                        </p>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-muted-foreground italic">
                    You can still create the event, but the conflicting slots are already booked.
                  </p>
                </div>
              )}

              {/* Court booking summary — no toggles, the role decides */}
              <div className="rounded-lg border border-border p-3 space-y-2">
                <Label className="text-xs font-medium">Court booking</Label>
                {adminBypass ? (
                  <p className="text-[11px] text-muted-foreground">
                    This is a club event arranged by club management, so the courts are booked under{" "}
                    <strong>{club?.name || "the club"}</strong> — no court fees, and no limit on the time, number of
                    courts or occurrences. Light fees are separate and follow your choice below
                    {form.light_fee_split === "attendees"
                      ? " — you chose to split them equally among the confirmed attendees."
                      : form.light_fee_split === "none"
                        ? " — you chose to have the club cover them."
                        : " — you chose to pay them yourself as the organiser."}
                  </p>
                ) : (
                  <p className="text-[11px] text-muted-foreground">
                    Courts are booked in your name, so the club's normal court fees and booking limits apply — members
                    may book <strong>1 peak-hour</strong> and <strong>1 off-peak</strong> court slot per occurrence.
                  </p>
                )}
                {!bookingLimit.ok && (
                  <div className="rounded-md border border-destructive/50 bg-destructive/5 p-2">
                    <p className="text-[11px] text-destructive">{bookingLimit.message}</p>
                  </div>
                )}
              </div>


              {/* Light Fees */}
              <div className="rounded-lg border border-border p-3 space-y-2">
                <Label className="text-xs font-medium">Light Fees</Label>
                <p className="text-[11px] text-muted-foreground">Who pays for the court lights?</p>
                <Select value={form.light_fee_split} onValueChange={(v) => setForm((f) => ({ ...f, light_fee_split: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {lightFeeChoices(eventsUnlimited).includes("none") && <SelectItem value="none">No fees (club covers)</SelectItem>}
                    <SelectItem value="creator">Myself (event creator)</SelectItem>
                    <SelectItem value="attendees">Split equally among attendees</SelectItem>
                  </SelectContent>
                </Select>
                {form.light_fee_split === "attendees" && (
                  <>
                    <div className="flex items-center justify-between gap-3 rounded-md border border-border p-2">
                      <Label htmlFor="creator-shares-light-fees" className="text-xs font-medium">Event creator shares in the fees</Label>
                      <Switch id="creator-shares-light-fees" data-testid="creator-shares-light-fees"
                        checked={form.creator_shares_light_fees}
                        onCheckedChange={(v) => setForm((f) => ({ ...f, creator_shares_light_fees: v }))} />
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {form.creator_shares_light_fees
                        ? "After the event you confirm who played; the light fees for all the courts are then added up and shared equally among them. Nothing is charged before that, and with nobody ticked you pay. Visiting players' shares go onto your account, one line per player."
                        : "You do not pay a player's share. After the event you confirm who played; the fees are shared equally among everyone ticked. Visiting players' shares still go onto your account, one line per player, for you to collect from them."}
                    </p>
                  </>
                )}
                {form.light_fee_split === "creator" && (
                  <p className="text-[11px] text-muted-foreground">
                    Light fees for this event are charged to you as the event creator.
                  </p>
                )}
                {form.light_fee_split === "none" && (
                  <p className="text-[11px] text-muted-foreground">
                    No light fees will be charged — the club covers the cost.
                  </p>
                )}

                {clubLightsAuto && (
                  <p className="pt-2 border-t border-border text-[11px] text-muted-foreground" data-testid="event-lights-auto-note">
                    The court lights switch on automatically at the event start time.
                  </p>
                )}
              </div>

              {/* Summary */}
              <div className="rounded-lg bg-muted/50 p-3 space-y-1">
                <p className="text-xs font-medium">Summary</p>
                <p className="text-[11px] text-muted-foreground">
                  <strong>{form.title || "Untitled"}</strong> · {form.event_type}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {format(new Date(form.event_date + "T00:00:00"), "EEE d MMM yyyy")} · {form.start_time}–{form.end_time}
                </p>
                {form.recurrence !== "once" && (
                  <p className="text-[11px] text-muted-foreground">
                    Repeats {form.recurrence} × {form.num_instances} occurrences
                  </p>
                )}
                <p className="text-[11px] text-muted-foreground">
                  Courts: {form.reserve_courts === "yes" ? form.court_ids.length : "not booked"} · Lights: {form.light_fee_split === "attendees" ? "Split among attendees" : form.light_fee_split === "none" ? "No light fees (club covers)" : "Event creator pays"}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Courts booked under: {adminBypass ? `${club?.name || "Club"} (club event — no court fees; light fees as chosen above)` : (activeMember?.name || "you")}
                </p>

                <p className="text-[11px] text-muted-foreground">
                  Reminder: {form.reminder_hours}h before each occurrence
                </p>
              </div>
            </div>
          )}

          <DialogFooter className="flex-row gap-2">
            {step > 1 && (
              <Button variant="outline" onClick={() => setStep((s) => s - 1)} className="gap-1">
                <ChevronLeft className="w-3 h-3" /> Back
              </Button>
            )}
            <div className="flex-1" />
            {step === 1 && (
              <Button variant="outline" onClick={() => { setCreateOpen(false); onClose?.(); }}>Cancel</Button>
            )}
            {step < 3 ? (
              <Button
                onClick={() => setStep((s) => s + 1)}
                disabled={step === 1 ? !canGoStep2 : !canGoStep3}
                className="gap-1"
              >
                Next <ChevronRight className="w-3 h-3" />
              </Button>
            ) : (
              <Button
                onClick={() => editingEventId ? editMutation.mutate() : createMutation.mutate()}
                disabled={!validSlotRange || !bookingLimit.ok || (editingEventId ? editMutation.isPending : createMutation.isPending)}
              >
                {editingEventId
                  ? (editMutation.isPending ? "Saving..." : "Save Changes")
                  : (createMutation.isPending ? "Creating..." : "Create Event")}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Skip a single date of a repeating event */}
      {courtReleaseEvent && <EventCourtReleaseDialog event={courtReleaseEvent} onClose={() => setCourtReleaseEvent(null)} />}
      <Dialog open={!!skipEvent} onOpenChange={(o) => { if (!o) setSkipEvent(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-base">Skip a date — {skipEvent?.title}</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">
            Skipping a date cancels that one occurrence only. Anyone who confirmed is told it is off,
            the courts for that date are released, and the rest of the series carries on as normal.
          </p>
          <div className="max-h-72 overflow-y-auto space-y-1.5">
            {(skipInstances || []).length === 0 && (
              <p className="text-xs text-muted-foreground">No upcoming dates.</p>
            )}
            {(skipInstances || []).map((inst: any) => {
              const skipped = String(inst.status) !== "scheduled";
              return (
                <div key={inst.id} className="flex items-center justify-between gap-2 rounded-md border border-border p-2">
                  <span className={cn("text-xs", skipped && "line-through text-muted-foreground")}>
                    {format(new Date(String(inst.instance_date) + "T00:00:00"), "EEE d MMM yyyy")}
                  </span>
                  <Button
                    size="sm"
                    variant={skipped ? "outline" : "ghost"}
                    className="h-6 text-[10px] px-2"
                    disabled={skipInstanceMutation.isPending}
                    onClick={() =>
                      skipInstanceMutation.mutate({
                        instanceId: inst.id,
                        date: String(inst.instance_date),
                        skip: !skipped,
                      })
                    }
                  >
                    {skipped ? "Put back" : "Skip"}
                  </Button>
                </div>
              );
            })}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSkipEvent(null)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
