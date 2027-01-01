import { DashboardDeviceControls } from "@/components/DashboardDeviceControls";
import { hasPlayingMembership } from "@/lib/non-playing-staff";
import { buildTimeSlots } from "@/lib/bookings/court-slots";
import { functionErrorMessage } from "@/lib/function-error";
import { bookingsForGridRow, champsGridLayout, championshipGridMinutes } from "@/lib/booking-grid";
import { isPeakSlot as isPeakSlotShared, toHHMM } from "@/lib/peak-hours";
import { PeakTimeIndicator } from "@/components/PeakTimeIndicator";
import { ClubControlNotice } from "@/components/ClubControlNotice";
import { MemberHomeNotices } from "@/components/MemberHomeNotices";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { startClubCheckout, readReturnSession, pollStitchPayment, clearPendingClubSession, clearReturnParams } from "@/lib/club-payments";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/PageHeader";
import { useIsMobile } from "@/hooks/use-mobile";
import { useLinkedDay } from "@/hooks/use-linked-day";
import { GoBookBalance } from "@/components/GoBookBalance";
import { BackToDashboard } from "@/components/BackToDashboard";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  Mail,
  MessageCircle,
  Calendar as CalendarIcon,
  CalendarCheck,
  Clock,
  MapPin,
  Users,
  Swords,
  AlertTriangle,
  Info,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { isRiversideMemberPilot } from "@/lib/member-pilot";
import { bookForCandidates, bookingLimitsApply, resolveBookingParty } from "@/lib/bookings/book-for";
import { bookingDaysAhead, bookingOpensOn, isWithinBookingWindow } from "@/lib/bookings/booking-window";
import { clubForMember, dailyBookingLimitApplies, memberLightFeePerHour, membershipTypeBlock } from "@/lib/bookings/category-rules";
import { isSlotInProgress, lightFeePerSlot as lightFeeAmountPerSlot } from "@/lib/bookings/light-fee-display";
import { useMemberBookingRules } from "@/hooks/use-booking-category-rules";
import { canWatchSlot, dayFromSearch, watchForBooking, type SlotWatch } from "@/lib/bookings/slot-watch";
import { bookingActivityKind, bookingLightFeePayer, eventSettingsForBooking, newBookingPartnerDefaults, bookingLightSplitForPartner } from "@/lib/bookings/booking-presentation";
import { isGameOn, isGameOver } from "@/lib/bookings/end-game";
import { lateCancelRule } from "@/lib/peak-cancel-rules";
import { bookingGridLabel, courtDay, isClosed, reservedSlotTap } from "@/lib/bookings/court-day";
import { MemberBookingSheet, type BookingDraft } from "@/components/MemberBookingSheet";
import { MemberBookingDetails } from "@/components/MemberBookingDetails";
import { BookingLightShare } from "@/components/LightShare";
import { useLightShares } from "@/hooks/use-light-share";
import { EndGameSheet } from "@/components/EndGameSheet";
import { PlayingCardPlace } from "@/components/PlayingCard";
import { WindowMessages } from "@/components/WindowMessages";
import { MemberCourtsGrid, MemberCourtsTop, minutesInto, playsIn } from "@/components/MemberCourtsDay";
import { motion, AnimatePresence } from "framer-motion";
import { format, addDays, subDays, getISODay, isToday, isTomorrow, isPast, parseISO } from "date-fns";
import { GOBOOK_NOT_SYNCED_LABEL, gobookChangeDecision, gobookSendOutcome, gobookSubmitMode } from "@/lib/bookings/gobook-change";
import { canSetGobookPartner, gobookPartnerCandidates } from "@/lib/bookings/gobook-partner";
import { canChangeBookingOpponent } from "@/lib/bookings/booking-opponent";
import { useMinute } from "@/hooks/use-minute";
import { useBookings, useCancelBooking, useCreateBooking, useCreateChallenge, useProfile } from "@/hooks/use-data";
import {
  availableChannels,
  normaliseChannels,
  sendBookingMessage,
} from "@/lib/booking-notify";
import { BookingMessageChoices } from "@/components/BookingMessageChoices";
import { isQuickBooking, quickBookingChoices, type MessageChoices, type MessageOptions } from "@/lib/bookings/message-choices";
import { useAuth } from "@/contexts/AuthContext";
import { useMemberContext } from "@/contexts/MemberContext";
import { toast } from "sonner";
import { Zap, ZapOff, ArrowRightLeft, ChevronsUpDown, Check } from "lucide-react";
import { ShareBookingDialog } from "@/components/ShareBookingDialog";
import { BulkLeagueBookingsDialog } from "@/components/BulkLeagueBookingsDialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuCheckboxItem } from "@/components/ui/dropdown-menu";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

import { buildGoogleCalendarEventUrl, openExternalUrl } from "@/lib/google-calendar";
import { useMyClub, useIsSuperAdmin, useIsClubAdmin } from "@/hooks/use-club";
import { useClubCurrency } from "@/hooks/use-currency";
import { useMemberAccessGate } from "@/hooks/use-member-access-gate";
import { MemberSuspensionBanner } from "@/components/MemberSuspensionBanner";
import { useHasPermission, useMyPermissionsStatus } from "@/hooks/use-club-permissions";
import { OpsBookingDialog } from "@/components/OpsBookingDialog";
import { Wrench } from "lucide-react";
import { fromExt } from "@/lib/supabase-ext";
import { enqueueOutbox } from "@/lib/outbox";
import { checkBookingBalance } from "@/lib/booking-balance-gate";
import { visitorFeeCheckApplies } from "@/lib/visitor-fee-prepay";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import { champMatchToBookingLabel } from "@/lib/tournaments/booking-label";
import { projectCourtFixtures } from "@/lib/tournaments/projected-court-fixtures";
import { getGroupLabel } from "@/lib/tournament-formats/group-labels";
import { attachCategoryRenames } from "@/lib/tournament-formats/category-renames";
import { visitorBookingDecision } from "@/lib/visitor-pass";
import { isVisitorWithoutLivePass } from "@/lib/booking-visible-players";
import { ScheduleMatchDialog } from "@/components/tournaments/ScheduleMatchDialog";
import { isChampsReservation } from "@/lib/tournaments/self-schedule";
import { uitsigLadiesBRoundFromDeadline } from "@/lib/tournaments/uitsig-ladies-b-round-labels";
import { championshipOnlyDay } from "@/lib/tournaments/reservation-day";
import { fixtureScheduleState } from "@/lib/tournaments/fixture-scheduling";
import { useMyVisitorPass, useVisitorPassOptions } from "@/hooks/use-visitor-pass";


function timeToMinutes(t: string) {
  const [hh, mm] = t.split(":").map((x) => Number(x));
  return hh * 60 + mm;
}

async function extractFunctionError(data: unknown, error: unknown): Promise<string | null> {
  const dataError = (data as { error?: string; booking_id?: string | number } | null);
  if (dataError?.error) {
    return `${String(dataError.error)}${dataError.booking_id ? ` (GoBook BookingId: ${dataError.booking_id})` : ""}`;
  }
  if (!error) return null;
  const ctx = (error as { context?: Response }).context;
  if (ctx && typeof ctx.text === "function") {
    try {
      const txt = await ctx.clone().text();
      const parsed = JSON.parse(txt);
      if (parsed?.error) {
        return `${String(parsed.error)}${parsed.booking_id ? ` (GoBook BookingId: ${parsed.booking_id})` : ""}`;
      }
    } catch { /* ignore */ }
  }
  return (error as Error).message || "Request failed";
}

function minutesToTime(m: number) {
  const mm = ((m % 60) + 60) % 60;
  const hh = Math.floor(m / 60);
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

function addMinutesToTime(t: string, delta: number) {
  return minutesToTime(timeToMinutes(t) + delta);
}

function formatTimeDisplay(t: string) {
  return t;
}

function lightFeePayerText(payer: ReturnType<typeof bookingLightFeePayer>) {
  switch (payer) {
    case "event_attendees": return "Shared by players who attended";
    case "event_attendees_without_creator": return "Shared by players who attended; booker pays no player's share";
    case "event_creator": return "Event creator pays";
    case "event_unknown": return "Event settings apply";
    case "shared": return "Split 50/50";
    case "club": return "Club cost";
    default: return "Booker pays";
  }
}

const timeSlots = buildTimeSlots(30);


function isPeakSlot(date: Date, startTime: string, club: any | null | undefined) {
  return isPeakSlotShared(date, startTime, club);
}

// courts are loaded dynamically from the database

function getDateLabel(date: Date) {
  const midnight = new Date(); midnight.setHours(0,0,0,0);
  if (date < midnight) return "History";
  if (isToday(date)) return "Today";
  if (isTomorrow(date)) return "Tomorrow";
  return format(date, "EEEE");
}

// Quick date chips for the club's booking window (default 7 days) (+ admin: 30 days, super-admin: 365 days)
// `pickerOnly` leaves the days out: the member design draws its own.
function DateChips({ selectedDate, onSelect, isAdmin, isSuperAdmin, daysAhead = 7, pickerOnly = false }: { selectedDate: Date; onSelect: (d: Date) => void; isAdmin?: boolean; isSuperAdmin?: boolean; daysAhead?: number; pickerOnly?: boolean }) {
  const today = new Date();
  const days = Array.from({ length: daysAhead }, (_, i) => addDays(today, i));
  const [pickerOpen, setPickerOpen] = useState(false);
  const todayMidnight = new Date(); todayMidnight.setHours(0,0,0,0);
  const maxDate = addDays(todayMidnight, 365);
  // Admins may look back into history: 30 days for club admins, a full year for super-admins.
  const minDate = addDays(todayMidnight, isSuperAdmin ? -365 : isAdmin ? -30 : 0);
  const canPick = isAdmin || isSuperAdmin;
  const selectedBeyondStrip = selectedDate > addDays(todayMidnight, daysAhead - 1);
  const selectedInPast = selectedDate < todayMidnight;

  return (
    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 px-4 scrollbar-hide">
      {!pickerOnly && days.map((day) => {
        const isSelected = format(day, "yyyy-MM-dd") === format(selectedDate, "yyyy-MM-dd");
        return (
          <button
            key={day.toISOString()}
            onClick={() => onSelect(day)}
            className={cn(
              "flex flex-col items-center min-w-[3.2rem] px-2 py-2 rounded-xl text-xs font-medium transition-all",
              isSelected
                ? "bg-primary text-primary-foreground shadow-md shadow-primary/25"
                : "bg-card hover:bg-secondary border border-border/50"
            )}
          >
            <span className={cn("text-[10px] uppercase tracking-wider", isSelected ? "text-primary-foreground/80" : "text-muted-foreground")}>
              {format(day, "EEE")}
            </span>
            <span className="text-base font-bold mt-0.5">{format(day, "d")}</span>
          </button>
        );
      })}
      {canPick && (
        <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
          <PopoverTrigger asChild>
            <button
              className={cn(
                "flex flex-col items-center justify-center min-w-[3.2rem] px-2 py-2 rounded-xl text-xs font-medium transition-all",
                selectedBeyondStrip
                  ? "bg-primary text-primary-foreground shadow-md shadow-primary/25"
                  : "bg-card hover:bg-secondary border border-border/50 border-dashed"
              )}
              title={selectedInPast
                ? "Viewing history"
                : "Pick a date (up to 30 days back or 30 days ahead) — admin only"}
            >
              <CalendarIcon className="w-4 h-4" />
              <span className="text-[10px] uppercase tracking-wider mt-0.5">
                {selectedBeyondStrip || selectedInPast ? format(selectedDate, "d MMM") : "Pick"}
              </span>
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar
              mode="single"
              selected={selectedDate}
              onSelect={(d) => { if (d) { onSelect(d); setPickerOpen(false); } }}
              disabled={(d) => d < minDate || d > maxDate}
              initialFocus
              className={cn("p-3 pointer-events-auto")}
            />
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}


/** This booking's time is running now. */
const hasStarted = (b: any) => {
  const [from, to] = [b.start_time, b.end_time].map((t) => timeToMinutes(String(t || "")));
  return isSlotInProgress(String(b.date), String(b.start_time).slice(0, 5), to - from);
};

/** A court tapped on Home. */
export type HomeTap = { date: string; court: number; time: string };

/** The Courts page. With `tap` it is only its windows: Home opens them over itself, with all the same rules. `onOpened` tells Home that the tap is answered. */
export default function Bookings({ tap, onOpened }: { tap?: HomeTap; onOpened?: () => void } = {}) {
  const [selectedDate, setSelectedDate] = useState(() => tap ? parseISO(tap.date) : dayFromSearch(window.location.search));
  useLinkedDay(setSelectedDate);
  const [bookingDetails, setBookingDetails] = useState<any | null>(null);
  const [memberSearchOpen, setMemberSearchOpen] = useState(false);
  const [visitorSearchOpen, setVisitorSearchOpen] = useState(false);
  const [bookForOpen, setBookForOpen] = useState(false);
  const [bookingDialog, setBookingDialog] = useState<BookingDraft | null>(null);
  // Over Home, after its windows are closed, nothing is asked again every half minute.
  const every = (ms: number) => (tap && !bookingDetails && !bookingDialog ? false : ms);
  const [calendarPrompt, setCalendarPrompt] = useState<{
    open: boolean;
    bookingId: string;
    courtId: number;
    dateStr: string;
    startTime: string;
    endTime: string;
    isFriendly: boolean;
    opponentName: string | null;
    opponentEmail: string | null;
  }>({
    open: false,
    bookingId: "",
    courtId: 1,
    dateStr: "",
    startTime: "",
    endTime: "",
    isFriendly: false,
    opponentName: null,
    opponentEmail: null,
  });
  const [topUpPrompt, setTopUpPrompt] = useState<{
    open: boolean;
    shortfall: number;
    currentOwing: number;
    planAllowedDebt: number;
    requiredBuffer: number;
  }>({ open: false, shortfall: 0, currentOwing: 0, planAllowedDebt: 0, requiredBuffer: 0 });
  // Visitor fee payable immediately (club switch): the member pays the fee by
  // card before the booking is made when their account credit is short.
  const [visitorFeePrompt, setVisitorFeePrompt] = useState<{ open: boolean; amount: number; bookingId: string; starting: boolean }>({
    open: false, amount: 0, bookingId: "", starting: false,
  });
  const visitorFeePaidRef = useRef(false);
  const [visitorFeePaidTick, setVisitorFeePaidTick] = useState(0);
  const [shareDialog, setShareDialog] = useState<{
    open: boolean;
    bookingId: string;
    courtId: number;
    dateStr: string;
    startTime: string;
    endTime: string;
    opponentName: string | null;
  }>({ open: false, bookingId: "", courtId: 1, dateStr: "", startTime: "", endTime: "", opponentName: null });
  const navigate = useNavigate();
  const [bulkLeagueOpen, setBulkLeagueOpen] = useState(false);
  const { user } = useAuth();
  const { activeMember, linkedMembers, isAdmin: isRoleAdmin, isViewingAs } = useMemberContext();
  // While viewing as a player, "Myself" is that player: name him, and let a search for his name find him.
  const bookForSelfLabel = isViewingAs && activeMember?.name ? `${activeMember.name} (the player you are viewing as)` : "Myself";
  // Chairman / vice chairman / other office bearers with full club admin may
  // manage court bookings (finance is the only chairman restriction).
  const { isFullAdmin: isOfficerFullAdmin } = useMyPermissionsStatus();
  const isMemberAdmin = !!(isRoleAdmin || isOfficerFullAdmin);
  const isSuperAdmin = useIsSuperAdmin();
  const { data: me } = useProfile();
  const courtCheckinsEnabled = !!(me as any)?.court_checkins_enabled;
  const { data: myClubData } = useMyClub();
  const isFullAdmin = useIsClubAdmin();
  const canBypassBookingLimits = useHasPermission("bookings_unlimited");
  const canBypassNonPeak = useHasPermission("bookings_unlimited_non_peak");
  const canOpsBook = useHasPermission("ops_booking");
  // "Bookings for others": may change or cancel other members' bookings.
  const canManageOthersBookings = useHasPermission("bookings_others");
  const [opsDialogOpen, setOpsDialogOpen] = useState(false);
  const bookingLimitsBypassed = isFullAdmin || canBypassBookingLimits;
  const myClub = myClubData?.club;
  const memberPilot = isRiversideMemberPilot(myClub);
  const isMobile = useIsMobile();
  // Windows are drawn outside the page, so each needs the member design itself.
  const memberWindow = memberPilot && "member-pilot member-pilot-window";
  // Reserved "Club Championships" slots: a Champs player taps one to book
  // their own unscheduled match into it (names replace the hold).
  const [champSlotMatch, setChampSlotMatch] = useState<any | null>(null);
  const [champInitialSlot, setChampInitialSlot] = useState<{ date: string; courtId: number; time: string } | null>(null);
  const [champPickerOpen, setChampPickerOpen] = useState(false);
  const { data: myOpenChampMatches = [] } = useQuery({
    queryKey: ["bookings-my-open-champ-matches", myClub?.id, activeMember?.id],
    enabled: !!myClub?.id && !!activeMember?.id,
    queryFn: async () => {
      const id = activeMember!.id;
      const { data } = await (supabase as any)
        .from("club_champs_matches")
        .select("*, champ:champ_id(name, club_id, status, end_date, match_duration_minutes, court_ids), player_a:player_a_member_id(name), player_b:player_b_member_id(name)")
        .or(`player_a_member_id.eq.${id},player_b_member_id.eq.${id},partner_a_member_id.eq.${id},partner_b_member_id.eq.${id}`)
        .not("status", "in", "(completed,forfeited,walkover,cancelled)");
      // Finished/cancelled tournaments never offer leftover fixtures to link.
      return ((data || []) as any[]).filter((m) => m.champ?.club_id === myClub!.id
        && !["completed", "cancelled", "archived"].includes(String(m.champ?.status || "").toLowerCase())
        && fixtureScheduleState(m) === "unscheduled");
    },
  });
  // Restrict only the selected day with active holds, not every future date.
  const todayStr = format(new Date(), "yyyy-MM-dd");
  const { data: champsHoldDates = [] } = useQuery({
    queryKey: ["bookings-champs-hold-dates", myClub?.id, todayStr],
    enabled: !!myClub?.id,
    refetchInterval: every(30_000),
    queryFn: async () => {
      const { data } = await fromExt("bookings")
        .select("date, external_id, external_booker_name, user_id, opponent_id, club_member_id, opponent_member_id")
        .eq("club_id", myClub!.id)
        .eq("status", "active")
        .gte("date", todayStr)
        .ilike("external_booker_name", "club championship%");
      // New optional player blocks reserve only their own court/time; ordinary
      // paid slots on the same day remain available. Legacy all-day mode stays.
      return [...new Set(((data || []) as any[]).filter((b) => isChampsReservation(b) && !String(b.external_id ?? "").includes(":player-block:")).map((b) => String(b.date)))].sort();
    },
  });
  const champsOnly = championshipOnlyDay(champsHoldDates, format(selectedDate, "yyyy-MM-dd"), isSuperAdmin);
  const { format: fmtMoney } = useClubCurrency();
  const money = (n: number) => fmtMoney(n, 2);
  // Booking-provider settings are read straight from the club row. The club
  // object handed to this page can come from several sources (membership join,
  // tenant context) and some of those carry a reduced column set, which used to
  // make the "setup not finished" warning vanish after a hard refresh.
  const { data: bookingSettings, isFetched: settingsFetched } = useQuery({
    queryKey: ["club-booking-provider", myClub?.id],
    queryFn: async () => {
      const { data } = await fromExt("clubs")
        .select("external_booking_provider, external_booking_url, external_booking_label, uses_gobook, gobook_url, gobook_api_enabled")
        .eq("id", myClub!.id)
        .maybeSingle();
      return (data as any) || null;
    },
    enabled: !!myClub?.id,
    staleTime: 60_000,
  });
  const clubBooking: any = bookingSettings || (myClub as any) || {};
  const externalProvider = (clubBooking.external_booking_provider as string | null) ||
    (clubBooking.uses_gobook ? "gobook" : null);
  const externalUrl = (clubBooking.external_booking_url as string | undefined) ||
    (clubBooking.gobook_url as string | undefined);
  const externalLabel = (clubBooking.external_booking_label as string | undefined) ||
    (externalProvider === "gobook" ? "GoBook" : externalProvider === "courtmanager" ? "Court Manager" : "the booking system");
  const usesExternalBooking = !!externalProvider && externalProvider !== "none" && !!externalUrl;
  // Official GoBook API mode: one club-level API account, no member logins.
  const gobookApiMode = externalProvider === "gobook" && !!clubBooking.gobook_api_enabled;
  const bookingProviderActive = gobookApiMode || usesExternalBooking;
  // Admin picked an external provider but hasn't finished the setup (no URL,
  // or GoBook chosen without the API connection enabled yet).
  const externalSetupIncomplete =
    !!externalProvider && externalProvider !== "none" && !gobookApiMode &&
    (!externalUrl || externalProvider === "gobook");

  const lightsIntegrationEnabled = !!(myClub as any)?.lights_integration_enabled;
  // Automatic lights are standard wherever the integration is enabled (server-enforced too).
  const lightsAlwaysAuto = lightsIntegrationEnabled;

  // Booking messages follow the club's Booking rules only; members cannot
  // change them per booking. In-app and email are sent by the database for
  // both players; only SMS / WhatsApp are sent from here.
  const msgChannelsAllowed = useMemo(
    () => availableChannels({
      smsEnabled: (myClub as any)?.sms_enabled,
      whatsappEnabled: (myClub as any)?.whatsapp_enabled,
    }),
    [(myClub as any)?.sms_enabled, (myClub as any)?.whatsapp_enabled],
  );
  const clubConfirmOn = !!(myClub as any)?.booking_confirm_enabled;
  const clubConfirmPhoneChannels = useMemo(
    () => normaliseChannels((myClub as any)?.booking_confirm_channels, msgChannelsAllowed)
      .filter((ch) => ch === "sms" || ch === "whatsapp"),
    [(myClub as any)?.booking_confirm_channels, msgChannelsAllowed],
  );
  const [messageChoices, setMessageChoices] = useState<MessageChoices | null>(null);
  const messageOptions = useQuery({
    queryKey: ["booking-message-options", myClub?.id], enabled: !!myClub?.id && !!bookingDialog,
    queryFn: async () => { const { data, error } = await (supabase as any).rpc("booking_message_options", { _club: myClub!.id }); if (error) throw error; return data as MessageOptions; },
  });
  useEffect(() => { if (!bookingDialog) setMessageChoices(null); }, [bookingDialog]);
  const visitorFee = Number((myClub as any)?.visitor_booking_fee ?? 0);
  // Visitors pay through their visitor pass, not a per-booking court fee.
  const { data: myVisitorPass } = useMyVisitorPass(activeMember?.id);
  // Pending applicants can't read the club's courts (server only shows them to
  // approved members), so the "no courts" notice would be misleading for them.
  const { data: isPendingApplicant } = useQuery({
    queryKey: ["bookings-pending-applicant", activeMember?.id],
    enabled: !!activeMember?.id,
    queryFn: async () => {
      const { data } = await supabase
        .from("club_members")
        .select("is_pending_approval")
        .eq("id", activeMember!.id)
        .maybeSingle();
      return !!(data as any)?.is_pending_approval;
    },
  });
  const { data: visitorPassOptions } = useVisitorPassOptions((myClub as any)?.id);
  // If the club sells no pass, the pass cannot be the gate for visitor bookings.
  const visitorPassesOffered = visitorPassOptions
    ? visitorPassOptions.some((o) => o.active)
    : true;

  const requireVisitorNamed = !!(myClub as any)?.require_visitor_for_member_booking;
  // Some clubs don't allow ANYONE to hold a court on their own — no admin or
  // staff exemptions. Events, tournaments and maintenance use separate
  // functions, so this rule applies to every court booking without exception.
  const soloBookingsAllowed = (myClub as any)?.allow_solo_bookings ?? true;
  const secondPlayerRequired = requireVisitorNamed || !soloBookingsAllowed;
  const displayedLightFeeSplit = bookingDialog
    ? bookingLightSplitForPartner(bookingDialog.playerMode, bookingDialog.opponentId, bookingDialog.lightFeeSplit)
    : "booker";
  const rawSlot = Number((myClub as any)?.booking_slot_minutes);
  const slotMinutes: 30 | 40 | 45 | 60 = (rawSlot === 60 ? 60 : rawSlot === 40 ? 40 : rawSlot === 45 ? 45 : 30);
  const quickBooking = !!bookingDialog && isQuickBooking(format(selectedDate, "yyyy-MM-dd"), bookingDialog.time, slotMinutes);
  const bookingSlotInProgress = !!bookingDialog && isSlotInProgress(format(selectedDate, "yyyy-MM-dd"), bookingDialog.time, slotMinutes);
  const maxPeakPerDay = Math.max(1, Number((myClub as any)?.max_peak_bookings_per_day ?? 1));
  const maxBookingsPerDay = Math.max(1, Number((myClub as any)?.max_bookings_per_day ?? 4));
  const dynamicTimeSlots = useMemo(
    () => buildTimeSlots(slotMinutes, (myClub as any)?.booking_open_time, (myClub as any)?.booking_last_slot_time),
    [slotMinutes, (myClub as any)?.booking_open_time, (myClub as any)?.booking_last_slot_time],
  );


  useEffect(() => {
    if (!user?.id) return;
    if (!courtCheckinsEnabled) return;
    if (!isToday(selectedDate)) return;

    const lastAtMs = Number(localStorage.getItem("courtPresence:lastAtMs") || "0");
    if (Number.isFinite(lastAtMs) && Date.now() - lastAtMs < 15 * 60 * 1000) return;

    let cancelled = false;
    (async () => {
      try {
        const perm = await Geolocation.checkPermissions().catch(() => null as any);
        const loc = perm?.location as string | undefined;
        if (loc === "denied") return;

        if (loc !== "granted") {
          // Only request once (avoid repeatedly prompting on refresh).
          const asked = localStorage.getItem("courtPresence:asked");
          if (asked) return;
          localStorage.setItem("courtPresence:asked", "1");

          const req = await Geolocation.requestPermissions().catch(() => null as any);
          const reqLoc = req?.location as string | undefined;
          if (reqLoc !== "granted") return;
        }

        const pos = await Geolocation.getCurrentPosition({
          enableHighAccuracy: true,
          timeout: 10_000,
          maximumAge: 60_000,
        });
        if (cancelled) return;

        localStorage.setItem("courtPresence:lastAtMs", String(Date.now()));

        const { data, error } = await (supabase.rpc as any)("record_court_presence", {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy_m: pos.coords.accuracy,
          source: Capacitor.isNativePlatform() ? "native" : "web",
        });
        if (error) throw error;

        if (data?.at_court && data?.had_booking === false) {
          toast.info("Looks like you’re at the courts but no booking was found — book a slot so your game is tracked.");
        }
      } catch {
        // Silent: court check-ins are best-effort.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [courtCheckinsEnabled, selectedDate, user?.id]);

  const dateStr = format(selectedDate, "yyyy-MM-dd");

  // ── Resume a booking that was interrupted by a "top up to book" redirect ──
  // Members were being sent to My Account to pay, and the booking they were in
  // the middle of making was silently lost — they came back having paid with no
  // slot reserved. We stash the intent and re-open it when they return.
  const PENDING_BOOKING_KEY = "sh.pendingBooking";
  const pendingRestoredRef = useRef(false);

  useEffect(() => {
    if (tap || moveSource || pendingRestoredRef.current) return; // not over a court that was tapped just now, nor during a move, which would cancel the moved booking: it waits
    if (!myClub?.id || !activeMember?.id) return;
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(PENDING_BOOKING_KEY);
    } catch {
      return;
    }
    if (!raw) return;
    pendingRestoredRef.current = true;
    try {
      localStorage.removeItem(PENDING_BOOKING_KEY);
      const p = JSON.parse(raw);
      if (p?.clubId !== myClub.id || p?.memberId !== activeMember.id) return;
      const todayStr = format(new Date(), "yyyy-MM-dd");
      if (!p?.dateStr || p.dateStr < todayStr) return;
      const parsed = new Date(`${p.dateStr}T00:00:00`);
      if (!isNaN(parsed.getTime())) setSelectedDate(parsed);
      setBookingDialog(p.dialog);
      if (!p?.visitorFee) toast.info("Welcome back — one more tap finishes your booking.");
    } catch {
      /* ignore malformed intent */
    }
  }, [myClub?.id, activeMember?.id]);

  // ── Back from paying a visitor fee by card: confirm the payment, then make
  // the booking that was waiting for it.
  const [searchParams, setSearchParams] = useSearchParams();
  const visitorReturnHandledRef = useRef(false);
  useEffect(() => {
    if (tap || visitorReturnHandledRef.current) return;
    const ret = readReturnSession(searchParams, "/bookings");
    if (!ret || ret.gateway !== "stitch") return;
    visitorReturnHandledRef.current = true;
    setSearchParams(clearReturnParams(searchParams), { replace: true });
    (async () => {
      const loadingId = toast.loading("Checking your visitor fee payment…");
      const status = await pollStitchPayment(ret.sid, { timeoutMs: 90_000 });
      toast.dismiss(loadingId);
      if (status) clearPendingClubSession("stitch", ret.sid);
      if (status === "completed") {
        toast.success("Visitor fee paid — making your booking…");
        queryClient.invalidateQueries({ queryKey: ["credit-transactions"] });
        visitorFeePaidRef.current = true;
        setVisitorFeePaidTick((t) => t + 1);
      } else if (["failed", "cancelled", "expired"].includes(status)) {
        toast.error("The visitor fee payment didn't go through, so no booking was made. Please try again.");
      } else {
        toast.info("Your payment is still processing. Once it reflects, you can finish your booking.");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const { data: clubData } = useMyClub();
  const bookingClubId = clubData?.club?.id;
  /** Visitors are local guests unless the club opted back into home clubs. */
  const showVisitorHomeClub = !!(clubData?.club as any)?.visitor_home_clubs_enabled;
  const { data: bookings, isLoading, isError: bookingsError, isPaused: bookingsWait, refetch: refetchBookings } = useBookings(dateStr, bookingClubId);
  // Without the bookings every court would look free. Old data stays when a refresh fails. Offline the request waits (`isPaused`) and is no error.
  const bookingsFailed = (bookingsError || bookingsWait) && !bookings;
  const bookingEventIds = useMemo(() => Array.from(new Set(
    ((bookings as any[] | undefined) || [])
      .map((booking) => booking.event_id)
      .filter(Boolean),
  )) as string[], [bookings]);
  const bookingEventIdsKey = useMemo(() => [...bookingEventIds].sort().join(","), [bookingEventIds]);
  const { data: bookingEventSettings = [] } = useQuery({
    queryKey: ["booking-event-light-fee-settings", bookingClubId, bookingEventIdsKey],
    enabled: !!bookingClubId && bookingEventIds.length > 0,
    queryFn: async () => {
      const { data, error } = await fromExt("club_events")
        .select("id, title, light_fee_split, creator_shares_light_fees")
        .eq("club_id", bookingClubId!)
        .in("id", bookingEventIds);
      if (error) throw error;
      return data || [];
    },
  });
  const [terminatingSession, setTerminatingSession] = useState(false);
  const [transferDialog, setTransferDialog] = useState<{ sessionId: string; currentCourtId: number } | null>(null);
  const [confirmEndSession, setConfirmEndSession] = useState<string | null>(null);
  const [endingGame, setEndingGame] = useState<string | null>(null); // the booking of the "End game?" window
  const [confirmManualLights, setConfirmManualLights] = useState<"on" | "off" | null>(null);
  const [manualLightsBusy, setManualLightsBusy] = useState(false);
  const [syncingGobook, setSyncingGobook] = useState(false);
  const [submittingBooking, setSubmittingBooking] = useState(false);
  const [cancellingGobook, setCancellingGobook] = useState(false);
  const [partnerPickOpen, setPartnerPickOpen] = useState(false);
  const [savingPartner, setSavingPartner] = useState(false);
  // The player who made a GoBook booking adds his partner here; the server repeats every check.
  const saveGobookPartner = async (bookingId: string, partner: { memberId: string; userId: string | null; name: string; rank: number | null } | null, word: "partner" | "opponent" = "partner") => {
    setSavingPartner(true);
    try {
      // SquashHub's own bookings change the opponent; GoBook bookings keep their partner action.
      const { error } = word === "opponent"
        ? await (supabase.rpc as any)("set_booking_opponent", { _booking_id: bookingId, _opponent_member_id: partner?.memberId ?? null })
        : await (supabase.rpc as any)("set_gobook_booking_partner", {
        _booking_id: bookingId,
        _partner_member_id: partner?.memberId ?? null,
      });
      if (error) throw error;
      setBookingDetails((d: any) => (d && d.id === bookingId
        ? { ...d, opponent_member_id: partner?.memberId ?? null, opponent_id: partner?.userId ?? null, opponent_name: partner?.name ?? null, opponent_rank: partner?.rank ?? null }
        : d));
      setPartnerPickOpen(false);
      toast.success(partner ? (word === "opponent" ? `Opponent changed to ${partner.name}.` : `${partner.name} added as partner.`) : word === "opponent" ? "Opponent removed." : "Partner removed.");
      queryClient.invalidateQueries({ queryKey: ["bookings"] });
      queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
      queryClient.invalidateQueries({ queryKey: ["light-shares"] }); // the new player is asked, the old one no longer
    } catch (e: any) {
      toast.error(e?.message || `Could not save the ${word}`);
    } finally {
      setSavingPartner(false);
    }
  };
  const location = useLocation();
  const [moveSource, setMoveSource] = useState<any | null>(() => (tap ? null : (location.state as { move?: any } | null)?.move ?? null));
  // Taken over once: a reload must not start the same move again.
  useEffect(() => { if (!tap && (location.state as { move?: any } | null)?.move) navigate(location.pathname + location.search, { replace: true, state: null }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const queryClient = useQueryClient();

  const handleSyncGobook = async () => {
    if (gobookApiMode) {
      await syncGobookApiDay(dateStr, { notify: true });
      return;
    }
    if (!myClub?.id) return;
    setSyncingGobook(true);
    try {
      const { data, error } = await supabase.functions.invoke("gobook-sync", {
        body: { club_id: myClub.id, days: 14 },
      });
      if (error) throw error;
      const r = data as { synced?: number; cancelled?: number; skipped_reason?: string };
      if (r?.skipped_reason) {
        toast.error(`GoBook sync skipped: ${r.skipped_reason.replace(/_/g, " ")}`);
      } else {
        toast.success(`GoBook synced — ${r?.synced ?? 0} bookings, ${r?.cancelled ?? 0} cancellations`);
        await queryClient.invalidateQueries({ queryKey: ["bookings"] });
        await queryClient.invalidateQueries({ queryKey: ["bookings-champs-hold-dates", myClub.id] });
      }
    } catch (e: any) {
      toast.error(e?.message || "GoBook sync failed");
    } finally {
      setSyncingGobook(false);
    }
  };

  /**
   * Official GoBook API mode: mirror one day of GoBook occupancy into the core
   * bookings grid. The native calendar stays the only booking surface — this
   * only imports external rows (with the booker's name) so the grid is truthful.
   */
  const syncGobookApiDay = async (day: string, opts: { notify?: boolean } = {}) => {
    if (!myClub?.id) return;
    setSyncingGobook(true);
    try {
      const { data, error } = await supabase.functions.invoke("gobook-api", {
        body: { action: "sync_core_day", club_id: myClub.id, booking_date: day },
      });
      if (error) throw error;
      if ((data as any)?.error) throw new Error((data as any).error);
      await queryClient.invalidateQueries({ queryKey: ["bookings"] });
      await queryClient.invalidateQueries({ queryKey: ["bookings-champs-hold-dates", myClub.id] });
      if (opts.notify) {
        toast.success(`GoBook refreshed — ${(data as any)?.synced ?? 0} bookings on ${day}`);
      }
    } catch (e: any) {
      if (opts.notify) toast.error(e?.message || "Could not refresh from GoBook");
    } finally {
      setSyncingGobook(false);
    }
  };

  // Keep the visible day in step with GoBook while API mode is on.
  const gobookSyncedDayRef = useRef<string | null>(null);
  useEffect(() => {
    if (tap || !gobookApiMode || !myClub?.id) return; // from Home the member goes on to the page itself, which does this
    const key = `${myClub.id}:${dateStr}`;
    if (gobookSyncedDayRef.current === key) return;
    gobookSyncedDayRef.current = key;
    // Reopening or refreshing must fetch current cancellations, never a cached day.
    void syncGobookApiDay(dateStr);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gobookApiMode, myClub?.id, dateStr]);


  // Does the current member have GoBook credentials saved? Drives the banner.
  const { data: gobookCredInfo, isLoading: gobookCredInfoLoading } = useQuery({
    queryKey: ["member-gobook-cred-info", activeMember?.id, user?.id],
    enabled: (!!activeMember?.id || !!user?.id) && !!(myClub as any)?.uses_gobook,
    queryFn: async () => {
      // Use the GoBook backend helper first because it uses the same member
      // ownership check as saving/booking credentials. This avoids the Courts
      // banner showing the setup prompt while the direct table read is blocked
      // or still settling after sign-in.
      if (activeMember?.id) {
        const { data, error } = await supabase.functions.invoke("gobook-book", {
          body: { action: "get_credentials_meta", club_member_id: activeMember.id },
        });
        if (!error && (data as any)?.has_credentials) {
          return {
            club_member_id: activeMember.id,
            user_id: user?.id ?? null,
            last_verification_status: (data as any).last_verification_status ?? null,
            last_verified_at: (data as any).last_verified_at ?? null,
            is_sync_source: true,
          };
        }
      }
      if (user?.id) {
        const { data, error } = await supabase
          .from("member_gobook_credentials")
          .select("club_member_id, user_id, last_verification_status, last_verified_at, is_sync_source")
          .eq("user_id", user.id)
          .eq("is_sync_source", true)
          .limit(1)
          .maybeSingle();
        if (error) throw error;
        return data ?? null;
      }
      return null;
    },
    refetchInterval: every(60_000),
  });
  const hasGobookCreds = !!gobookCredInfo;
  const gobookCredsInvalid =
    !!gobookCredInfo && gobookCredInfo.last_verification_status === "invalid";
  // GoBook's own login captcha — the member's credentials are fine, so this
  // gets its own (non-destructive) banner instead of "your login is invalid".
  const gobookCaptchaBlocked =
    !!gobookCredInfo && gobookCredInfo.last_verification_status === "captcha_blocked";

  /**
   * Who may move or cancel a GoBook-sourced booking from the core grid.
   * Imported rows that could not be matched to a member belong to someone
   * outside SquashHub, so only club admins may touch them. Both Move and
   * Cancel share this so a "move" (cancel + rebook) can never bypass it.
   */
  const gobookRowPermission = (bd: any) => {
    const externalBookingId = String(bd?.external_id || "").match(/^gobook:(\d+)$/)?.[1] || "";
    const decision = gobookChangeDecision({
      apiMode: gobookApiMode,
      hasPersonalLogin: hasGobookCreds,
      rowMemberId: bd?.club_member_id ? String(bd.club_member_id) : null,
      myMemberId: gobookApiMode
        ? String(activeMember?.id || "")
        : String((gobookCredInfo as any)?.club_member_id || activeMember?.id || ""),
      // Admins and holders of "Change or cancel other members' bookings".
      canManageOthers: !!(isMemberAdmin || isSuperAdmin || canManageOthersBookings),
      externalBookingId,
      startMs: new Date(`${bd?.date}T${String(bd?.start_time || "00:00").slice(0, 5)}:00+02:00`).getTime(),
      endMs: new Date(`${bd?.date}T${String(bd?.end_time || "23:59").slice(0, 5)}:00+02:00`).getTime(),
      nowMs: Date.now(),
    });
    return { ...decision, externalBookingId };
  };



  // Active light sessions for the current user
  const { data: myActiveLightSessions = [], refetch: refetchSessions } = useQuery({
    // Only this club's sessions: a login that belongs to several clubs must not see another club's lights here.
    queryKey: ["my-active-light-sessions", user?.id, myClub?.id],
    queryFn: async () => {
      const { data, error } = await fromExt("light_sessions")
        .select("id, booking_id, court_id, started_at, fee_per_hour, status")
        .eq("user_id", user!.id)
        .eq("club_id", myClub!.id)
        .eq("status", "active");
      if (error) throw error;
      return data || [];
    },
    enabled: !!user && !!myClub?.id,
    refetchInterval: every(30000),
  });
  // Admin manual lights: the lights currently on for the booking that is open.
  const canSwitchLightsManually = !!(isMemberAdmin || isSuperAdmin) && lightsIntegrationEnabled;
  const manualLightsBookingId = canSwitchLightsManually && bookingDetails && !(bookingDetails as any).is_blocked
    && /^[0-9a-f-]{36}$/i.test(String(bookingDetails.id || "")) ? String(bookingDetails.id) : null;
  const { data: bookingLightSession = null, refetch: refetchBookingLightSession } = useQuery({
    queryKey: ["booking-light-session", manualLightsBookingId],
    queryFn: async () => {
      const { data, error } = await fromExt("light_sessions")
        .select("id, user_id, started_at, fee_per_hour, manual_by_member_id")
        .eq("booking_id", manualLightsBookingId!)
        .eq("status", "active")
        .limit(1);
      if (error) throw error;
      return (data as any[])?.[0] ?? null;
    },
    enabled: !!manualLightsBookingId,
    refetchInterval: every(30000),
  });
  const { data: champsSaved = [], isFetched: champsFetched } = useQuery({
    queryKey: ["club-champs-bookings", dateStr, myClub?.id],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("club_champs_matches")
        .select(`
          id,
          court_id,
          scheduled_time,
          scheduled_date,
          is_bye,
          booking_id,
          placeholder_a,
          placeholder_b,
          player_a:player_a_member_id(name, user_id, profiles:user_id(name)),
          player_b:player_b_member_id(name, user_id, profiles:user_id(name)),
          partner_a:partner_a_member_id(name, user_id, profiles:user_id(name)),
          partner_b:partner_b_member_id(name, user_id, profiles:user_id(name)),
          group_number,
          champ:champ_id(id, name, club_id, group_labels, match_duration_minutes, group_durations, rules:tournament_rules(scoring_mode))
        `)
        .eq("scheduled_date", dateStr)
        .not("court_id", "is", null)
        .not("scheduled_time", "is", null);

      if (error) throw error;

      // A fixture belongs to its own club's grid only — other clubs' tournaments
      // scheduled the same date must never leak into this club's courts.
      const myChampId = myClub?.id;
      const ownRows = (data || []).filter((m: any) => !myChampId || m.champ?.club_id === myChampId);
      // Organiser renames: show each category's current name on the court grid.
      const renamed = new Map((await attachCategoryRenames(ownRows.map((m: any) => m.champ).filter(Boolean))).map((c: any) => [c.id, c]));
      const rows = ownRows.map((m: any) => (m.champ?.id && renamed.has(m.champ.id) ? { ...m, champ: renamed.get(m.champ.id) } : m));
      return rows.map((m: any) => {
        const tournamentName = m.champ?.name || "Tournament";
        const start = String(m.scheduled_time || "").slice(0, 5);
        const champRules = Array.isArray(m.champ?.rules) ? m.champ?.rules[0] : m.champ?.rules;
        const isBellsMode = champRules?.scoring_mode === "time_capped_points";
        const groupDurations = (m.champ?.group_durations || {}) as Record<string, number>;
        const duration = isBellsMode
          ? Number(groupDurations[String(m.group_number)] || m.champ?.match_duration_minutes) || 30
          : Number(m.champ?.match_duration_minutes) || 30;
        const end = addMinutesToTime(start, duration);
        // Names come from the linked match, so they stay correct even if a
        // member is renamed after the booking was made.
        const label = champMatchToBookingLabel(m, {
          champName: tournamentName,
          divisionLabel: m.group_number != null ? getGroupLabel(m.champ, m.group_number) : null,
        });

        return {
          id: `champ-${m.id}`,
          court_id: m.court_id,
          date: m.scheduled_date,
          start_time: `${start}:00`,
          end_time: `${end}:00`,
          status: "active",
          user_id: null,
          opponent_id: null,
          is_friendly: false,
          is_champ: true,
          champ_slot_minutes: duration,
          champ_match_id: m.id,
          booking_id: m.booking_id ?? null,
          champ_title: label.title,
          champ_compact_title: label.compactTitle,
          champ_context: label.context,
          guest_name: label.title,
          player_name: label.title,
          opponent_name: null,
          source: "club_event",
          player_rank: null,
          opponent_rank: null,
          created_at: null,
        };
      });
    },
    enabled: !!dateStr && !!myClub?.id,
  });
  // Next-round Swiss pairings already decided by results, placed in their proposed
  // Club Champs slot. Display only — no fixture or booking is written.
  const { data: projectedChamps = [] } = useQuery({
    queryKey: ["projected-champ-court-fixtures", myClub?.id],
    enabled: !!myClub?.id,
    staleTime: 60_000,
    queryFn: async () => {
      const { data: rawChamps } = await (supabase as any).from("club_champs").select("*").eq("club_id", myClub!.id).neq("status", "completed");
      const champs = await attachCategoryRenames((rawChamps ?? []) as any[]);
      const [{ data: courts }] = await Promise.all([supabase.from("courts").select("id, name, active").eq("club_id", myClub!.id).order("id")]);
      const activeCourts = ((courts ?? []) as any[]).filter((c) => c.active !== false);
      const out: any[] = [];
      for (const champ of (champs ?? []) as any[]) {
        try {
          const [arch, entries, matches, rounds] = await Promise.all([
            (supabase as any).from("tournaments").select("builder_architecture,builder_spec,beta_lifecycle,start_time,end_time,match_duration_minutes,default_break_minutes,court_ids").eq("id", champ.id).maybeSingle(),
            (supabase as any).from("club_champs_entries").select("*, club_members:club_member_id(id, name)").eq("champ_id", champ.id),
            (supabase as any).from("club_champs_matches").select("*, player_a:player_a_member_id(name), player_b:player_b_member_id(name)").eq("champ_id", champ.id),
            (supabase as any).from("club_champs_rounds").select("*").eq("champ_id", champ.id),
          ]);
          const fx = projectCourtFixtures({ champ, arch: arch.data, entries: entries.data ?? [], matches: matches.data ?? [], rounds: rounds.data ?? [], courts: activeCourts,
            groupLabel: (gn) => getGroupLabel(champ, gn) });
          out.push(...fx.map((f) => ({ ...f, champName: champ.name })));
        } catch { /* projection is optional display */ }
      }
      return out;
    },
  });
  const champsBookings = useMemo(() => [
    ...(champsSaved as any[]),
    ...(projectedChamps as any[]).filter((f) => f.date === dateStr).map((f) => {
      const start = String(f.time).slice(0, 5);
      return {
        id: f.key, court_id: f.courtId, date: f.date, start_time: `${start}:00`, end_time: `${addMinutesToTime(start, f.minutes)}:00`,
        status: "active", user_id: null, opponent_id: null, is_friendly: false, is_champ: true, champ_match_id: null, booking_id: null,
        champ_title: f.title, champ_compact_title: f.title, champ_context: `${f.champName} · ${f.context}`,
        guest_name: f.title, player_name: f.title, opponent_name: null, source: "club_event", player_rank: null, opponent_rank: null, created_at: null,
      };
    }),
  ], [champsSaved, projectedChamps, dateStr]);




  const allCourtBookings = useMemo(() => {
    const normalBookings = ((bookings as any[] | undefined) || []).filter(
      (b: any) => !b.status || b.status === "active"
    );
    const merged = new Map<string, any>();
    const claimedMatchIds = new Set<string>();
    const overlaps = (a: any, b: any) => {
      if (a.court_id !== b.court_id || a.date !== b.date) return false;
      const aStart = timeToMinutes(String(a.start_time || "").slice(0, 5));
      const aEnd = timeToMinutes(String(a.end_time || "").slice(0, 5));
      const bStart = timeToMinutes(String(b.start_time || "").slice(0, 5));
      const bEnd = timeToMinutes(String(b.end_time || "").slice(0, 5));
      return aStart < bEnd && bStart < aEnd;
    };

    for (const b of normalBookings) {
      const key = `${b.court_id}-${String(b.start_time || "").slice(0, 5)}-${String(b.end_time || "").slice(0, 5)}`;
      const extId = String(b.external_id || "");
      // A GoBook/club row named "Club Championship(s)" is the organiser's court block: show the
      // fixture scheduled inside it (names or positions) instead of the generic block name.
      const isNamedChampsBlock = /^\s*club\s+championship/i.test(String(b.external_booker_name || b.guest_name || ""));
      const isSavedTournamentBlock = (b.source === "club_event" && extId.startsWith("champ:")) || isNamedChampsBlock;
      // Any booking (incl. paid GoBook bookings) explicitly linked to a fixture
      // via the fixture's booking_id shows as a Club Champs match. Never inferred.
      const explicitlyLinked = (champsBookings as any[]).find((cb: any) => cb.booking_id && String(cb.booking_id) === String(b.id));
      // Player-scheduled tournament bookings carry the match id
      // (`champ:<champId>:match:<matchId>`) — resolve those by id first so the
      // names always belong to the right fixture, then fall back to overlap.
      const linkedMatchId = explicitlyLinked ? String(explicitlyLinked.champ_match_id) : extId.includes(":match:") ? extId.split(":match:")[1] : null;
      const matchingTournament = explicitlyLinked || (isSavedTournamentBlock
        ? (linkedMatchId
            ? (champsBookings as any[]).find((cb: any) => cb.champ_match_id === linkedMatchId)
            : null)
            // Prefer the fixture that STARTS inside this row (35-min games in 45-min GoBook rows), then any overlap.
            || (champsBookings as any[]).find((cb: any) => overlaps(b, cb) && !claimedMatchIds.has(String(cb.champ_match_id)) && timeToMinutes(String(cb.start_time).slice(0, 5)) >= timeToMinutes(String(b.start_time).slice(0, 5)) && timeToMinutes(String(cb.start_time).slice(0, 5)) < timeToMinutes(String(b.end_time).slice(0, 5)))
            || (isNamedChampsBlock ? null : (champsBookings as any[]).find((cb: any) => overlaps(b, cb)))
        : null);
      if (!matchingTournament) {
        merged.set(key, b);
        continue;
      }
      // Remember which fixtures already have a real booking row so the
      // read-only fixture tile never shadows the owner's cancellable booking.
      if (matchingTournament.champ_match_id) claimedMatchIds.add(String(matchingTournament.champ_match_id));
      if (linkedMatchId) claimedMatchIds.add(String(linkedMatchId));
      // A directly linked match is authoritative; an overlapping court block
      // only fills in a title when the booking has none of its own.
      const adoptNames = !!linkedMatchId || !b.guest_name || isNamedChampsBlock;
      merged.set(key, {
        ...b,
        is_champ: true,
        champ_slot_minutes: matchingTournament.champ_slot_minutes,
        champ_match_id: matchingTournament.champ_match_id,
        booking_id: matchingTournament.booking_id ?? null,
        champ_title: matchingTournament.champ_title,
        champ_compact_title: matchingTournament.champ_compact_title,
        champ_context: matchingTournament.champ_context,
        guest_name: adoptNames ? matchingTournament.champ_title : b.guest_name,
        player_name: b.player_name || matchingTournament.champ_title,
      });
    }


    for (const cb of champsBookings as any[]) {
      if (cb.champ_match_id && claimedMatchIds.has(String(cb.champ_match_id))) continue;
      const key = `${cb.court_id}-${String(cb.start_time || "").slice(0, 5)}-${String(cb.end_time || "").slice(0, 5)}`;
      const alreadyCovered = Array.from(merged.values()).some((b: any) => overlaps(b, cb));
      if (!merged.has(key) && !alreadyCovered) merged.set(key, cb);
    }


    return Array.from(merged.values());
  }, [bookings, champsBookings]);

  // Championship evenings: on the reserved courts only, rows follow the
  // tournament's own match length (e.g. 35 min); other courts/times keep the
  // club's normal slots. Presentation only.
  const gridLayout = useMemo(() => {
    const isHold = (b: any) => /^\s*club\s+championship/i.test(String(b.external_booker_name || b.guest_name || ""));
    const champs = (allCourtBookings as any[]).filter((b) => b.is_champ);
    const playerBlocks = (allCourtBookings as any[]).filter((b) => String(b.external_id ?? "").includes(":player-block:") && isHold(b));
    const blockMinutes = Math.max(0, ...playerBlocks.map((b) => Number(String(b.external_id).split(":").at(-1)) || timeToMinutes(String(b.end_time)) - timeToMinutes(String(b.start_time))));
    const champMinutes = blockMinutes || championshipGridMinutes(champs);
    const spans = champMinutes && champMinutes !== slotMinutes
      ? (allCourtBookings as any[]).filter((b) => b.is_champ || isHold(b)).map((b) => ({
          court_id: Number(b.court_id), start_time: String(b.start_time), end_time: String(b.end_time || b.start_time),
        }))
      : [];
    return champsGridLayout(dynamicTimeSlots, slotMinutes, spans, champMinutes);
  }, [allCourtBookings, dynamicTimeSlots, slotMinutes]);

  const bookingDetailsActivityKind = bookingDetails ? bookingActivityKind(bookingDetails) : "other";

  const createBooking = useCreateBooking();
  const accessGate = useMemberAccessGate();
  const createChallenge = useCreateChallenge();
  const cancelBooking = useCancelBooking();

  // Load courts dynamically from database
  const { data: courtsData, isError: courtsError, isPaused: courtsWait, refetch: refetchCourts } = useQuery({
    queryKey: ["courts-list", bookingClubId],
    queryFn: async () => {
      let q = supabase.from("courts").select("id, name").eq("is_external", false).order("id");
      if (bookingClubId) q = q.eq("club_id", bookingClubId);
      const { data, error } = await q;
      if (error) throw error;
      return (data || []) as { id: number; name: string }[];
    },
    enabled: !!bookingClubId,
  });
  const courts = (courtsData || []).map((c: any) => c.id);
  const dayFailed = bookingsFailed || ((courtsError || courtsWait) && !courtsData);
  const getCourtName = (id: number) => courtsData?.find((c: any) => c.id === id)?.name || "Court";

  // A club that keeps its bookings in another system can't take the rest of an ended game.
  useMinute();
  const restFrom = memberPilot && !bookingProviderActive ? minutesInto(selectedDate) : -1;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const courtDays = useMemo(() => courtDay(gridLayout, courts, allCourtBookings, restFrom), [gridLayout, courtsData, allCourtBookings, restFrom]);

  // Court grid sizing: each court column keeps a readable minimum width; on
  // narrow (portrait) screens the grid scrolls horizontally instead of squeezing
  // names into unreadable slivers. On wide screens minmax() still expands to 1fr
  // so the layout is unchanged. 116px = 110px column + 6px gap.
  const courtGridTemplate = `60px repeat(${courts.length}, minmax(110px, 1fr))`;
  const courtGridMinWidth = `calc(60px + ${courts.length} * 116px + 32px)`;
  const headerScrollRef = useRef<HTMLDivElement>(null);
  const rowsScrollRef = useRef<HTMLDivElement>(null);
  const syncGridScroll = (e: { currentTarget: HTMLDivElement }) => {
    const src = e.currentTarget;
    const dst = src === rowsScrollRef.current ? headerScrollRef.current : rowsScrollRef.current;
    if (dst && dst.scrollLeft !== src.scrollLeft) dst.scrollLeft = src.scrollLeft;
  };

  const { data: availablePlayers } = useQuery({
    queryKey: ["available-players-club", dateStr, bookingClubId],
    queryFn: async () => {
      // Get club members (scoped to current club) with their ladder rank
      const { data: members, error: membersError } = await (supabase as any)
        .from("club_members")
        .select("id, name, user_id, email, ladder_position, role, is_non_playing")
        .eq("club_id", bookingClubId);
      if (membersError) throw membersError;

      // Visitors only feature in booking pickers while they hold a live
      // (active, in-window) day / 3-day / month visitor pass.
      const { data: passVisitors } = await (supabase as any)
        .rpc("club_bookable_visitors", { p_club_id: bookingClubId });
      const livePassHolderIds = new Set<string>((passVisitors || []).map((r: any) => String(r.member_id)));

      // Also get profiles for display names
      const userIds = (members || []).map((m: any) => m.user_id).filter(Boolean);
      let profileMap = new Map<string, any>();
      if (userIds.length > 0) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id,name,email")
          .in("id", userIds);
        profileMap = new Map((profiles || []).map((p: any) => [p.id, p]));
      }

      const combined: Array<{ id: string; name: string; rank: number | null; email: string | null; memberId: string; userId: string | null }> = [];
      const seen = new Set<string>();

      // Family members can share one login; each must still be pickable.
      const loginCount = new Map<string, number>();
      for (const m of (members || [])) if (m.user_id) loginCount.set(m.user_id, (loginCount.get(m.user_id) || 0) + 1);
      for (const m of (members || [])) {
        if (!hasPlayingMembership(m)) continue;
        const shared = !!m.user_id && (loginCount.get(m.user_id) || 0) > 1;
        const key = shared ? m.id : (m.user_id || m.id);
        if (seen.has(key)) continue;
        if (isVisitorWithoutLivePass(m.role, String(m.id), livePassHolderIds)) continue;
        seen.add(key);
        const profile = m.user_id ? profileMap.get(m.user_id) : null;
        // The club roster is the source of truth for names — login profiles are
        // often just a first name, which makes searching by surname fail.
        combined.push({
          id: key,
          name: m.name || profile?.name || m.email || "Unknown",
          rank: m.ladder_position ?? null,
          email: profile?.email || m.email || null,
          memberId: m.id,
          // Picker keys may be roster ids for shared family logins; the
          // login-id columns (opponent_id) must only ever receive this.
          userId: m.user_id || null,
        });
      }

      return combined as any;
    },
    enabled: !!user && !!bookingClubId,
    // A member approved while this page is open (e.g. a new family member)
    // must appear without a manual refresh.
    refetchInterval: every(60_000),
  });

  // "Book for another member": the server decides (club admins, committee, or the permission).
  const { data: canBookForMembers = false } = useQuery({
    queryKey: ["can-book-for-members", user?.id, bookingClubId],
    enabled: !!user?.id && !!bookingClubId && !!activeMember?.id && !(myClub as any)?.uses_gobook,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("can_book_for_members", { _user_id: user!.id, _club_id: bookingClubId });
      if (error) throw error;
      return !!data;
    },
  });
  // "Tell me when this slot opens": how many members wait per booked slot today (numbers only).
  const { data: slotWatches = [] } = useQuery({
    queryKey: ["slot-watches", bookingClubId, dateStr, activeMember?.id],
    enabled: !!user?.id && !!bookingClubId && !!activeMember?.id,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("slot_watch_list", { p_club_id: bookingClubId, p_date: dateStr, p_member_id: activeMember!.id });
      if (error) throw error;
      return (data || []) as SlotWatch[];
    },
  });
  const [slotWatchBusy, setSlotWatchBusy] = useState(false);
  const setSlotWatch = async (b: any, on: boolean) => {
    if (!activeMember?.id) return;
    setSlotWatchBusy(true);
    try {
      const { error } = await (supabase as any).rpc("slot_watch_set", {
        p_member_id: activeMember.id, p_court_id: Number(b.court_id), p_date: String(b.date || dateStr),
        p_start: String(b.start_time), p_end: String(b.end_time), p_on: on,
      });
      if (error) throw error;
      toast.success(on ? "We'll email you if this slot opens up." : "You will no longer be told about this slot.");
      queryClient.invalidateQueries({ queryKey: ["slot-watches"] });
    } catch (e: any) {
      toast.error(e.message || "Could not save that. Please try again.");
    } finally {
      setSlotWatchBusy(false);
    }
  };
  const bookForOptions = bookForCandidates((availablePlayers || []) as any[], activeMember?.id);
  const bookFor: any = canBookForMembers && bookingDialog?.bookForId
    ? bookForOptions.find((p: any) => p.id === bookingDialog.bookForId) || null
    : null;
  const party = resolveBookingParty({ bookFor, activeMemberId: activeMember?.id, userId: user?.id });
  const onBehalf = party.onBehalf;
  const bookingMemberId = party.memberId;
  const lightShares = useLightShares(memberPilot && lightsAlwaysAuto ? activeMember?.id : null);
  const bookingUserId = party.userId;
  // Rules per membership type: the booking member's type decides (club standard with his type's changes).
  const { data: memberRules, isLoading: rulesLoading } = useMemberBookingRules(bookingMemberId);
  const rulesClub: any = clubForMember(myClub as any, memberRules);
  // A link can open any day, also one past the club's limit: it shows what is on, but only an administrator may book there.
  // Not before the member's own rules are in: their type may book further ahead. Links, Book and a paid visitor's booking wait for them.
  const opensOn = rulesLoading || isMemberAdmin || isSuperAdmin ? null : bookingOpensOn(selectedDate, new Date(), bookingDaysAhead(rulesClub));
  const notOpenYet = opensOn && `This day opens for booking on ${format(opensOn, "EEEE d MMMM")}.`;
  const lightFeeDate = bookingDialog ? selectedDate : bookingDetails?.date ? new Date(`${bookingDetails.date}T12:00:00`) : selectedDate;
  const lightFeeTime = bookingDialog?.time || bookingDetails?.start_time || "12:00";
  const lightFeePerHour = lightsIntegrationEnabled
    ? memberLightFeePerHour(memberRules, myClub, isPeakSlotShared(lightFeeDate, lightFeeTime, myClub))
    : 0;
  const lightFeePerSlot = lightFeeAmountPerSlot(lightFeePerHour, slotMinutes);
  const memberMaxPeakPerDay = Math.max(1, Number(rulesClub?.max_peak_bookings_per_day ?? maxPeakPerDay));
  const memberMaxBookingsPerDay = Math.max(1, Number(rulesClub?.max_bookings_per_day ?? maxBookingsPerDay));

  // Registered visitors only appear here while they hold a live (active,
  // in-window, paid or club-approved free) day / 3-day / month visitor pass —
  // the server-side club_bookable_visitors RPC is the authority.
  const { data: clubVisitors = [] } = useQuery({
    queryKey: ["club-visitors-booking", bookingClubId],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .rpc("club_bookable_visitors", { p_club_id: bookingClubId });
      if (error) throw error;
      return ((data || []) as Array<{ member_id: string; name: string; home_club_name: string | null }>)
        .map((r) => ({ id: r.member_id, name: r.name || "Visitor", home_club_name: r.home_club_name || "" }));
    },
    enabled: !!bookingClubId,
  });

  const { data: availableForSlotUserIds } = useQuery({
    queryKey: ["available-for-slot", dateStr, bookingDialog?.time],
    queryFn: async () => {
      if (!bookingDialog?.time) return [] as string[];
      const dow = getISODay(selectedDate);
      const start = `${bookingDialog.time}:00`;
      const end = `${addMinutesToTime(bookingDialog.time, bookingDialog.duration)}:00`;
      const { data, error } = await (supabase as any)
        .from("player_availability")
        .select("user_id")
        .eq("day_of_week", dow)
        .lte("start_time", start)
        .gte("end_time", end);
      if (error) throw error;
      return [...new Set((data || []).map((r: any) => String(r.user_id)))] as string[];
    },
    enabled: !!user && !!bookingDialog?.time,
  });

  // Count bookings per court for stats
  const courtBookingCounts = courts.reduce((acc: Record<number, number>, courtId: number) => {
    acc[courtId] = allCourtBookings.filter((b: any) => b.court_id === courtId).length;
    return acc;
  }, {} as Record<number, number>);
  const totalSlots = dynamicTimeSlots.length;
  const dayBookingsCount = allCourtBookings.length;

  const handleBook = async () => {
    if (!bookingDialog) return;
    if (rulesLoading) {
      toast.info("Still loading your booking rules. Please try again in a moment.");
      return;
    }
    if (notOpenYet) {
      toast.error(notOpenYet);
      return;
    }
    if (!canMoveTo(bookingDialog.time)) {
      toast.error("The game you are moving has started. It can only go to another court in the same time.");
      return;
    }
    if (!hasPlayingMembership(activeMember) && !bookFor) {
      toast.error("Staff and service providers have no playing membership. Use Maintenance / Cleaning for work slots.");
      return;
    }
    if (accessGate.isBlocked("bookings")) {
      toast.error(accessGate.reason || "Account suspended — settle outstanding fees to book courts.");
      return;
    }
    // Enforce club-level visitor booking permission AND a live visitor pass —
    // the pass (day / 3-day / monthly) is what a visitor pays to book courts,
    // so there is no separate per-booking visitor court fee any more.
    const isVisitorRole = String((activeMember as any)?.role || "").toLowerCase() === "visitor";
    if (isVisitorRole) {
      const decision = visitorBookingDecision({
        isVisitor: true,
        visitorsCanBook: !!(myClub as any)?.visitors_can_book,
        pass: myVisitorPass ?? null,
        passesOffered: visitorPassesOffered,
      });
      if (!decision.allowed) {
        toast.error(decision.reason);
        return;
      }
    }

    // A visitor must always be named — the club charges the booking member a
    // visitor fee for letting them play.
    if (bookingDialog.playerMode === "visitor" && !bookingDialog.guestName.trim()) {
      toast.error("Please enter the visitor's name.");
      return;
    }
    // Some clubs require every booking to name either a member opponent or a
    // visitor, so nobody can book a court on their own (and the visitor fee is
    // never missed). This covers every mode, including "nothing picked yet".
    const hasSecondPlayer =
      (bookingDialog.playerMode === "member" && !!bookingDialog.opponentId) ||
      ((bookingDialog.playerMode === "visitor" || bookingDialog.playerMode === "guest") &&
        !!bookingDialog.guestName.trim());
    if (secondPlayerRequired && !isVisitorRole && !hasSecondPlayer) {
      toast.error(
        !soloBookingsAllowed && !requireVisitorNamed
          ? "This club doesn't allow booking a court on your own — choose a member, or select Visitor and give their name."
          : "Choose a member as your opponent, or select Visitor and give their name.",
      );
      return;
    }
    const endTime = addMinutesToTime(bookingDialog.time, bookingDialog.duration);
    const bookingId = crypto.randomUUID();

    // Helpers for per-day caps (per-player, also counting opponent slots)
    const isLeagueGuest = (s: any) =>
      typeof s === "string" && /\bleague\b|\bround\s*\d/i.test(s);
    const bookingsFor = (memberId?: string | null, userId?: string | null) =>
      (bookings || []).filter((b: any) => {
        if (b.status && b.status !== "active") return false;
        if (isLeagueGuest(b.guest_name)) return false;
        return (
          (memberId && (b.club_member_id === memberId || b.opponent_member_id === memberId)) ||
          (userId && (b.user_id === userId || b.opponent_id === userId))
        );
      });

    const opp = bookingDialog.opponentId
      ? (availablePlayers || []).find((p: any) => p.id === bookingDialog.opponentId)
      : null;

    // 1. Enforce total-per-day cap (skipped for club admins / delegates / super-admins
    //    and for non-peak slots when the member has bookings_unlimited_non_peak)
    const isPeak = isPeakSlot(selectedDate, bookingDialog.time, myClub);
    const limitsApply = bookingLimitsApply({ onBehalf, limitsBypassed: bookingLimitsBypassed, offPeakBypass: canBypassNonPeak, isPeak });
    if (limitsApply) {
      const typeBlock = membershipTypeBlock(memberRules, isPeak);
      if (typeBlock) {
        toast.error(typeBlock);
        return;
      }
      if (dailyBookingLimitApplies(rulesClub, isToday(selectedDate))) {
        const myTotal = bookingsFor(bookingMemberId, bookingUserId).length;
        if (myTotal >= memberMaxBookingsPerDay) {
          toast.error(`Daily booking limit reached (max ${memberMaxBookingsPerDay} per day).`);
          return;
        }
        if (opp) {
          const oppTotal = bookingsFor((opp as any).memberId, (opp as any).id).length;
          if (oppTotal >= memberMaxBookingsPerDay) {
            toast.error(`${(opp as any).name || "Your opponent"} has reached the daily booking limit (max ${memberMaxBookingsPerDay} per day).`);
            return;
          }
        }
      }

      // 1b. Optional "no back-to-back slots" rule — a member may play twice in a
      //     day (morning and evening) but not take two slots directly in a row.
      if (rulesClub?.block_back_to_back_bookings) {
        const toMin = (t: string) => {
          const [h, m] = String(t).slice(0, 5).split(":").map(Number);
          return (h || 0) * 60 + (m || 0);
        };
        const newStart = toMin(bookingDialog.time);
        const newEnd = newStart + bookingDialog.duration;
        const adjacent = (memberId?: string | null, userId?: string | null) =>
          bookingsFor(memberId, userId).some((b: any) => {
            if (b.date && b.date !== dateStr) return false;
            const s = toMin(String(b.start_time || ""));
            const e = b.end_time ? toMin(String(b.end_time)) : s + slotMinutes;
            // The rest of a game that was ended is still the same slot.
            return (e === newStart && !bookingDialog.rest) || s === newEnd;
          });
        if (adjacent(bookingMemberId, bookingUserId)) {
          toast.error("Back-to-back slots aren't allowed — pick a slot later in the day.");
          return;
        }
        if (opp && adjacent((opp as any).memberId, (opp as any).id)) {
          toast.error(`${(opp as any).name || "Your opponent"} already has a booking directly before or after this slot.`);
          return;
        }
      }

      // 2. Enforce peak-hour cap (lifted for today's bookings when the club allows it)
      if (isPeak && !(rulesClub?.peak_limit_off_same_day && isToday(selectedDate))) {
        const peakCountFor = (memberId?: string | null, userId?: string | null) =>
          bookingsFor(memberId, userId).filter((b: any) =>
            isPeakSlot(selectedDate, String(b.start_time || ""), myClub)
          ).length;

        if (peakCountFor(bookingMemberId, bookingUserId) >= memberMaxPeakPerDay) {
          toast.error(`Peak-hour limit reached (max ${memberMaxPeakPerDay} per day).`);
          return;
        }
        if (opp && peakCountFor((opp as any).memberId, (opp as any).id) >= memberMaxPeakPerDay) {
          toast.error(`${(opp as any).name || "Your opponent"} has already reached the peak-hour limit (max ${memberMaxPeakPerDay} per day).`);
          return;
        }
      }
    }

    // 3. Minimum-balance gate — applies to ALL members, including club admins.
    //    Only super-admins (platform staff) bypass; club admins like Daniel must
    //    keep the club's required booking buffer just like any other member.
    //    Always call the gate — it re-reads the club's current min_booking_balance from the DB,
    //    so a stale cached club value can't silently bypass the check.
    console.log("[booking-balance] gate entry", {
      isSuperAdmin,
      isFullAdmin,
      activeMemberId: activeMember?.id,
      clubId: myClub?.id,
      cachedMinBalance: (myClub as any)?.min_booking_balance,
    });
    if ((!isSuperAdmin || onBehalf) && bookingMemberId && myClub?.id) {
      try {
        const check = await checkBookingBalance({
          clubMemberId: bookingMemberId,
          clubId: myClub.id,
          minBookingBalance: (myClub as any)?.min_booking_balance ?? null,
        });
        console.log("[booking-balance] gate result", check);
        if (!check.allowed && onBehalf) {
          toast.error(`${bookFor?.name || "This member"} must top up ${money(check.shortfall)} before a court can be booked for them.`);
          return;
        }
        if (!check.allowed) {
          // Remember the slot so it can be resumed after the top-up.
          try {
            localStorage.setItem(
              PENDING_BOOKING_KEY,
              JSON.stringify({
                clubId: myClub.id,
                memberId: activeMember.id,
                dateStr,
                dialog: bookingDialog,
                savedAt: Date.now(),
              }),
            );
          } catch {
            /* storage unavailable — prompt still shows */
          }
          setTopUpPrompt({
            open: true,
            shortfall: check.shortfall,
            currentOwing: check.currentOwing,
            planAllowedDebt: check.planAllowedDebt,
            requiredBuffer: check.requiredBuffer,
          });
          return;
        }

      } catch (e) {
        console.error("[booking-balance] check failed:", e);
        toast.error("Could not check your available balance. Please try again.");
        return;
      }
    }

    // 4. Visitor fee payable immediately — when the club requires it and the
    //    member's credit doesn't cover the fee, they pay it by card first.
    //    The server enforces the same rule on the booking itself.
    const visitorFeeCheck = visitorFeeCheckApplies({
      isVisitorRole,
      playerMode: bookingDialog.playerMode,
      guestName: bookingDialog.guestName,
      opponentId: bookingDialog.opponentId,
      prepayRequired: (myClub as any)?.visitor_fee_prepay_required,
      visitorFee,
    });
    if (visitorFeeCheck && bookingMemberId && myClub?.id) {
      const { data: vf, error: vfErr } = await (supabase as any).rpc("visitor_fee_booking_check", {
        _club_id: myClub.id,
        _club_member_id: bookingMemberId,
        _date: dateStr,
        _start_time: bookingDialog.time + ":00",
        _booking_id: bookingId,
      });
      if (vfErr) {
        toast.error("Could not check the visitor fee. Please try again.");
        return;
      }
      if ((vf as any)?.required && onBehalf) {
        toast.error(`${bookFor?.name || "This member"} must pay the visitor fee before this booking can be made.`);
        return;
      }
      if ((vf as any)?.required) {
        try {
          localStorage.setItem(
            PENDING_BOOKING_KEY,
            JSON.stringify({ clubId: myClub.id, memberId: activeMember.id, dateStr, dialog: bookingDialog, savedAt: Date.now(), visitorFee: true }),
          );
        } catch {
          /* storage unavailable — prompt still shows */
        }
        setVisitorFeePrompt({ open: true, amount: Number((vf as any).fee) || visitorFee, bookingId, starting: false });
        return;
      }
    }





    if (onBehalf && bookFor && bookingDialog.opponentId === bookFor.id) {
      toast.error("Choose a different 2nd player — this member is the one you are booking for.");
      return;
    }
    if (onBehalf && typeof navigator !== "undefined" && !navigator.onLine) {
      toast.error("Booking for another member needs an internet connection.");
      return;
    }

    setSubmittingBooking(true);
    // Decide from the club's saved settings read now, never from a cached or
    // reduced copy: a GoBook club's booking must never be saved here only.
    // Legacy website mode books by whole hour, so it still needs 60-minute
    // slots. The official API matches GoBook's own slots by start/end time,
    // so any club slot length (30/40/45/60) can be pushed through.
    const onlineNow = typeof navigator === "undefined" ? true : navigator.onLine;
    let providerClub: any = clubBooking;
    if (onlineNow && myClub?.id) {
      const { data: fresh, error: freshError } = await fromExt("clubs")
        .select("external_booking_provider, uses_gobook, gobook_api_enabled, booking_slot_minutes")
        .eq("id", myClub.id)
        .maybeSingle();
      if (freshError || !fresh) {
        setSubmittingBooking(false);
        toast.error("Could not confirm how this club books its courts. Please try again.");
        return;
      }
      providerClub = fresh;
    }
    const submitMode = gobookSubmitMode({
      club: providerClub,
      slotMinutes: providerClub?.booking_slot_minutes ?? (myClub as any)?.booking_slot_minutes,
      hasMember: !!activeMember?.id,
      online: onlineNow,
    });
    if (submitMode === "blocked") {
      setSubmittingBooking(false);
      toast.error(onlineNow
        ? "This club books its courts through GoBook and this booking could not be sent there. Please book on GoBook."
        : "This club books its courts through GoBook, so booking needs an internet connection.");
      return;
    }
    const usingGobook = submitMode !== "none";
    const usingGobookApi = submitMode === "api";
    const progressToastId = usingGobook
      ? toast.loading(usingGobookApi ? "Submitting booking to GoBook…" : "Submitting booking to GoBook…", {
          description: "This can take 10–20 seconds. Please don't close this window.",
        })
      : null;
    let bookingSucceeded = false;
    try {
      const isOnline = typeof navigator === "undefined" ? true : navigator.onLine;
      if (!isOnline) {
        if (!user?.id) throw new Error("Must be logged in");
        const needsChallenge = !!bookingDialog.opponentId && !bookingDialog.isFriendly;
        const challengeId = needsChallenge ? crypto.randomUUID() : null;
        const opponent = bookingDialog.opponentId
          ? (availablePlayers || []).find((p: any) => p.id === bookingDialog.opponentId) || null
          : null;

        enqueueOutbox({
          id: crypto.randomUUID(),
          kind: "booking_flow",
          user_id: user.id,
          created_at: new Date().toISOString(),
          payload: {
            booking: {
              id: bookingId,
              user_id: user.id,
              club_member_id: activeMember?.id || null,
              court_id: bookingDialog.courtId,
              date: dateStr,
              start_time: bookingDialog.time + ":00",
              end_time: endTime + ":00",
              opponent_id: opponent?.userId || null,
              opponent_member_id: opponent?.memberId || null,
              is_friendly: bookingDialog.isFriendly,
            },
            ...(needsChallenge && bookingDialog.opponentId
              ? {
                  challenge: {
                    id: challengeId,
                    opponent_id: opponent?.userId || null,
                    challenger_member_id: activeMember?.id || null,
                    opponent_member_id: opponent?.memberId || null,
                    proposed_date: dateStr,
                  },
                }
              : {}),
          },
        });

        toast.message("Saved offline", {
          description: "Your booking will sync automatically when you're back online.",
        });

        setCalendarPrompt({
          open: true,
          bookingId,
          courtId: bookingDialog.courtId,
          dateStr,
          startTime: bookingDialog.time,
          endTime,
          isFriendly: bookingDialog.isFriendly,
          opponentName: opponent?.name || null,
          opponentEmail: opponent?.email || null,
        });

        setBookingDialog(null);
        return;
      }

      const pickedOpponent = bookingDialog.opponentId
        ? (availablePlayers || []).find((p: any) => p.id === bookingDialog.opponentId) || null
        : null;
      const opponentMemberId = pickedOpponent?.memberId || null;
      const opponentUserId: string | null = pickedOpponent?.userId || null;
      let gobookMirror: { court: number; externalId: string; externalBookerName: string | null } | null = null;
      // GoBook could not be reached: the booking is saved as "Not synced with
      // GoBook" and sent again automatically by the retry worker.
      let gobookPending = false;

      if (usingGobook) {
        if (!myClub?.id) throw new Error("No active club selected");
        const selectedCourt = courtsData?.find((c: any) => c.id === bookingDialog.courtId);
        if (usingGobookApi && !selectedCourt) throw new Error("The selected court is unavailable");
        const labelA = (activeMember as any)?.name || (activeMember as any)?.full_name || "";
        const labelB = (bookingDialog.opponentId
          ? (availablePlayers || []).find((p: any) => p.id === bookingDialog.opponentId)?.name
          : null) || bookingDialog.guestName || "";
        const notes = [labelA, labelB].filter(Boolean).join(" v ").slice(0, 200);
        let data: any;
        let error: any;
        if (usingGobookApi) {
          ({ data, error } = await supabase.functions.invoke("gobook-api", {
            body: {
              action: "book",
              club_id: myClub.id,
              club_member_id: activeMember.id,
              booking_date: dateStr,
              court_id: bookingDialog.courtId,
              start_time: bookingDialog.time,
              end_time: endTime,
              notes,
            },
          }));
        } else {
          const courtNum = Number(String(selectedCourt?.name || "").match(/(\d+)/)?.[1] || 0);
          ({ data, error } = await supabase.functions.invoke("gobook-book", {
            body: { action: "book", club_member_id: activeMember.id, date: dateStr, start_hour: Number(String(bookingDialog.time).split(":")[0]), court: courtNum || "any", notes, sms: false, email: false },
          }));
        }
        const msg = await extractFunctionError(data, error);
        const bookedId = usingGobookApi ? (data as any)?.bookingId : null;
        let answer: any = data;
        const errorResponse = (error as any)?.context;
        if (error && errorResponse && typeof errorResponse.clone === "function") {
          try { answer = await errorResponse.clone().json(); } catch { /* no readable answer */ }
        }
        const sendOutcome = usingGobookApi
          ? gobookSendOutcome({
              status: error ? (typeof errorResponse?.status === "number" ? errorResponse.status : null) : 200,
              retryable: !!answer?.retryable,
              providerAccepted: !!answer?.providerAccepted,
              hasBookingId: !!bookedId && !msg,
            })
          : (msg ? "refused" : "ok");
        if (sendOutcome === "retry") {
          gobookPending = true;
        } else {
          if (msg) throw new Error(`GoBook booking failed: ${msg}`);
          // In official API mode a booking without a provider id could never be
          // cancelled or moved later, so we refuse to mirror it locally.
          if (usingGobookApi && !bookedId) {
            throw new Error("GoBook did not return a booking reference. Refresh the grid to check whether the slot was taken.");
          }
          gobookMirror = {
            court: Number((data as any)?.court || selectedCourt?.id || 0),
            externalId: bookedId ? `gobook:${bookedId}` : `${dateStr.replace(/-/g, "")}-${String((data as any)?.court || 0)}-${String(bookingDialog.time).replace(":", "")}`,
            externalBookerName: labelA || null,
          };
        }
      }

      const created = await createBooking.mutateAsync({
        bookingId,
        courtId: bookingDialog.courtId,
        date: dateStr,
        startTime: bookingDialog.time + ":00",
        endTime: endTime + ":00",
        opponentId: opponentUserId,
        isFriendly: onBehalf ? true : bookingDialog.isFriendly,
        guestName: bookingDialog.guestName || null,
        clubMemberId: bookingMemberId || null,
        bookedByMemberId: party.bookedByMemberId,
        opponentMemberId,
        lightFeeSplit: lightsIntegrationEnabled ? displayedLightFeeSplit : undefined,
        source: gobookMirror ? "gobook" : "squashhub",
        externalId: gobookMirror?.externalId ?? null,
        externalBookerName: gobookMirror?.externalBookerName ?? null,
        ...(isQuickBooking(dateStr, bookingDialog.time, slotMinutes) ? { messageChoices: quickBookingChoices() } : messageOptions.data && messageChoices ? { messageChoices } : {}),
      });

      // Mark lights_requested and fee split on the booking
      if (lightsIntegrationEnabled && (bookingDialog.lightsOn || lightsAlwaysAuto) && user?.id) {
        try {
          await fromExt("bookings")
            .update({
              lights_requested: true,
              light_fee_split: bookingLightSplitForPartner(bookingDialog.playerMode, bookingDialog.opponentId, bookingDialog.lightFeeSplit),
            })
            .eq("id", (created as any)?.id || bookingId);
        } catch (e: any) {
          console.error("Failed to set lights_requested:", e);
        }
      }

      const bookingRowId = (created as any)?.id || bookingId;

      if (gobookPending) {
        const { error: pendingError } = await (supabase as any).rpc("booking_mark_gobook_pending", { _booking_id: bookingRowId });
        if (pendingError) {
          toast.error("The booking did not go through to GoBook and could not be queued to try again. Please book it on GoBook.", { duration: 15000 });
        } else {
          toast.warning("The booking did not go through to GoBook yet", {
            description: "It shows here as \"Not synced with GoBook\". We will try again every minute and tell you if GoBook does not accept it.",
            duration: 15000,
          });
        }
      }

      const opponent = bookingDialog.opponentId
        ? (availablePlayers || []).find((p: any) => p.id === bookingDialog.opponentId) || null
        : null;

      // Confirmation follows the club's Booking rules. In-app and email go to
      // both players from the database; SMS / WhatsApp are sent here.
      if (!(created as any)?.message_choices && clubConfirmOn && clubConfirmPhoneChannels.length && bookingClubId) {
        const courtName = courtsData?.find((c: any) => c.id === bookingDialog.courtId)?.name
          || "your court";
        const text = `Your court booking at ${myClub?.name || "your club"} is confirmed: ${courtName} on ${dateStr} at ${bookingDialog.time}–${endTime}.`;
        try {
          await sendBookingMessage({
            clubId: bookingClubId,
            channels: clubConfirmPhoneChannels,
            kind: "confirmation",
            title: "Court booking confirmed",
            text,
            url: "/bookings",
            targets: [
              onBehalf
                ? { memberId: bookingMemberId || null, phone: null }
                : { memberId: activeMember?.id || null, phone: (me as any)?.phone || null },
              ...(opponent
                ? [{ memberId: (opponent as any).memberId || null, phone: (opponent as any).phone || null }]
                : []),
            ],
          });
          await fromExt("bookings")
            .update({ confirm_sent_at: new Date().toISOString() })
            .eq("id", bookingRowId);
        } catch (e: any) {
          console.error("Booking confirmation failed:", e);
        }
      }


      if (bookingDialog.opponentId && !bookingDialog.isFriendly && !onBehalf) {
        try {
          const challenge = await createChallenge.mutateAsync({
            opponentId: opponentUserId,
            proposedDate: dateStr,
            challengerMemberId: activeMember?.id || null,
            opponentMemberId: opponentMemberId || null,
          });

          await (supabase as any)
            .from("bookings")
            .update({ challenge_id: (challenge as any).id })
            .eq("id", (created as any).id);

          toast.success("Court booked + challenge sent");
        } catch (e: any) {
          toast.success("Court booked");
          toast.error(e?.message || "Booking created, but challenge could not be sent");
        }
      } else if (bookingDialog.opponentId && bookingDialog.isFriendly) {
        toast.success(onBehalf ? `Court booked for ${bookFor?.name || "the member"}` : "Court booked (friendly match)");
      } else {
        toast.success(onBehalf ? `Court booked for ${bookFor?.name || "the member"}` : "Court booked!");
      }

      if (!onBehalf) setCalendarPrompt({
        open: true,
        bookingId: (created as any)?.id || bookingId,
        courtId: bookingDialog.courtId,
        dateStr,
        startTime: bookingDialog.time,
        endTime,
        isFriendly: bookingDialog.isFriendly,
        opponentName: opponent?.name || null,
        opponentEmail: opponent?.email || null,
      });

      bookingSucceeded = true;
      setBookingDialog(null);
    } catch (err: any) {
      const msg = String(err?.message || "");
      const likelyNetwork =
        msg.includes("Failed to fetch") ||
        msg.includes("NetworkError") ||
        msg.includes("fetch failed") ||
        msg.includes("Network request failed");

      if (likelyNetwork && user?.id && bookingDialog && !onBehalf) {
        const needsChallenge = !!bookingDialog.opponentId && !bookingDialog.isFriendly;
        const challengeId = needsChallenge ? crypto.randomUUID() : null;
        const fallbackOpponent: any = bookingDialog.opponentId
          ? (availablePlayers || []).find((p: any) => p.id === bookingDialog.opponentId) || null
          : null;

        enqueueOutbox({
          id: crypto.randomUUID(),
          kind: "booking_flow",
          user_id: user.id,
          created_at: new Date().toISOString(),
          payload: {
            booking: {
              id: bookingId,
              user_id: user.id,
              club_member_id: activeMember?.id || null,
              court_id: bookingDialog.courtId,
              date: dateStr,
              start_time: bookingDialog.time + ":00",
              end_time: endTime + ":00",
              opponent_id: fallbackOpponent?.userId || null,
              opponent_member_id: fallbackOpponent?.memberId || null,
              is_friendly: bookingDialog.isFriendly,
            },
            ...(needsChallenge && bookingDialog.opponentId
              ? {
                  challenge: {
                    id: challengeId,
                    opponent_id: fallbackOpponent?.userId || null,
                    challenger_member_id: activeMember?.id || null,
                    opponent_member_id: fallbackOpponent?.memberId || null,
                    proposed_date: dateStr,
                  },
                }
              : {}),
          },
        });

        toast.message("Network issue — saved offline", {
          description: "We'll retry syncing your booking automatically.",
        });
        setBookingDialog(null);
        return;
      }

      // A visitor without a live pass is blocked by the server rule. Show the
      // plain-language reason and a way to fix it, never the raw rule text.
      if (/VISITOR_FEE_PREPAY/.test(String(err?.message || ""))) {
        toast.error(String(err.message).replace(/^.*VISITOR_FEE_PREPAY:\s*/, ""));
      } else if (/active pass|visitor_entitled/i.test(String(err?.message || ""))) {
        toast.error("Your visitor pass isn't active yet — pay for it and you can book on your own.", {
          action: { label: "Go to My Account", onClick: () => navigate("/my-account") },
        });
      } else {
        toast.error(err.message || "Failed to book");
      }
    } finally {
      if (progressToastId !== null) {
        toast.dismiss(progressToastId);
        if (usingGobook && bookingSucceeded) {
          toast.success("Booking confirmed on GoBook");
          try {
            if (usingGobookApi) {
              await syncGobookApiDay(dateStr);
            } else {
              setSyncingGobook(true);
              await supabase.functions.invoke("gobook-sync", { body: { mode: "pull_today" } });
              queryClient.invalidateQueries({ queryKey: ["bookings"] });
              queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
            }
          } catch {
            // non-fatal — the manual refresh action remains available
          } finally {
            if (!usingGobookApi) setSyncingGobook(false);
          }
        }
      }
      // A "move" is always: reserve the new slot first, then release the old one.
      // We only reach here once the replacement booking succeeded, so a failure
      // below leaves the member with the new slot and a clear warning about the
      // original — never a silently lost booking.
      if (bookingSucceeded && moveSource) {
        const src: any = moveSource;
        try {
          if (src.source === "gobook" && externalProvider === "gobook") {
            const externalBookingId = String(src.external_id || "").match(/^gobook:(\d+)$/)?.[1] || "";
            // Official API mode uses the club-level account, so the signed-in
            // member identifies the booking owner. Legacy mode keeps the saved
            // personal GoBook credentials.
            const cancelMemberId = gobookRowPermission(src).memberId;
            if (gobookApiMode && !externalBookingId) {
              throw new Error("the original booking has no GoBook reference yet — refresh the grid and cancel it manually");
            }
            const t = toast.loading("Cancelling original GoBook slot…");
            const { data, error } = await supabase.functions.invoke(gobookApiMode ? "gobook-api" : "gobook-book", {
              body: gobookApiMode
                ? { action: "cancel", club_id: myClub?.id, club_member_id: cancelMemberId, booking_id: externalBookingId }
                : { action: "cancel", club_member_id: cancelMemberId, booking_id: src.id },
            });
            toast.dismiss(t);
            const msg = await extractFunctionError(data, error);
            if (msg) throw new Error(msg);
            if (gobookApiMode) {
              // Release the local mirror straight away so the vacated slot is
              // bookable again without waiting for the next provider sync.
              await fromExt("bookings").update({ status: "cancelled" }).eq("id", src.id).eq("source", "gobook");
            }
            toast.success("Booking moved — original GoBook slot cancelled");
          } else {
            await cancelBooking.mutateAsync(String(src.id));
            toast.success("Booking moved");
          }
          if (gobookApiMode) await syncGobookApiDay(dateStr);
          queryClient.invalidateQueries({ queryKey: ["bookings"] });
          queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
        } catch (e: any) {
          toast.error(`Moved to new slot, but failed to cancel the original: ${e?.message || e}. Please cancel it manually.`);
        } finally {
          setMoveSource(null);
        }
      }
      setSubmittingBooking(false);
    }
  };

  // Latest handleBook for the "visitor fee paid → make the booking" step.
  const handleBookRef = useRef(handleBook);
  handleBookRef.current = handleBook;
  useEffect(() => {
    if (!visitorFeePaidRef.current || !bookingDialog || submittingBooking || rulesLoading) return;
    visitorFeePaidRef.current = false;
    void handleBookRef.current();
  }, [visitorFeePaidTick, bookingDialog, submittingBooking, rulesLoading]);

  const payVisitorFee = async () => {
    if (!bookingDialog || !myClub?.id || !activeMember?.id) return;
    setVisitorFeePrompt((s) => ({ ...s, starting: true }));
    try {
      const { data, error } = await (supabase as any).rpc("visitor_fee_prepayment_start", {
        _club_id: myClub.id,
        _club_member_id: activeMember.id,
        _booking_id: visitorFeePrompt.bookingId || crypto.randomUUID(),
        _date: dateStr,
        _start_time: bookingDialog.time + ":00",
        _court_id: bookingDialog.courtId,
        _guest_name: bookingDialog.guestName.trim(),
      });
      if (error) throw error;
      if (!(data as any)?.required) {
        // Credit or an earlier card payment now covers it — book straight away.
        try { localStorage.removeItem(PENDING_BOOKING_KEY); } catch { /* noop */ }
        setVisitorFeePrompt((s) => ({ ...s, open: false, starting: false }));
        void handleBookRef.current();
        return;
      }
      await startClubCheckout("stitch", {
        clubId: myClub.id,
        clubMemberId: activeMember.id,
        amount: Number((data as any).amount),
        purpose: "visitor_fee",
        visitor_prepayment_id: (data as any).id,
        description: `Visitor fee – ${bookingDialog.guestName.trim()}`,
        returnPath: "/bookings",
      });
    } catch (e: any) {
      toast.error(e?.message || "Could not start the payment. Please try again.");
      setVisitorFeePrompt((s) => ({ ...s, starting: false }));
    }
  };

  const handleTerminateSession = async (sessionId: string) => {
    setTerminatingSession(true);
    try {
      const { data: { session: authSession } } = await supabase.auth.getSession();
      const resp = await supabase.functions.invoke("court-lights", {
        body: { action: "terminate", session_id: sessionId },
      });
      if (resp.error) throw resp.error;
      const result = resp.data;
      toast.success(`${result?.result === "already_ended" ? "The lights were already switched off." : "Lights off!"} R${(result?.fee_charged || 0).toFixed(2)} charged for ${result?.duration_minutes || 0} minutes`);
      refetchSessions();
      setBookingDetails(null);
    } catch (e: any) {
      toast.error(await functionErrorMessage(e, "Could not end the session"));
    } finally {
      setTerminatingSession(false);
    }
  };

  const handleManualLights = async (turn: "on" | "off") => {
    if (!manualLightsBookingId) return;
    setManualLightsBusy(true);
    try {
      const resp = await supabase.functions.invoke("court-lights", {
        body: turn === "on"
          ? { action: "turn_on", manual: true, booking_id: manualLightsBookingId, member_id: activeMember?.id }
          : { action: "terminate", session_id: (bookingLightSession as any)?.id },
      });
      if (resp.error) throw resp.error;
      if (turn === "on") toast.success("Lights switched on. Your own account is charged until they are switched off.");
      else toast.success(`${resp.data?.result === "already_ended" ? "The lights were already switched off." : "Lights switched off."} ${money(resp.data?.fee_charged || 0)} charged for ${resp.data?.duration_minutes || 0} minutes.`);
      setConfirmManualLights(null);
      refetchBookingLightSession();
      refetchSessions();
    } catch (e: any) {
      toast.error(await functionErrorMessage(e, turn === "on" ? "Could not switch the lights on" : "Could not switch the lights off"));
    } finally {
      setManualLightsBusy(false);
    }
  };

  const handleTransferCourt = async (sessionId: string, targetCourtId: number) => {
    setTerminatingSession(true);
    try {
      const resp = await supabase.functions.invoke("court-lights", {
        body: { action: "transfer", session_id: sessionId, target_court_id: targetCourtId },
      });
      if (resp.error) throw resp.error;
      const result = resp.data;
      toast.success(`Transferred! R${(result?.fee_charged || 0).toFixed(2)} charged for previous court. Lights on at new court.`);
      refetchSessions();
      setTransferDialog(null);
      setBookingDetails(null);
    } catch (e: any) {
      toast.error(await functionErrorMessage(e, "Could not move the lights"));
    } finally {
      setTerminatingSession(false);
    }
  };

  const eligibleOpponents = (() => {
    const list = (availablePlayers || []).filter((p: any) =>
      activeMember?.id ? p.memberId !== activeMember.id && p.id !== activeMember.id : p.id !== user?.id);

    if (!bookingDialog) return [] as typeof list;
    // Club Member mode or Friendly mode: show all members
    if (bookingDialog.playerMode === "member" || bookingDialog.isFriendly) return list;
    
    const myRank = me?.rank ?? null;
    if (!myRank) return [] as typeof list;

    const challengeLevelsUp = 2;
    const availableSet = availableForSlotUserIds ? new Set(availableForSlotUserIds) : null;
    return list.filter(
      (p: any) =>
        typeof p.rank === "number" &&
        myRank - p.rank >= 1 &&
        myRank - p.rank <= challengeLevelsUp &&
        (availableSet ? availableSet.has(p.id) : true)
    );
  })();

  const selectedOpponent = bookingDialog?.opponentId
    ? (availablePlayers || []).find((p: any) => p.id === bookingDialog.opponentId) || null
    : null;

  // For the member's form only, the rules are checked when booking: what is next on this court, and another game at the same time.
  const bookingStart = bookingDialog ? timeToMinutes(bookingDialog.time) : 0;
  const longerTaken = !bookingDialog || courtDays.find((c) => c.courtId === bookingDialog.courtId)?.free.some((f) => f.start === bookingStart + slotMinutes)
    ? undefined : dynamicTimeSlots.some((slot) => timeToMinutes(slot) === bookingStart + slotMinutes) ? "next slot taken" : "last slot of the day";
  const clashing = bookingDialog && bookingMemberId ? courtDays.flatMap((c) => c.taken).find(({ start, end, booking }) =>
    start < bookingStart + bookingDialog.duration && end > bookingStart && booking.id !== moveSource?.id && playsIn(booking, bookingMemberId)
    && !(bookingSlotInProgress && isGameOver(format(selectedDate, "yyyy-MM-dd"), booking))) : undefined;
  const bookingClash = clashing && `${bookFor ? `${bookFor.name} already plays` : "You already play"} on ${getCourtName(Number(clashing.booking.court_id))} at ${String(clashing.booking.start_time).slice(0, 5)}.`;

  // A game that is on can only go on at another court, in the same time.
  // Held until the owner decides (30 Dec 2026): limiting the move of a game that has started is a new booking rule, so it stays off and moves work as before.
  const LIMIT_STARTED_MOVES = false;
  const movingNow = () => LIMIT_STARTED_MOVES && !!moveSource && hasStarted(moveSource);
  const canMoveTo = (time: string) => !movingNow() || isSlotInProgress(format(selectedDate, "yyyy-MM-dd"), time, slotMinutes);
  // While moving, the bar that says so and the row of that booking are in sight.
  const moveId = moveSource && String((moveSource as any).id);
  useEffect(() => {
    if (tap || !memberPilot || !moveId || isLoading || !courts.length) return;
    const row = gridLayout.rows.filter((time) => timeToMinutes(time) <= timeToMinutes(String((moveSource as any).start_time))).pop();
    const bar = document.getElementById("moving-booking"), at = document.getElementById(`court-time-${row}`);
    if (!bar || !at) return;
    const bothFit = at.getBoundingClientRect().top - bar.getBoundingClientRect().top < window.innerHeight - 260;
    (bothFit ? bar : at).scrollIntoView({ block: bothFit ? "start" : "center" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moveId, isLoading, courts.length]);

  // A tap on the grid: a booking opens its details, a free time the booking form.
  const openSlot = (courtId: number, time: string, booking?: any) => {
    if (booking) {
      if (isChampsReservation(booking as any) && myOpenChampMatches.length > 0) {
        setChampInitialSlot({ date: format(selectedDate, "yyyy-MM-dd"), courtId, time });
        // A free tournament slot always asks which game it is for; other reserved slots open a single game directly.
        if (reservedSlotTap(booking, myOpenChampMatches.length) === "direct") setChampSlotMatch(myOpenChampMatches[0]);
        else setChampPickerOpen(true);
        return;
      }
      setBookingDetails(booking);
      return;
    }
    if (notOpenYet) {
      toast.info(notOpenYet);
      return;
    }
    if (champsOnly) {
      toast.info("Only the reserved Club Championships slots are available right now — tap a Club Championships slot to book your match.");
      return;
    }
    // For non-GoBook external providers, redirect.
    // GoBook clubs book in-app and silently push to GoBook.
    if (usesExternalBooking && externalProvider !== "gobook" && externalUrl) {
      toast.info(`Opening ${externalLabel} to complete your booking…`);
      openExternalUrl(externalUrl);
      return;
    }

    if (!canMoveTo(time)) {
      toast.info("This game is on now. Choose another court in the same time.");
      return;
    }
    toast.dismiss("move-booking"); // it would cover the form's buttons
    // When in "move" mode, prefill duration from the source booking so we re-book the same length
    let prefillDuration = slotMinutes;
    if (moveSource) {
      const s = String((moveSource as any).start_time || "").slice(0,5);
      const e = String((moveSource as any).end_time || "").slice(0,5);
      if (s && e) {
        const [sh, sm] = s.split(":").map(Number);
        const [eh, em] = e.split(":").map(Number);
        const mins = (eh * 60 + em) - (movingNow() ? timeToMinutes(time) : sh * 60 + sm);
        if (mins > 0) prefillDuration = mins as any;
      }
    }
    // The rest of a game that was ended: it starts where that game stopped, and ends with this time.
    const rest = courtDays.find((c) => c.courtId === courtId)?.free.find((f) => f.time === time && f.from);
    if (rest) { time = toHHMM(rest.from!); prefillDuration = (rest.end - rest.from!) as typeof prefillDuration; }
    // The member's form also keeps who plays, so that a move does not drop the partner.
    const moved: any = memberPilot ? moveSource : null;
    const movedFor = moved && canBookForMembers && ![moved.club_member_id, moved.opponent_member_id].includes(activeMember?.id)
      ? (bookForOptions as any[]).find((p) => p.memberId === moved.club_member_id) : undefined;
    const movedWith = moved && (availablePlayers as any[] | undefined)?.find((p) =>
      p.memberId === (moved.club_member_id === (movedFor?.memberId ?? activeMember?.id) ? moved.opponent_member_id : moved.club_member_id));
    setBookingDialog({
      courtId, time, opponentId: "", guestName: "", ...newBookingPartnerDefaults(lightsIntegrationEnabled),
      ...(movedFor && { bookForId: movedFor.id }),
      ...(movedWith ? { playerMode: "member", opponentId: movedWith.id } : moved?.guest_name ? { playerMode: "visitor", guestName: moved.guest_name } : {}),
      isFriendly: true, duration: prefillDuration, rest: !!rest,
      lightsOn: lightsIntegrationEnabled,
    });
  };

  // A court tapped on Home, or a link to one (`?date=…&court=…&time=…`): show that time's form or booking, once.
  const linkOpenedRef = useRef(false);
  useEffect(() => {
    if (linkOpenedRef.current || !memberPilot || isLoading || rulesLoading || !champsFetched || !courts.length) return;
    if (tap && !settingsFetched) return;
    linkOpenedRef.current = true;
    const court = tap?.court ?? Number(searchParams.get("court")), time = tap?.time ?? searchParams.get("time");
    if (!court || !time) return;
    if (tap) {
      onOpened?.();
      // The page itself has more to tell here than a window can.
      if (dayFailed || isPendingApplicant || bookingProviderActive || externalSetupIncomplete) { navigate(`/bookings?date=${tap.date}&court=${court}&time=${time}`); return; }
    } else {
      const rest = new URLSearchParams(searchParams);
      rest.delete("court"); rest.delete("time");
      setSearchParams(rest, { replace: true });
    }
    const start = timeToMinutes(time), on = courtDays.find((c) => c.courtId === court);
    const slot = on?.free.find((f) => f.start === start);
    if (slot && slot.end > minutesInto(selectedDate)) openSlot(court, slot.time);
    else {
      const block = on?.taken.find((t) => t.start <= start && t.end > start);
      if (block) openSlot(court, time, block.booking);
      else if (tap) navigate(`/bookings?date=${tap.date}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memberPilot, isLoading, rulesLoading, champsFetched, courts.length, settingsFetched]);

  const canGoOn = isMemberAdmin || isSuperAdmin || isWithinBookingWindow(addDays(selectedDate, 1), new Date(), bookingDaysAhead(rulesClub));
  const courtsDayProps = {
    day: selectedDate, club: myClub, courts: courtsData || [], courtDays, memberId: activeMember?.id, notOpenYet,
    onFree: (courtId: number, time: string) => openSlot(courtId, time),
    onBooking: (booking: any) => openSlot(booking.court_id, "", booking),
  };
  const describeBooking = (booking: any) => [
    booking.champ_title || bookingGridLabel(booking).event || [booking.player_name, booking.opponent_name].filter(Boolean).join(" and "),
    `${String(booking.start_time).slice(0, 5)} to ${String(booking.end_time).slice(0, 5)}`,
    booking.lights_requested
      ? `Lights go on automatically. Light fee: ${lightFeePayerText(bookingLightFeePayer(booking, eventSettingsForBooking(booking, bookingEventSettings as any[])))}`
      : "Lights are switched on by hand",
  ].join("\n");
  const adminActions = <>
          {isFullAdmin && myClub?.id && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              onClick={() => setBulkLeagueOpen(true)}
            >
              <CalendarCheck className="w-3.5 h-3.5 mr-1" />
              Bulk book league fixtures
            </Button>
          )}
          {canOpsBook && myClub?.id && (courtsData?.length ?? 0) > 0 && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              onClick={() => setOpsDialogOpen(true)}
            >
              <Wrench className="w-3.5 h-3.5 mr-1" />
              Maintenance / Cleaning
            </Button>
          )}
  </>;

  // What may be done with the open booking, and doing it: the windows of clubs and associations share all of it.
  const details = bookingDetails ? (() => {
    const bd: any = bookingDetails;
    const isBooker = bd.user_id === user?.id || (!!activeMember?.id && bd.club_member_id === activeMember.id);
    const isOpponent = !!(user?.id && bd.opponent_id === user.id) || (!!activeMember?.id && bd.opponent_member_id === activeMember.id);
    // Rows imported before a club left GoBook are ordinary bookings now.
    const isGoBookBooking = externalProvider === "gobook" && (bd.source === "gobook" || /^gobook:\d+$/.test(String(bd.external_id || "")));
    const isPast = new Date(`${bd.date}T${String(bd.end_time || "23:59:59").slice(0, 5)}`) < new Date();
    // Either player on the booking (and club admins) may move or cancel it,
    // not just whoever clicked "book" first.
    const canManageBooking = isBooker || isOpponent || isMemberAdmin || canManageOthersBookings
      || (!!bd.booked_by_member_id && bd.booked_by_member_id === activeMember?.id);
    const watch = watchForBooking(slotWatches, bd);
    const canWatch = !!watch?.mine || (!isChampsReservation(bd)
      && canWatchSlot({ booking: bd, dateStr: String(bd.date || dateStr), userId: user?.id, memberId: activeMember?.id }));

    const isGobook = bd.source === "gobook" || /^gobook:\d+$/.test(String(bd.external_id || ""));
    const isProtected = !!bd.is_blocked || !!bd.is_champ || isChampsReservation(bd) || !/^[0-9a-f-]{36}$/i.test(String(bd.id || ""));
    const canManageOthers = !!(isMemberAdmin || isSuperAdmin || canManageOthersBookings);
    const endMs = new Date(`${String(bd.date)}T${String(bd.end_time || "23:59:59").slice(0, 5)}`).getTime();
    const gobookOffered = canSetGobookPartner({
      isGobook,
      isBooker: bd.user_id === user?.id || (!!activeMember?.id && bd.club_member_id === activeMember.id),
      canManageOthers,
      isProtected,
      endMs,
      nowMs: Date.now(),
    });
    // Bookings made in SquashHub itself: change the opponent without cancelling.
    const opponentOffered = !gobookOffered && canChangeBookingOpponent({
      isSquashHub: !isGobook && (bd.source || "squashhub") === "squashhub",
      isBooker: bd.user_id === user?.id || (!!activeMember?.id && (bd.club_member_id === activeMember.id || bd.booked_by_member_id === activeMember.id)),
      canManageOthers,
      isProtected: isProtected || bookingDetailsActivityKind === "event" || !!bd.event_id || (bd.booking_type || "match") !== "match",
      isChallenge: !!bd.challenge_id,
      hasGuest: !!String(bd.guest_name || "").trim(),
      endMs,
      nowMs: Date.now(),
    });
    const partner = !gobookOffered && !opponentOffered ? null : {
      word: (opponentOffered ? "opponent" : "partner") as "partner" | "opponent",
      candidates: gobookPartnerCandidates(((availablePlayers || []) as any[]), bd.club_member_id || null),
      hasPartner: !!(bd.opponent_member_id || bd.opponent_id),
    };

    const session = (myActiveLightSessions as any[]).find((s: any) => s.booking_id === bd.id);
    const elapsedMin = session ? Math.round((Date.now() - new Date(session.started_at).getTime()) / 60000) : 0;
    const feePerHour = Number(session?.fee_per_hour) || 0;
    // A player's own game that is on is ended, not cancelled or moved. Others who manage bookings still can.
    const canEnd = (isBooker || isOpponent) && isGameOn(bd);
    return {
      isBooker, isOpponent, isGoBookBooking, isPast, canManageBooking, watch, canWatch, partner, canEnd,
      // The new booking is made first, so a game that is on can only move where the club lets somebody have two courts at once.
      canMove: !LIMIT_STARTED_MOVES || isGoBookBooking || !hasStarted(bd) || !!(myClub as any)?.allow_simultaneous_court_bookings,
      mayChange: !isPast && !canEnd && (canManageBooking || isGoBookBooking), managesOthers: canManageOthers,
      canEnterResult: isPast && !bd.is_blocked && (isBooker || isOpponent || isMemberAdmin),
      canLinkChamp: !bd.is_champ && !String(bd.id || "").startsWith("champ-") && !isChampsReservation(bd) && myOpenChampMatches.length > 0,
      canUnlinkChamp: !!bd.is_champ && !!bd.booking_id && String(bd.booking_id) === String(bd.id),
      lights: session ? { session, elapsedMin, feePerHour, currentCost: Math.round(((elapsedMin / 60) * feePerHour) * 100) / 100 } : null,
    };
  })() : null;
  // What cancelling costs right now, from the club's own rules, to show before the last tap.
  const lateCancelId = memberPilot && details?.mayChange && !details.isGoBookBooking && /^[0-9a-f-]{36}$/i.test(String((bookingDetails as any).id)) ? String((bookingDetails as any).id) : null;
  const { data: lateCancel, isLoading: lateCancelLoading, isError: lateCancelUnknown } = useQuery({
    queryKey: ["booking-late-cancel", lateCancelId],
    enabled: !!lateCancelId,
    refetchInterval: every(30_000),
    retry: 1,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("booking_peak_late_status", { _booking_id: lateCancelId! });
      if (error) throw error;
      return lateCancelRule(data as any, details!.managesOthers);
    },
  });
  const linkChampMatch = async (matchId: string) => {
    const { error } = await (supabase as any).rpc("link_booking_to_champ_match", { p_match_id: matchId, p_booking_id: bookingDetails.id });
    if (error) { toast.error(error.message); return; }
    toast.success("Linked as a Club Champs match");
    setBookingDetails(null);
    queryClient.invalidateQueries({ queryKey: ["club-champs-bookings"] });
    queryClient.invalidateQueries({ queryKey: ["bookings-my-open-champ-matches"] });
  };
  const unlinkChampMatch = async () => {
    const { error } = await (supabase as any).rpc("unlink_booking_from_champ_match", { p_match_id: (bookingDetails as any).champ_match_id });
    if (error) { toast.error(error.message); return; }
    toast.success("Unlinked from Club Champs");
    setBookingDetails(null);
    queryClient.invalidateQueries({ queryKey: ["club-champs-bookings"] });
  };
  const enterResult = () => {
    const bd: any = bookingDetails;
    setBookingDetails(null);
    const params = new URLSearchParams();
    if (bd.club_member_id) params.set("playerAMemberId", bd.club_member_id);
    else if (bd.user_id) params.set("playerAUserId", bd.user_id);
    if (bd.opponent_member_id) params.set("playerBMemberId", bd.opponent_member_id);
    else if (bd.opponent_id) params.set("playerBUserId", bd.opponent_id);
    if (bd.date) params.set("matchDate", String(bd.date));
    navigate(`/add-result?${params.toString()}`);
  };
  const shareBooking = () => {
    const bd: any = bookingDetails;
    setBookingDetails(null);
    setShareDialog({
      open: true,
      bookingId: bd.id,
      courtId: bd.court_id,
      dateStr: String(bd.date),
      startTime: String(bd.start_time || "").slice(0, 5),
      endTime: String(bd.end_time || "").slice(0, 5),
      opponentName: bd.opponent_name || null,
    });
  };
  const startMove = () => {
    // Choosing another time needs the whole day: from Home it goes on in Courts.
    if (tap) navigate(`/bookings?date=${bookingDetails.date}`, { state: { move: bookingDetails } });
    else setMoveSource(bookingDetails);
    setBookingDetails(null);
    if (!memberPilot) toast.info("Pick a new empty slot in the grid to move this booking to.", { id: "move-booking" }); // a member's page has the bar, and a message would lie over the times
  };
  const cancelHere = async () => {
    try {
      await cancelBooking.mutateAsync(String(bookingDetails.id));
      toast.success("Booking cancelled");
      setBookingDetails(null);
    } catch (e: any) {
      toast.error(e.message || "Failed to cancel booking");
    }
  };
  // GoBook refuses changes inside the last hour: authorised people may clear the slot in SquashHub only.
  const clearGobookLocally = async () => {
    const bd: any = bookingDetails;
    setCancellingGobook(true);
    try {
      const { error } = await (supabase.rpc as any)("clear_gobook_booking_locally", { _booking_id: bd.id });
      if (error) throw error;
      toast.success("Slot cleared in SquashHub. GoBook still shows the booking.");
      setBookingDetails(null);
      queryClient.invalidateQueries({ queryKey: ["bookings"] });
      queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
    } catch (e: any) {
      toast.error(e?.message || "Could not clear the booking");
    } finally {
      setCancellingGobook(false);
    }
  };
  const cancelOnGobook = async () => {
    const bd: any = bookingDetails;
    const cancelMemberId = gobookRowPermission(bd).memberId;
    if (!cancelMemberId) return;
    const startHour = Number(String(bd.start_time || "00").slice(0, 2));
    if (gobookApiMode) {
      const externalBookingId = String(bd.external_id || "").match(/^gobook:(\d+)$/)?.[1] || "";
      if (!externalBookingId) {
        toast.error("This GoBook booking has no provider booking ID yet. Refresh the grid and try again.");
        return;
      }
      setCancellingGobook(true);
      const t = toast.loading("Cancelling on GoBook…");
      try {
        const { data, error } = await supabase.functions.invoke("gobook-api", {
          body: { action: "cancel", club_id: myClub?.id, club_member_id: cancelMemberId, booking_id: externalBookingId },
        });
        toast.dismiss(t);
        const msg = await extractFunctionError(data, error);
        if (msg) throw new Error(`GoBook cancellation failed: ${msg}`);
        await fromExt("bookings").update({ status: "cancelled" }).eq("id", bd.id).eq("source", "gobook");
        toast.success("Booking cancelled on GoBook");
        setBookingDetails(null);
        // Re-sync from GoBook so the grid reflects the
        // provider's authoritative state immediately.
        try { await syncGobookApiDay(String(bd.date)); } catch { /* manual refresh remains available */ }
        queryClient.invalidateQueries({ queryKey: ["bookings"] });
        queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
      } catch (e: any) {
        toast.dismiss(t);
        toast.error(e?.message || "Failed to cancel booking on GoBook");
      } finally {
        setCancellingGobook(false);
      }
    } else {
      // Legacy scraper mode retains its existing cancellation flow.
      const courtName = String(
        bd.court?.name
        || bd.court_name
        || (courtsData || []).find((c: any) => c.id === bd.court_id)?.name
        || getCourtName(bd.court_id)
        || ""
      );
      const courtNum = Number((courtName.match(/(\d+)/) || [])[1]);
      if (!courtNum) {
        toast.error("Couldn't determine the GoBook court number for this booking.");
        return;
      }
      try {
        setSyncingGobook(true);
        const ts = toast.loading("Syncing with GoBook before cancelling…");
        await supabase.functions.invoke("gobook-sync", { body: { mode: "pull_today" } });
        toast.dismiss(ts);
      } catch {
        // non-fatal — proceed with cancellation attempt anyway
      } finally {
        setSyncingGobook(false);
      }
      setCancellingGobook(true);
      const t = toast.loading("Cancelling on GoBook… 5–15 seconds");
      try {
        const { data, error } = await supabase.functions.invoke("gobook-book", {
          body: { action: "cancel", club_member_id: cancelMemberId, booking_id: bd.id, client_notes: bd.external_booker_name || bd.player_name || "Cancelled via SquashHub", date: String(bd.date), start_hour: startHour, court: courtNum },
        });
        toast.dismiss(t);
        const msg = await extractFunctionError(data, error);
        if (msg) throw new Error(`GoBook cancellation failed: ${msg}`);
        toast.success((data as any)?.stale_local ? "Stale booking removed" : "Booking cancelled on GoBook");
        setBookingDetails(null);
        queryClient.invalidateQueries({ queryKey: ["bookings"] });
        queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
      } catch (e: any) {
        toast.dismiss(t);
        toast.error(e?.message || "Failed to cancel booking on GoBook");
      } finally {
        setCancellingGobook(false);
      }
    }
  };

  // The booking window of the member design.
  const memberDetails = details && (() => {
    const bd: any = bookingDetails, day = new Date(`${bd.date}T00:00:00`), closed = isClosed(bd), kind = bookingDetailsActivityKind;
    const label = bookingGridLabel(bd), own = playsIn(bd, activeMember?.id);
    const named = (name: string | null, rank: unknown) => name && (typeof rank === "number" ? `${name} (#${rank})` : name);
    const first = named(label.player, bd.player_rank), second = named(label.opponent, bd.opponent_rank);
    const other = own ? (bd.club_member_id === activeMember?.id ? second : first) : null;
    const reason = String(bd.block_reason || bd.ops_purpose || "");
    const nameOf = (memberId: string) => ((availablePlayers || []) as any[]).find((p) => p.memberId === memberId)?.name;
    const bookedBy = bd.booked_by_member_id ? (bd.booked_by_member_id === activeMember?.id ? "you" : nameOf(bd.booked_by_member_id) || "a committee member")
      : label.isEvent || closed ? null : bd.club_member_id === activeMember?.id ? "you" : label.player;
    const made = bd.created_at && format(new Date(bd.created_at), "d MMM, HH:mm");
    const permission = details.isGoBookBooking ? gobookRowPermission(bd) : null;
    const mayChange = details.mayChange;
    const noCancel = lateCancel?.action === "block" ? lateCancel.reason === "started" ? "This peak booking has already started, so it can’t be cancelled."
      : `In peak time you can’t cancel in the last ${lateCancel.minutes} minutes before the start. Please contact the club.` : null;
    const lateNote = lateCancelUnknown ? "We couldn’t check whether cancelling now costs a penalty."
      : lateCancel?.action === "allow_with_fee" ? `It’s peak time and less than ${lateCancel.minutes} minutes before the start.`
      : lateCancel?.action === "allow_admin_waiver" ? "This is a late cancellation in peak time. You manage bookings, so it costs nothing, but we ask you for a reason." : undefined;
    const when = `${isToday(day) ? "Today" : isTomorrow(day) ? "Tomorrow" : format(day, "EEE d MMM")}, ${String(bd.start_time || "").slice(0, 5)}`;
    return (
      <MemberBookingDetails key={bd.id} close={() => { setBookingDetails(null); setConfirmManualLights(null); }}
        title={details.canEnd ? "You’re playing now" : when}
        court={getCourtName(bd.court_id)} until={String(bd.end_time || "").slice(0, 5)}
        who={closed ? `Closed${reason ? `: ${reason}` : ""}` : bd.champ_title || label.event || (own ? (other ? `You and ${other}` : "You, no partner yet") : [first, second].filter(Boolean).join(" and ") || "Booked")}
        about={[
          !closed && ({ event: "Club event", tournament: "Tournament game", league: "League game", ladder: "Ladder game", friendly: "Friendly game" } as Record<string, string>)[kind],
          bd.champ_context,
          bd.champ_title && [first, second].filter(Boolean).join(" and "),
          bookedBy ? `Booked by ${bookedBy}${made ? ` on ${made}` : ""}` : made && `Added on ${made}`,
        ].filter(Boolean)}
        warning={bd.gobook_sync_status === "pending" ? `${GOBOOK_NOT_SYNCED_LABEL}. We are trying again automatically.`
          : bd.gobook_sync_status === "failed" ? `${GOBOOK_NOT_SYNCED_LABEL}${bd.gobook_sync_error ? `: ${bd.gobook_sync_error}` : "."}` : undefined}
        partner={details.partner ? {
          word: details.partner.word, has: details.partner.hasPartner, players: details.partner.candidates as any[], busy: savingPartner,
          save: (id) => {
            const p = id && (details.partner!.candidates as any[]).find((c) => c.id === id);
            void saveGobookPartner(bd.id, p ? { memberId: p.memberId, userId: p.userId, name: p.name, rank: p.rank } : null, details.partner!.word);
          },
        } : undefined}
        champs={details.canUnlinkChamp || details.canLinkChamp ? {
          matches: myOpenChampMatches.map((m: any) => ({ id: m.id, name: `${m.player_a?.name || m.placeholder_a || "TBD"} vs ${m.player_b?.name || m.placeholder_b || "TBD"}` })),
          link: linkChampMatch, unlink: details.canUnlinkChamp ? unlinkChampMatch : undefined,
        } : undefined}
        watch={details.canWatch ? { mine: !!details.watch?.mine, others: (details.watch?.waiting ?? 0) - (details.watch?.mine ? 1 : 0), busy: slotWatchBusy, set: (on) => setSlotWatch(bd, on) } : undefined}
        split={own && bd.opponent_member_id && !closed ? <BookingLightShare bookingId={String(bd.id)} booker={bd.club_member_id === activeMember?.id} viewing={isViewingAs && activeMember?.user_id !== user?.id} money={money} /> : undefined}
        lights={details.lights ? {
          text: `On for ${details.lights.elapsedMin} min, ${money(details.lights.currentCost)} so far. ${money(details.lights.feePerHour)} an hour, charged when they go off.`, busy: terminatingSession,
          end: details.canEnd ? undefined : () => setConfirmEndSession(details.lights!.session.id), transfer: () => setTransferDialog({ sessionId: details.lights!.session.id, currentCourtId: bd.court_id }),
        } : undefined}
        adminLights={manualLightsBookingId && !details.lights && (bookingLightSession || !details.isPast) ? {
          on: !!bookingLightSession, asking: !!confirmManualLights, busy: manualLightsBusy,
          ask: (asking) => setConfirmManualLights(asking ? (bookingLightSession ? "off" : "on") : null), turn: () => handleManualLights(confirmManualLights!),
          text: confirmManualLights === "off" ? "Switch the lights off now? The time used so far is charged to the account that pays for this session."
            : confirmManualLights === "on" ? <>Switch the lights on now? <strong>Your own member account</strong> is charged {money(Number(lightFeePerHour) || 0)} per hour from now until the lights are switched off or the booking ends.</>
            : bookingLightSession ? `On since ${format(new Date((bookingLightSession as any).started_at), "HH:mm")}${(bookingLightSession as any).manual_by_member_id ? ", switched on by an administrator" : ""}.`
            : "The lights are off. Switching them on charges your own member account.",
        } : undefined}
        result={details.canEnterResult ? enterResult : undefined} share={details.isBooker ? shareBooking : undefined}
        move={mayChange && details.canMove && (!permission || permission.allowed) ? startMove : undefined}
        endGame={details.canEnd ? () => setEndingGame(String(bd.id)) : undefined}
        cannotCancel={mayChange && permission && !permission.canClearLocally ? permission.reason : noCancel}
        cancel={!mayChange || noCancel ? undefined
          : !permission ? { label: "Cancel booking", busy: cancelBooking.isPending, run: cancelHere, checking: lateCancelLoading, note: lateNote,
            penalty: lateCancel?.action === "allow_with_fee" && lateCancel.fee > 0 ? money(lateCancel.fee) : undefined }
          : permission.canClearLocally ? { label: "Clear in SquashHub", busy: cancellingGobook, run: clearGobookLocally, note: "GoBook does not allow a cancel this close to the start. This opens the court here only: GoBook will still show the booking." }
          : permission.reason ? undefined : { label: "Cancel booking", busy: cancellingGobook || syncingGobook, run: cancelOnGobook, note: "It is cancelled on GoBook too. That can take a few seconds." }}
      />
    );
  })();

  const endGame = details?.canEnd && endingGame === String((bookingDetails as any).id) && (() => {
    const bd: any = bookingDetails, label = bookingGridLabel(bd);
    const other = details.isBooker ? label.opponent : label.player;
    return <EndGameSheet bookingId={endingGame} about={`Today, ${String(bd.start_time).slice(0, 5)}, ${getCourtName(bd.court_id)}`} players={other ? `you or ${other}` : "you"}
      close={() => setEndingGame(null)} ended={() => setBookingDetails(null)} />;
  })();

  return (
    <div className={tap ? "contents" : cn("bottom-nav-safe", memberPilot && "member-pilot-bookings")}>
      {!tap && <>
      {memberPilot && <PageHeader title={myClub?.name || "SquashHub"} oneRow={isMobile ? "phone" : "top-bar"} titleAction={isPendingApplicant === false && <DashboardDeviceControls menu />} />}
      {memberPilot && (
        <MemberCourtsTop {...courtsDayProps} onDay={setSelectedDate} daysAhead={bookingDaysAhead(rulesClub)} canGoOn={canGoOn}
          times={dynamicTimeSlots} slotMinutes={slotMinutes} loading={isLoading} onRetry={dayFailed ? () => { void refetchBookings(); void refetchCourts(); } : undefined} bookable={!champsOnly && !(usesExternalBooking && externalProvider !== "gobook")}
          notice={bookingClubId && <MemberHomeNotices key={activeMember?.id} memberId={activeMember?.id ?? null}><PlayingCardPlace /><ClubControlNotice clubId={bookingClubId} notice="courts" /></MemberHomeNotices>}
          champsDays={isSuperAdmin ? [] : champsHoldDates} actions={(isFullAdmin || canOpsBook) && <div className="member-pilot-day-actions">{adminActions}</div>}
          picker={(isMemberAdmin || isSuperAdmin) && <DateChips pickerOnly selectedDate={selectedDate} onSelect={setSelectedDate} isAdmin={isMemberAdmin} isSuperAdmin={isSuperAdmin} daysAhead={bookingDaysAhead(rulesClub)} />} />
      )}
      {!tap && (allCourtBookings as any[]).some((b) => !b.is_champ && String(b.external_id ?? "").includes(":player-block:")) && <p className="mx-4 my-2 rounded border border-border bg-muted/40 p-2 text-sm">Free tournament slots have no light fee. Tap one to book your tournament match. Other available times use the club’s normal booking and light fees.</p>}
      <MemberSuspensionBanner />
      {!memberPilot && bookingClubId && <div className="px-4 pt-2"><ClubControlNotice clubId={bookingClubId} editable={false} /></div>}
      {/* Header */}
      {!memberPilot && <div className="px-4 pt-[max(1rem,env(safe-area-inset-top,1rem))] pb-2">
        <Button
          variant="outline"
          size="sm"
          className="mb-2 h-8 px-3 text-xs"
          onClick={() => navigate("/dashboard")}
        >
          <ChevronLeft className="w-3.5 h-3.5 mr-0.5" />
          Back
        </Button>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold font-heading tracking-tight">Courts</h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              {getDateLabel(selectedDate)} · {format(selectedDate, "d MMM")}
            </p>
            <p className="text-[10px] text-primary mt-1 flex items-center gap-1">
              {selectedDate < new Date(new Date().setHours(0,0,0,0))
                ? <>History — past bookings can't be changed here</>
                : <><CalendarIcon className="w-3 h-3" /> Tap an open slot below to book a court</>}
            </p>
            {selectedDate >= new Date(new Date().setHours(0,0,0,0)) && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span tabIndex={0} className="mt-1 flex items-start gap-1 text-[10px] text-primary cursor-help">
                    <Mail className="mt-0.5 h-3 w-3 shrink-0" />
                    Tap a booked slot to get an email if it opens up
                  </span>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="max-w-[260px] text-xs">
                  Select someone else's future booking, then choose “Yes, email me when it opens”. Everyone waiting is emailed together; the first to book gets the slot. An amber envelope shows you have requested a notice.
                </TooltipContent>
              </Tooltip>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {!isToday(selectedDate) && (
              <Button
                variant="secondary"
                size="sm"
                className="h-8 px-3 text-xs"
                onClick={() => setSelectedDate(new Date())}
              >
                Today
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-full"
              onClick={() => setSelectedDate(subDays(selectedDate, 1))}
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-full"
              disabled={!canGoOn}
              onClick={() => setSelectedDate(addDays(selectedDate, 1))}
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </div>}

      {/* External provider selected but setup incomplete — warn members, keep booking usable */}
      {externalSetupIncomplete && (
        <div className="px-4 mt-3">
          <Card className="border-amber-500/50 bg-amber-500/10">
            <CardContent className="p-3 flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold">
                  {externalLabel} setup isn't complete yet
                </p>
                <p className="text-[12px] text-muted-foreground mt-1 leading-relaxed">
                  Your club takes court bookings on {externalLabel}, so please book there — the link isn't set up here yet. Any slots shown below may not reflect {externalLabel}. Your club admin has been asked to finish the connection.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* GoBook API mode: no separate calendar — the core grid below IS the
          calendar. GoBook occupancy is mirrored into it, including booker names. */}
      {gobookApiMode && externalProvider === "gobook" && (
        <div className="px-4 mt-3">
          <Card className="border-emerald-500/40 bg-emerald-500/10">
            <CardContent className="p-3 flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/20 flex items-center justify-center shrink-0">
                {syncingGobook ? (
                  <Loader2 className="w-5 h-5 animate-spin text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Check className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold">GoBook courts are live in this grid</p>
                <p className="text-[12px] text-muted-foreground mt-1 leading-relaxed">
                  Bookings made on GoBook show below with the booker's name, and booking here
                  reserves the slot on GoBook too. No GoBook login needed.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" disabled={syncingGobook} onClick={() => syncGobookApiDay(dateStr, { notify: true })}>
                    {syncingGobook ? "Refreshing…" : "Refresh from GoBook"}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}


      {usesExternalBooking && !gobookApiMode && externalProvider === "gobook" && (
        <div className="px-4 mt-3">
          <Card className={hasGobookCreds ? "border-emerald-500/40 bg-emerald-500/10" : "border-amber-500/40 bg-amber-500/10"}>
            <CardContent className="p-3 flex items-start gap-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${hasGobookCreds ? "bg-emerald-500/20" : "bg-amber-500/20"}`}>
                {gobookCredInfoLoading ? (
                  <Loader2 className="w-5 h-5 animate-spin text-amber-600 dark:text-amber-400" />
                ) : hasGobookCreds ? (
                  <Check className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold">
                  {gobookCredInfoLoading
                    ? "Checking your GoBook connection…"
                    : hasGobookCreds
                    ? "Two-way sync with GoBook is active"
                    : "Connect your GoBook account to enable two-way sync"}
                </p>
                <p className="text-[12px] text-muted-foreground mt-1 leading-relaxed">
                  {gobookCredInfoLoading
                    ? "Please wait while SquashHub checks your saved GoBook login."
                    : hasGobookCreds
                    ? "Book courts here and we'll push them to GoBook under your account. Bookings made on GoBook also appear in the grid below."
                    : "Go to Profile → GoBook and enter your GoBook login. Until then, bookings made here won't be pushed to GoBook."}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {!gobookCredInfoLoading && !hasGobookCreds && (
                    <Button size="sm" onClick={() => navigate("/profile")}>
                      Add GoBook details
                    </Button>
                  )}
                  {hasGobookCreds && (isMemberAdmin || isSuperAdmin) && (
                    <Button
                      size="sm"
                      disabled={syncingGobook || ((myClub as any)?.booking_slot_minutes ?? 60) !== 60}
                      onClick={handleSyncGobook}
                      title={((myClub as any)?.booking_slot_minutes ?? 60) !== 60 ? "GoBook requires hourly slots" : undefined}
                    >
                      {syncingGobook ? "Syncing…" : "Sync GoBook now"}
                    </Button>
                  )}

                  {externalUrl && (
                    <Button size="sm" variant="outline" onClick={() => openExternalUrl(externalUrl)}>
                      Open GoBook
                    </Button>
                  )}
                  {hasGobookCreds && isSuperAdmin && activeMember?.id && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        const t = toast.loading("Fetching GoBook /MyBookings…");
                        try {
                          const { data, error } = await supabase.functions.invoke("gobook-book", {
                            body: { action: "debug_my_bookings", club_member_id: activeMember.id },
                          });
                          toast.dismiss(t);
                          if (error || (data as any)?.error) {
                            throw new Error((data as any)?.error || error?.message || "Debug failed");
                          }
                          console.log("[gobook debug_my_bookings]", data);
                          const probes = (data as any)?.probes || [];
                          const ok = probes.find((p: any) => p.status === 200);
                          toast.success(`Got ${probes.length} probes — see console (${ok ? ok.path + " 200" : "no 200"})`);
                        } catch (e: any) {
                          toast.dismiss(t);
                          toast.error(e?.message || "Debug failed");
                        }
                      }}
                    >
                      Debug GoBook
                    </Button>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* GoBook credentials invalid — last sync attempt failed for this member */}
      {usesExternalBooking && !gobookApiMode && externalProvider === "gobook" && gobookCredsInvalid && (
        <div className="px-4 mt-2">
          <Card className="border-destructive/50 bg-destructive/10">
            <CardContent className="p-3 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-destructive shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-destructive">
                  Your saved GoBook login is no longer valid
                </p>
                <p className="text-[12px] text-muted-foreground mt-1 leading-relaxed">
                  The last sync attempt with your GoBook credentials failed. Bookings in
                  the grid may be out of date until you re-enter your password under
                  Profile → GoBook. No GoBook bookings will be cancelled while the
                  login is invalid.
                </p>
                <div className="mt-2">
                  <Button size="sm" variant="destructive" onClick={() => navigate("/profile")}>
                    Fix GoBook login
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {usesExternalBooking && !gobookApiMode && externalProvider === "gobook" && gobookCaptchaBlocked && (
        <div className="px-4 mt-2">
          <Card className="border-amber-500/50 bg-amber-500/10">
            <CardContent className="p-3 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-amber-700">
                  GoBook sync is blocked by a captcha
                </p>
                <p className="text-[12px] text-muted-foreground mt-1 leading-relaxed">
                  gobook.co.za has added an "I'm not a robot" check to its login page,
                  so SquashHub can no longer sign in on your behalf. Your GoBook
                  username and password are still correct — re-entering them will not
                  help. Book directly on gobook.co.za until GoBook allows SquashHub
                  through.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      )}


      {/* Move-booking banner */}
      {moveSource && (
        <div id="moving-booking" className="px-4 mt-3 scroll-mt-24">
          <Card className="border-primary/50 bg-primary/10">
            <CardContent className="p-3 flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary/20 flex items-center justify-center shrink-0">
                <ArrowRightLeft className="w-5 h-5 text-primary" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold">
                  {movingNow() ? "Moving a game that is on: choose another court in the same time" : "Moving booking — pick a new empty slot below"}
                </p>
                <p className="text-[12px] text-muted-foreground mt-1 leading-relaxed">
                  {`From ${getCourtName((moveSource as any).court_id) || "court"} · ${String((moveSource as any).date)} ${String((moveSource as any).start_time || "").slice(0,5)}`}
                  {(moveSource as any).source === "gobook" ? " (GoBook)" : ""}.
                  {" "}We'll create the new booking, then cancel the original automatically.
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={() => setMoveSource(null)}>Cancel move</Button>
            </CardContent>
          </Card>
        </div>
      )}




      {/* Other external providers (non-GoBook) — still read-only deep-link */}
      {usesExternalBooking && externalProvider !== "gobook" && (
        <div className="px-4 mt-3">
          <Card className="border-amber-500/40 bg-amber-500/10">
            <CardContent className="p-3 flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold">
                  {(myClub as any)?.name || "Your club"} uses {externalLabel} for court bookings
                </p>
                <p className="text-[12px] text-muted-foreground mt-1 leading-relaxed">
                  All bookings must be made on{" "}
                  <span className="font-medium text-foreground">{externalLabel}</span> using your existing credentials. Bookings made there will not appear on the schedule below.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => openExternalUrl(externalUrl!)}>
                    Open {externalLabel}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Pending applicant: courts are hidden until the club approves them */}
      {isPendingApplicant && (
        <div className="px-4 mt-3">
          <Card className="border-amber-500/40 bg-amber-500/10">
            <CardContent className="p-3 flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 flex items-center justify-center shrink-0">
                <Info className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold">Court bookings open once your membership is approved</p>
                <p className="text-[12px] text-muted-foreground mt-1 leading-relaxed">
                  Your application to {(myClub as any)?.name || "the club"} is still waiting for approval.
                  Pay your joining and membership fees under Account, then the club will approve you and
                  you can book courts here.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* No courts configured yet: only once the list has arrived, not while it is on its way */}
      {!isPendingApplicant && !bookingProviderActive && courtsData?.length === 0 && (
        <div className="px-4 mt-3">
          <Card className="border-amber-500/40 bg-amber-500/10">
            <CardContent className="p-3 flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 flex items-center justify-center shrink-0">
                <Info className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold">Court bookings aren't activated yet</p>
                <p className="text-[12px] text-muted-foreground mt-1 leading-relaxed">
                  {(myClub as any)?.name || "Your club"} hasn't set up courts in the app yet. This usually
                  means the club either uses an{" "}
                  <span className="font-medium text-foreground">external booking system</span> (like
                  Court Manager or GoBook), or the{" "}
                  <span className="font-medium text-foreground">smart lighting / court integration</span>{" "}
                  hasn't been switched on. Please book your court through your club's usual channel for now —
                  ask a club admin if you're not sure where to book.
                </p>
                <div className="mt-2 rounded-md border border-primary/30 bg-primary/5 p-2.5 text-[12px] leading-relaxed">
                  <p className="font-semibold text-foreground">💡 Imagine booking a court and the lights switching on by themselves</p>
                  <p className="text-muted-foreground mt-0.5">
                    With smart <span className="font-medium text-foreground">Shelly Wi-Fi and Bluetooth devices</span>, clubs
                    bring court bookings, lights and access control together in one place — lights turn on only for booked
                    games, switch off automatically, and members pay as they play. It's the simplest way for a club to move to
                    new technology. Ask your committee to chat to SquashHub about switching on smart courts.
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}


      <GoBookBalance clubId={myClub?.id} memberId={activeMember?.id} />

      {/* Date chips */}
      {!memberPilot && !isLoading && (
        <div className="px-4 mt-2 flex items-center justify-between gap-2 flex-wrap">
          <div className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-card/80 backdrop-blur-sm px-3 py-1 text-xs">
            <CalendarCheck className="w-3.5 h-3.5 text-primary" />
            <span className="font-semibold tabular-nums">{dayBookingsCount}</span>
            <span className="text-muted-foreground">bookings</span>
          </div>
          {adminActions}
        </div>
      )}
      {!memberPilot && <DateChips selectedDate={selectedDate} onSelect={setSelectedDate} isAdmin={isMemberAdmin} isSuperAdmin={isSuperAdmin} daysAhead={bookingDaysAhead(rulesClub)} />}
      {isFullAdmin && myClub?.id && (
        <BulkLeagueBookingsDialog open={bulkLeagueOpen} onOpenChange={setBulkLeagueOpen} clubId={myClub.id} />
      )}
      {canOpsBook && myClub?.id && (
        <OpsBookingDialog
          open={opsDialogOpen}
          onOpenChange={setOpsDialogOpen}
          clubId={myClub.id}
          courts={(courtsData || []) as any}
          defaultDate={selectedDate}
        />
      )}

      {/* Court availability stats */}

      {/* Time Grid */}
      {!memberPilot && <div className="sticky top-0 z-10 bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/70 border-y border-border/50 pt-[env(safe-area-inset-top)]">
        {/* Selected date headline */}
        <div className="px-4 pt-3 pb-1 text-center">
          <h2 className="text-base font-bold font-heading uppercase tracking-wide text-foreground">
            {format(selectedDate, "EEEE d MMMM yyyy")}
          </h2>
          <p className="text-[11px] text-muted-foreground mt-1 flex items-center justify-center gap-1">
            <CalendarIcon className="w-3 h-3" />
            Tap a time slot to make a booking
          </p>
        </div>

        <div className="px-4 py-1.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Clock className="w-3.5 h-3.5 text-muted-foreground" />
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Schedule</span>
            </div>
            <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-primary/70" /> You
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-muted-foreground/50" /> Booked
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full border border-border/70 bg-background" /> Open
              </span>
            </div>
          </div>
        </div>

        <div ref={headerScrollRef} className="overflow-x-auto pb-2" onScroll={syncGridScroll}>
          <div
            className="gap-x-1.5 px-4"
            style={{ display: "grid", gridTemplateColumns: courtGridTemplate, minWidth: courtGridMinWidth }}
          >
            <div className="sticky left-0 z-10 bg-background flex flex-col items-center justify-center">
              <span className="text-[11px] font-bold text-foreground">{format(selectedDate, "EEE")}</span>
              <span className="text-[10px] text-muted-foreground">{format(selectedDate, "d MMM")}</span>
            </div>
            {courts.map((c: number) => (
              <div key={c} className="text-center text-[10px] font-bold text-muted-foreground uppercase tracking-widest truncate px-1">
                {getCourtName(c)}
              </div>
            ))}
          </div>
        </div>
      </div>}

      {isLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </div>
      ) : memberPilot && dayFailed ? null : memberPilot ? (
        <MemberCourtsGrid {...courtsDayProps} courtDays={movingNow() ? courtDays.map((c) => ({ ...c, free: c.free.filter((f) => canMoveTo(f.time)) })) : courtDays} userId={user?.id} rows={gridLayout.rows} slotMinutes={slotMinutes} watches={slotWatches} describe={describeBooking} />
      ) : (
        <motion.div
          ref={rowsScrollRef}
          className="overflow-x-auto space-y-[3px] mb-20"
          onScroll={syncGridScroll}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.3 }}
        >
          <div className="px-4" style={{ minWidth: courtGridMinWidth }}>
          {gridLayout.rows.map((time, idx) => {
            const isHour = time.endsWith(":00");
            // For 40-min clubs, slots don't align to the hour, so label every
            // row and skip the hourly separator rule to avoid drift.
            const showTimeLabel = slotMinutes === 40 || slotMinutes === 45 || !dynamicTimeSlots.includes(time) ? true : isHour;
            const showHourSeparator = slotMinutes !== 40 && isHour && idx !== 0;
            return (
              <div
                key={time}
                className={cn(
                  "gap-x-1.5",
                  showHourSeparator && "pt-1.5 mt-1.5 border-t border-border/40"
                )}
                style={{ display: "grid", gridTemplateColumns: courtGridTemplate }}
              >
                <div className={cn(
                  "sticky left-0 z-10 bg-background text-[10px] flex items-center justify-end pr-1.5 font-medium tabular-nums",
                  showTimeLabel ? "text-foreground/70" : "text-muted-foreground/40"
                )}>
                  {showTimeLabel ? formatTimeDisplay(time) : ""}
                </div>
                {courts.map((courtId) => {
                  const cellMinutes = gridLayout.cell(courtId, time);
                  if (cellMinutes == null) return <div key={courtId} className="min-w-0" aria-hidden="true" />;
                  const isChampCell = cellMinutes !== slotMinutes;
                  const isHoldRow = (x: any) => !x.is_champ && /^\s*club\s+championship/i.test(String(x.external_booker_name || x.guest_name || ""));
                  let rowBookings = bookingsForGridRow(allCourtBookings, courtId, time, cellMinutes);
                  // In a championship cell a game takes precedence over the evening's hold rows.
                  if (isChampCell && rowBookings.some((x: any) => !isHoldRow(x))) rowBookings = rowBookings.filter((x: any) => !isHoldRow(x));
                  else if (isChampCell && rowBookings.length > 1) rowBookings = rowBookings.slice(0, 1);
                  return (
                    <div key={courtId} className="min-w-0 space-y-0.5">
                    {(rowBookings.length ? rowBookings : [undefined]).map((booking) => {
                  const { isEvent: isEventBooking, event: eventLabel, player: a, opponent: b } = bookingGridLabel(booking);
                  // Tournament match bookings show the competitors; the
                  // competition name/division moves to secondary text.
                  const champFull = (booking as any)?.champ_title as string | undefined;
                  const champContext = (booking as any)?.champ_context as string | undefined;
                  const activityKind = bookingActivityKind((booking || {}) as any);
                  const eventSettings = eventSettingsForBooking((booking || {}) as any, bookingEventSettings as any[]);
                  const lightFeePayer = bookingLightFeePayer((booking || {}) as any, eventSettings);

                  const isMine = booking && ((booking as any).user_id === user?.id || (booking as any).opponent_id === user?.id);
                  const isBlocked = !!(booking as any)?.is_blocked;
                  const blockReason = (booking as any)?.block_reason ? String((booking as any).block_reason) : "";

                  // A slot is considered "past" only once it has fully ended — so the
                  // currently-running slot (e.g. 08:00 at 08:05) is still bookable for
                  // walk-ups who didn't pre-book.
                  const slotDateTime = new Date(`${dateStr}T${time}:00`);
                  const slotEndDateTime = new Date(slotDateTime.getTime() + cellMinutes * 60000);
                  const isPastSlot = slotEndDateTime <= new Date();
                  // A booking that covers several rows repeats its names on every
                  // row it covers (owner rule) — never a "continued" marker.
                  const isPeak = isPeakSlot(selectedDate, time, myClub);
                  const slotWatch = booking && !isBlocked ? watchForBooking(slotWatches, booking) : null;
                  const slotWatchable = !!booking && !isChampsReservation(booking as any)
                    && canWatchSlot({ booking, dateStr, userId: user?.id, memberId: activeMember?.id });

                  return (
                    <Tooltip key={booking?.id ?? "available"}>
                      <TooltipTrigger asChild>
                        <motion.div
                          whileTap={isPastSlot && !booking ? undefined : { scale: 0.97 }}
                          data-testid={!booking && !isPastSlot ? `booking-open-slot-${courtId}-${time}` : undefined}
                          className={cn(
                            "relative h-10 min-w-0 overflow-hidden rounded-lg flex items-center justify-center text-xs transition-all border",
                            isPastSlot && !booking
                              ? "bg-muted/40 border-border/30 cursor-not-allowed opacity-50"
                              : booking
                                ? isMine
                                  ? "bg-primary/20 border-primary/60 hover:bg-primary/30 text-primary-foreground cursor-pointer shadow-sm shadow-primary/20"
                                  : "bg-card/80 border-border/50 hover:bg-card hover:border-border cursor-pointer"
                                : "border-emerald-500/30 bg-emerald-500/[0.06] hover:bg-emerald-500/15 hover:border-emerald-400/60 text-emerald-200/90 cursor-pointer",
                            // Saved here but not (yet) on GoBook.
                            (booking as any)?.gobook_sync_status === "pending" && "ring-2 ring-amber-500",
                            (booking as any)?.gobook_sync_status === "failed" && "ring-2 ring-destructive"
                          )}
                          onClick={() => {
                            if (isPastSlot && !booking) return;
                            openSlot(courtId, time, booking);
                          }}
                        >
                          {isPeak && <PeakTimeIndicator />}
                          {slotWatch || slotWatchable ? (
                            <span
                              className={cn(
                                "pointer-events-none absolute right-1 top-1 z-10 flex h-4 min-w-4 items-center justify-center gap-0.5 rounded border px-0.5 text-[9px] font-semibold leading-none",
                                slotWatch?.mine
                                  ? "border-amber-500/60 bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                                  : "border-border bg-background text-foreground/80"
                              )}
                              aria-label={slotWatch?.mine
                                ? "You will be emailed when this slot opens"
                                : slotWatch
                                  ? `${slotWatch.waiting} waiting for this slot`
                                  : "Tap this booking to request an email when the slot opens"}
                            >
                              <Mail className="w-3 h-3" />
                              {slotWatch && slotWatch.waiting > 1 ? slotWatch.waiting : null}
                            </span>
                          ) : null}
                          {booking ? (
                            <div className={cn("px-1.5 w-full min-w-0 text-center leading-tight", (slotWatch || slotWatchable) && "pr-7")}>
                              <p className={cn(
                                "font-semibold",
                                !isBlocked && !isEventBooking
                                  ? "text-[length:11px] leading-tight whitespace-normal break-words"
                                  : "text-[11px] truncate",
                                isBlocked
                                  ? "text-destructive"
                                  : isMine
                                    ? "text-primary"
                                    : "text-foreground/70"
                              )}>
                                {isBlocked ? (blockReason || "Blocked") : isEventBooking ? eventLabel : (a || "Booked")}
                                {!isBlocked && !isEventBooking && b ? <span className="font-normal text-muted-foreground"> v </span> : ""}
                                {!isBlocked && !isEventBooking && b ? b : ""}
                              </p>
                              {!isBlocked && champContext ? (
                                <p className="text-[9px] text-muted-foreground truncate">{champContext}</p>
                              ) : null}
                            </div>
                          ) : isPastSlot ? (
                            <span className="text-muted-foreground/20 text-[10px]">—</span>
                          ) : (
                            <span className="text-[10px] text-muted-foreground/30">·</span>
                          )}
                        </motion.div>
                      </TooltipTrigger>
                      {booking && !isBlocked && (
                        <TooltipContent side="top" className="max-w-[220px] text-xs space-y-1 p-2.5">
                          <p className="font-semibold">{champFull || (isEventBooking ? eventLabel : `${(booking as any).player_name || "Unknown"}${b ? ` vs ${b}` : ""}`)}</p>
                          {champContext ? <p className="text-muted-foreground">{champContext}</p> : null}

                          <p className="text-muted-foreground">{String((booking as any).start_time || "").slice(0, 5)} – {String((booking as any).end_time || "").slice(0, 5)}</p>
                          <div className="flex items-center gap-1.5 text-muted-foreground">
                            {(booking as any).lights_requested ? (
                              <><Zap className="w-3 h-3 text-amber-500" /> Auto Lights On</>
                            ) : (
                              <><ZapOff className="w-3 h-3" /> Lights Manual On</>
                            )}
                          </div>
                          {(booking as any).lights_requested && (
                            <p className="text-muted-foreground">Light fee: {lightFeePayerText(lightFeePayer)}</p>
                          )}
                          {activityKind === "event" && (
                            <p className="flex items-center gap-1.5 text-muted-foreground"><CalendarCheck className="w-3 h-3" /> Event</p>
                          )}
                          {activityKind === "tournament" && (
                            <p className="flex items-center gap-1.5 text-muted-foreground"><Swords className="w-3 h-3" /> Tournament match</p>
                          )}
                          {activityKind === "league" && (
                            <p className="flex items-center gap-1.5 text-muted-foreground"><Swords className="w-3 h-3" /> League match</p>
                          )}
                          {activityKind === "ladder" && (
                            <p className="text-muted-foreground">⚔️ Ladder match</p>
                          )}
                          {activityKind === "friendly" && b && (
                            <p className="text-muted-foreground">🤝 Friendly</p>
                          )}
                          {slotWatch ? (
                            <p className="flex items-center gap-1.5 text-muted-foreground">
                              <Mail className="w-3 h-3" />
                              {slotWatch.mine
                                ? (slotWatch.waiting > 1 ? `You and ${slotWatch.waiting - 1} other${slotWatch.waiting > 2 ? "s" : ""} are waiting for this slot` : "You will be emailed if this slot opens")
                                : `${slotWatch.waiting} player${slotWatch.waiting > 1 ? "s are" : " is"} waiting for this slot`}
                            </p>
                          ) : null}
                          {slotWatchable && !slotWatch?.mine ? (
                            <p className="text-primary">Want this slot? Tap it to be emailed if it opens up.</p>
                          ) : null}
                        </TooltipContent>
                      )}
                    </Tooltip>
                  );
                    })}
                    </div>
                  );
                })}
              </div>
            );
          })}
          </div>
        </motion.div>
      )}
      </>}

      {memberPilot && !endGame && memberDetails}
      {endGame}

      {/* Booking Details Dialog */}
      <Dialog open={!memberPilot && !!bookingDetails && !endGame} onOpenChange={() => { setBookingDetails(null); setConfirmManualLights(null); }}>
        <DialogContent className="max-w-sm max-h-[92dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-heading">Booking Details</DialogTitle>
            <DialogDescription className="sr-only">Court booking details, players, time, and light session information.</DialogDescription>
          </DialogHeader>
          {bookingDetails && (
            <div className="space-y-3 py-2">
              {details?.canLinkChamp ? (
                <div className="rounded-xl border border-primary/20 p-3 space-y-2">
                  <p className="text-xs font-semibold">Is this your Club Champs match?</p>
                  <p className="text-[11px] text-muted-foreground">Linking only labels it on the court grid and fixture. Payment stays as booked; your play-by deadline is unchanged.</p>
                  {myOpenChampMatches.map((m: any) => (
                    <Button key={m.id} size="sm" variant="outline" className="w-full justify-start h-auto py-1.5 text-xs"
                      onClick={() => linkChampMatch(m.id)}>
                      Link: {m.player_a?.name || m.placeholder_a || "TBD"} vs {m.player_b?.name || m.placeholder_b || "TBD"}
                    </Button>
                  ))}
                </div>
              ) : null}
              {details?.canUnlinkChamp ? (
                <Button size="sm" variant="ghost" className="h-7 text-[11px]"
                  onClick={unlinkChampMatch}>
                  Unlink from Club Champs
                </Button>
              ) : null}
              {(() => {
                const w = details?.watch;
                if (!details?.canWatch) return null;
                return (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 space-y-2" data-testid="slot-watch-prompt">
                    <p className="text-xs font-semibold flex items-center gap-1.5">
                      <Mail className="w-3.5 h-3.5" />
                      {w?.mine ? "You will be emailed if this slot opens up" : "Want a notice when this slot opens up?"}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {w?.mine
                        ? "If this booking is cancelled, we email you straight away. Everyone waiting is told together, and the first to book gets the slot."
                        : "If this booking is cancelled, we email you straight away. Everyone waiting is told together, and the first to book gets the slot."}
                      {w && w.waiting > (w.mine ? 1 : 0) ? ` ${w.mine ? w.waiting - 1 : w.waiting} other player${(w.mine ? w.waiting - 1 : w.waiting) > 1 ? "s are" : " is"} waiting too.` : ""}
                    </p>
                    <Button size="sm" variant={w?.mine ? "outline" : "default"} className="w-full h-8 text-xs" disabled={slotWatchBusy}
                      onClick={() => setSlotWatch(bookingDetails, !w?.mine)}>
                      {w?.mine ? "Stop — don't email me" : "Yes, email me when it opens"}
                    </Button>
                  </div>
                );
              })()}
              {(bookingDetails as any).champ_title ? (
                <div className="rounded-xl border border-primary/20 bg-primary/5 p-3">
                  <p className="text-sm font-semibold">{(bookingDetails as any).champ_title}</p>
                  {(bookingDetails as any).champ_context ? (
                    <Badge variant="secondary" className="mt-1.5 text-[10px] bg-primary/15 text-primary border-0">
                      {(bookingDetails as any).champ_context}
                    </Badge>
                  ) : null}
                </div>
              ) : null}
              <div className="flex items-center gap-3 rounded-xl bg-primary/5 border border-primary/20 p-3">

                <div className="w-10 h-10 rounded-lg bg-primary/15 flex items-center justify-center">
                  <MapPin className="w-4 h-4 text-primary" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">
                    {getCourtName(bookingDetails.court_id)} · {format(selectedDate, "EEE d MMM yyyy")}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {String(bookingDetails.start_time || "").slice(0, 5)} - {String(bookingDetails.end_time || "").slice(0, 5)}
                  </p>
                </div>
                <Badge
                  variant="secondary"
                  className={cn(
                    "text-[10px]",
                    (bookingDetails as any).is_blocked
                      ? "bg-destructive/15 text-destructive border-0"
                      : bookingDetails.is_friendly
                      ? "bg-muted text-muted-foreground"
                      : "bg-primary/15 text-primary border-0"
                  )}
                >
                  {(bookingDetails as any).is_blocked
                    ? "Blocked"
                    : bookingDetailsActivityKind === "event"
                      ? "Event"
                      : bookingDetailsActivityKind === "tournament"
                        ? "Tournament"
                        : bookingDetailsActivityKind === "league"
                          ? "League"
                          : bookingDetails.is_friendly
                            ? "Friendly"
                            : "Ladder"}
                </Badge>
              </div>

              {(bookingDetails as any).is_blocked && (
                <Card className="p-3 border-destructive/20 bg-destructive/5">
                  <p className="text-sm font-semibold">Court blocked</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Reason: {String((bookingDetails as any).block_reason || "Maintenance")}
                  </p>
                </Card>
              )}

              <div className="rounded-xl border p-3 space-y-2.5">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground flex items-center gap-1.5">
                    {bookingDetailsActivityKind === "event" ? <CalendarCheck className="w-3.5 h-3.5" /> : <Users className="w-3.5 h-3.5" />}
                    {bookingDetailsActivityKind === "event" ? "Event" : (bookingDetails as any).booked_by_member_id ? "Player" : "Booked by"}
                  </span>
                  <span className="font-medium text-right">
                    {bookingDetails.player_name || "Unknown"}
                    {bookingDetailsActivityKind !== "event" && typeof bookingDetails.player_rank === "number" ? ` (#${bookingDetails.player_rank})` : ""}
                  </span>
                </div>
                {bookingDetailsActivityKind !== "event" && (bookingDetails as any).booked_by_member_id && (
                  <div className="flex items-center justify-between text-sm" data-testid="booked-for-by">
                    <span className="text-muted-foreground">Booked for them by</span>
                    <span className="font-medium">
                      {((availablePlayers || []) as any[]).find((p) => p.memberId === (bookingDetails as any).booked_by_member_id)?.name || "A committee member"}
                    </span>
                  </div>
                )}
                {bookingDetailsActivityKind !== "event" && !(bookingDetails as any).is_blocked && (
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground flex items-center gap-1.5">
                      <Swords className="w-3.5 h-3.5" /> Opponent
                    </span>
                    <span className="font-medium">
                      {bookingDetails.opponent_name || "Not selected"}
                      {typeof bookingDetails.opponent_rank === "number" ? ` (#${bookingDetails.opponent_rank})` : ""}
                    </span>
                  </div>
                )}
                {(bookingDetails as any).gobook_sync_status === "pending" && (
                  <p className="text-xs font-semibold text-amber-500">
                    {GOBOOK_NOT_SYNCED_LABEL}. We are trying again automatically.
                  </p>
                )}
                {(bookingDetails as any).gobook_sync_status === "failed" && (
                  <p className="text-xs font-semibold text-destructive">
                    {GOBOOK_NOT_SYNCED_LABEL}{(bookingDetails as any).gobook_sync_error ? `: ${(bookingDetails as any).gobook_sync_error}` : "."}
                  </p>
                )}
                {(() => {
                  const bd: any = bookingDetails;
                  if (!details?.partner) return null;
                  const { word, candidates, hasPartner } = details.partner;
                  return (
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1" data-testid={word === "opponent" ? "booking-opponent" : "gobook-partner"}>
                      {hasPartner && (
                        <Button variant="ghost" size="sm" disabled={savingPartner} onClick={() => saveGobookPartner(bd.id, null, word)}>
                          Remove {word}
                        </Button>
                      )}
                      <Popover open={partnerPickOpen} onOpenChange={setPartnerPickOpen}>
                        <PopoverTrigger asChild>
                          <Button variant="outline" size="sm" className="gap-1.5" disabled={savingPartner} aria-label={hasPartner ? `Change ${word}` : `Add ${word}`}>
                            <Users className="w-3.5 h-3.5" /> {savingPartner ? "Saving…" : hasPartner ? `Change ${word}` : `Add ${word}`}
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-[min(320px,calc(100vw-2.5rem))] max-h-[var(--radix-popover-content-available-height)] overflow-hidden p-0" align="end" collisionPadding={12}>
                          <Command
                            filter={(value, search) => {
                              const q = search.trim().toLowerCase();
                              if (!q) return 1;
                              const v = value.toLowerCase();
                              return q.split(/\s+/).every((w) => v.includes(w)) ? 1 : 0;
                            }}
                            className="h-auto max-h-[var(--radix-popover-content-available-height)] [&_[cmdk-input-wrapper]]:shrink-0 [&_[cmdk-item]]:py-2.5"
                          >
                            <CommandInput aria-label={`Search ${word}`} placeholder="Search by name or surname..." className="text-base" />
                            <CommandList className="min-h-0 flex-1 max-h-[min(55dvh,420px)] overscroll-contain [touch-action:pan-y] [-webkit-overflow-scrolling:touch]">
                              <CommandEmpty>No other players found.</CommandEmpty>
                              <CommandGroup>
                                {candidates.map((p: any) => (
                                  <CommandItem
                                    key={p.id}
                                    value={`${p.name} ${typeof p.rank === "number" ? `#${p.rank}` : ""}`}
                                    onSelect={() => saveGobookPartner(bd.id, { memberId: p.memberId, userId: p.userId, name: p.name, rank: p.rank }, word)}
                                  >
                                    <Check className={cn("mr-2 h-4 w-4", bd.opponent_member_id === p.memberId ? "opacity-100" : "opacity-0")} />
                                    {p.name} {typeof p.rank === "number" ? `(#${p.rank})` : "(Unranked)"}
                                  </CommandItem>
                                ))}
                              </CommandGroup>
                            </CommandList>
                          </Command>
                        </PopoverContent>
                      </Popover>
                    </div>
                  );
                })()}
              </div>

              {/* Active light session info */}
              {(() => {
                if (!details?.lights) return null;
                const { session: activeSession, elapsedMin, feePerHour, currentCost } = details.lights;
                return (
                  <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 space-y-2">
                    <div className="flex items-center gap-2">
                      <Zap className="w-4 h-4 text-amber-500" />
                      <span className="text-sm font-semibold">Lights Active</span>
                    </div>
                    <div className="text-xs text-muted-foreground space-y-0.5">
                      <p>Running for {elapsedMin} min · {money(currentCost)} so far</p>
                      <p>{money(feePerHour)}/hr — charged when session ends</p>
                    </div>
                    <div className="flex gap-2 pt-1">
                      {!details.canEnd && <Button
                        size="sm"
                        variant="destructive"
                        className="gap-1.5 flex-1"
                        disabled={terminatingSession}
                        onClick={() => setConfirmEndSession(activeSession.id)}
                      >
                        <ZapOff className="w-3.5 h-3.5" />
                        {terminatingSession ? "Ending..." : "End Session"}
                      </Button>}
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5 flex-1"
                        disabled={terminatingSession}
                        onClick={() => setTransferDialog({ sessionId: activeSession.id, currentCourtId: bookingDetails.court_id })}
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5" />
                        Transfer Court
                      </Button>
                    </div>
                  </div>
                );
              })()}

              {/* Admin manual lights */}
              {manualLightsBookingId && !details?.lights && (
                <div className="rounded-xl border p-3 space-y-2" data-testid="manual-lights">
                  <div className="flex items-center gap-2">
                    <Zap className="w-4 h-4 text-amber-500" />
                    <span className="text-sm font-semibold">Court lights (admin)</span>
                  </div>
                  {bookingLightSession ? (
                    <>
                      <p className="text-xs text-muted-foreground">
                        Lights are on since {new Date((bookingLightSession as any).started_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        {(bookingLightSession as any).manual_by_member_id ? " (switched on by an admin)." : "."}
                      </p>
                      {confirmManualLights === "off" ? (
                        <div className="space-y-2">
                          <p className="text-xs">Switch the lights off now? The time used so far is charged to the account that pays for this session.</p>
                          <div className="flex gap-2">
                            <Button size="sm" variant="destructive" className="flex-1" disabled={manualLightsBusy} onClick={() => handleManualLights("off")}>
                              {manualLightsBusy ? "Switching off..." : "Yes, switch off"}
                            </Button>
                            <Button size="sm" variant="outline" className="flex-1" disabled={manualLightsBusy} onClick={() => setConfirmManualLights(null)}>Cancel</Button>
                          </div>
                        </div>
                      ) : (
                        <Button size="sm" variant="destructive" className="w-full gap-1.5" onClick={() => setConfirmManualLights("off")}>
                          <ZapOff className="w-3.5 h-3.5" /> Switch off lights
                        </Button>
                      )}
                    </>
                  ) : confirmManualLights === "on" ? (
                    <div className="space-y-2">
                      <p className="text-xs">
                        Switch the lights on now? <strong>Your own member account</strong> is charged {money(Number(lightFeePerHour) || 0)} per hour from now until the lights are switched off or the booking ends.
                      </p>
                      <div className="flex gap-2">
                        <Button size="sm" className="flex-1" disabled={manualLightsBusy} onClick={() => handleManualLights("on")}>
                          {manualLightsBusy ? "Switching on..." : "Yes, switch on"}
                        </Button>
                        <Button size="sm" variant="outline" className="flex-1" disabled={manualLightsBusy} onClick={() => setConfirmManualLights(null)}>Cancel</Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <p className="text-xs text-muted-foreground">The lights are off. Switching them on charges your own member account.</p>
                      <Button size="sm" variant="outline" className="w-full gap-1.5" onClick={() => setConfirmManualLights("on")}>
                        <Zap className="w-3.5 h-3.5" /> Switch on lights
                      </Button>
                    </>
                  )}
                </div>
              )}

              {bookingDetails.created_at && (
                <p className="text-[10px] text-muted-foreground text-center">
                  Created {new Date(bookingDetails.created_at).toLocaleString()}
                </p>
              )}
            </div>
          )}
          <DialogFooter className="flex-col sm:flex-row gap-2">
            {details && (() => {
              const { isBooker, isGoBookBooking, canEnterResult, canEnd, mayChange } = details;
              return (
                <>
                  {canEnd && <Button variant="destructive" size="sm" onClick={() => setEndingGame(String((bookingDetails as any).id))}>End game</Button>}
                  {canEnterResult && (
                    <Button
                      size="sm"
                      className="gap-1.5"
                      onClick={enterResult}
                    >
                      <Swords className="w-3.5 h-3.5" /> Enter your result
                    </Button>
                  )}
                  {isBooker && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="gap-1.5"
                        onClick={shareBooking}
                      >
                        <Mail className="w-3.5 h-3.5" /> Share
                      </Button>
                  )}
                  {mayChange && details.canMove && (() => {
                    const bd: any = bookingDetails;
                    if (isGoBookBooking && !gobookRowPermission(bd).allowed) return null;
                    return (
                      <Button
                        variant="outline"
                        size="sm"
                        className="gap-1.5"
                        onClick={startMove}
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5" /> Move
                      </Button>
                    );
                  })()}
                  {mayChange && (
                    <>
                      {isGoBookBooking ? (() => {
                        const bd: any = bookingDetails;
                        const permission = gobookRowPermission(bd);
                        const disabledReason = permission.reason;
                        if (permission.canClearLocally) {
                          // GoBook refuses changes inside the last hour: authorised
                          // people may clear the slot in SquashHub only.
                          return (
                            <Button
                              variant="destructive"
                              size="sm"
                              disabled={cancellingGobook}
                              title="GoBook does not allow changes within 1 hour of the start. This clears the slot in SquashHub only; GoBook will still show the booking."
                              onClick={() => {
                                if (window.confirm("GoBook does not allow a cancel this close to the start.\n\nClear this booking in SquashHub only? The slot opens here, but GoBook will still show the booking.")) void clearGobookLocally();
                              }}
                            >
                              {cancellingGobook ? "Clearing…" : "Clear in SquashHub"}
                            </Button>
                          );
                        }
                        if (disabledReason) {
                          return (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span className="inline-block">
                                  <Button variant="destructive" size="sm" disabled>Cancel</Button>
                                </span>
                              </TooltipTrigger>
                              <TooltipContent side="top" className="max-w-[280px] text-xs">
                                <p>{disabledReason}</p>
                              </TooltipContent>
                            </Tooltip>
                          );
                        }
                        return (
                          <Button
                            variant="destructive"
                            size="sm"
                            title="We'll auto-sync GoBook before cancelling. If it still fails, click 'Sync GoBook now' at the top of the page and try again."
                            disabled={cancellingGobook || syncingGobook}
                            onClick={cancelOnGobook}
                          >
                            {cancellingGobook ? "Cancelling…" : syncingGobook ? "Syncing…" : "Cancel"}
                          </Button>
                        );
                      })() : (
                        <Button
                          variant="destructive"
                          size="sm"
                          disabled={cancelBooking.isPending}
                          onClick={cancelHere}
                        >
                          {cancelBooking.isPending ? "Cancelling..." : "Cancel"}
                        </Button>
                      )}
                    </>
                  )}
                </>
              );
            })()}
            <Button variant="outline" onClick={() => setBookingDetails(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {memberPilot && bookingDialog && (
        <MemberBookingSheet
          draft={bookingDialog} change={(part) => setBookingDialog((s) => s && { ...s, ...part })} close={() => setBookingDialog(null)} book={handleBook}
          busy={submittingBooking || createBooking.isPending || createChallenge.isPending ? ((myClub as any)?.uses_gobook ? "Submitting to GoBook…" : "Booking…") : undefined}
          disabled={!hasPlayingMembership(activeMember) && !bookFor}
          title={bookingSlotInProgress ? "Play now" : `${isToday(selectedDate) ? "Today" : isTomorrow(selectedDate) ? "Tomorrow" : format(selectedDate, "EEE d MMM")}, ${bookingDialog.time}`}
          court={getCourtName(bookingDialog.courtId)} until={addMinutesToTime(bookingDialog.time, bookingDialog.duration)} started={bookingSlotInProgress}
          peak={isPeakSlot(selectedDate, bookingDialog.time, myClub)}
          lengths={bookingDialog.rest ? [bookingDialog.duration] : slotMinutes === 30 ? [30, 60] : slotMinutes === 45 ? [45, 90] : [slotMinutes]} longer={moveSource ? undefined : longerTaken}
          memberId={bookingMemberId} players={eligibleOpponents.filter((p: any) => p.id !== bookFor?.id)} visitors={clubVisitors} showVisitorClub={showVisitorHomeClub}
          needsPartner={secondPlayerRequired && String((activeMember as any)?.role || "").toLowerCase() !== "visitor"} clash={bookingClash}
          bookingAs={isViewingAs || linkedMembers.length > 1 ? activeMember?.name : undefined}
          bookFor={canBookForMembers ? { chosen: bookFor ?? undefined, self: bookForSelfLabel, options: bookForOptions as any[] } : undefined}
          split={displayedLightFeeSplit} asks={lightShares && { always: party.memberId === activeMember?.id && linkedMembers.filter((m) => m.user_id && m.user_id === activeMember?.user_id).map((m) => m.id).includes(String(eligibleOpponents.find((p: any) => p.id === bookingDialog.opponentId)?.memberId)) }} lightFee={lightsAlwaysAuto ? lightFeePerSlot * (bookingDialog.duration / slotMinutes) : undefined}
          visitorFee={visitorFee} visitorPrepay={!!(myClub as any)?.visitor_fee_prepay_required} money={money}
          messages={!quickBooking && messageOptions.data ? { options: messageOptions.data, value: messageChoices, onChange: setMessageChoices } : undefined}
          notes={<>
            {moveSource && <p>You are moving this booking. The one on {getCourtName((moveSource as any).court_id)} at {String((moveSource as any).start_time || "").slice(0, 5)} is cancelled once the new one is made.</p>}
            {!hasPlayingMembership(activeMember) && !bookFor && <p>Non-playing staff: use Maintenance / Cleaning for work slots.</p>}
            {String((activeMember as any)?.role || "").toLowerCase() === "visitor" && myVisitorPass?.valid_until && <p>Your visitor pass is valid until {format(new Date(myVisitorPass.valid_until), "EEE d MMM, HH:mm")}.</p>}
            {messageOptions.isError && <p className="is-warning">Message options could not load. Your club’s usual booking messages will apply.</p>}
          </>}
        />
      )}

      {/* Booking Confirmation Dialog */}
      <Dialog open={!memberPilot && !!bookingDialog} onOpenChange={() => setBookingDialog(null)}>
        <DialogContent className="max-w-sm max-h-[92dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-heading">Book Court</DialogTitle>
            <DialogDescription className="sr-only">Confirm the selected court, time, opponent, guest, visitor, and lights options.</DialogDescription>
            {!hasPlayingMembership(activeMember) && !bookFor && <p className="text-xs text-muted-foreground">Non-playing staff: use Maintenance / Cleaning for work slots.</p>}
            <p className="text-xs text-muted-foreground">Booking as <span className="font-medium text-foreground">{activeMember?.name || me?.name || "You"}</span></p>
          </DialogHeader>
          {bookingDialog && (
            <div className="space-y-3 py-2">
              <div className="rounded-xl bg-primary/5 border border-primary/20 p-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-primary/15 flex items-center justify-center">
                    <MapPin className="w-4 h-4 text-primary" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold">{getCourtName(bookingDialog.courtId)}</p>
                    <p className="text-xs text-muted-foreground">
                      {format(selectedDate, "EEE d MMM yyyy")} · {bookingDialog.time} - {addMinutesToTime(bookingDialog.time, bookingDialog.duration)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Duration</Label>
                <div className="flex gap-1.5">
                  {(slotMinutes === 30 ? ([30, 60] as const) : slotMinutes === 40 ? ([40] as const) : slotMinutes === 45 ? ([45, 90] as const) : ([60] as const)).map((d) => (
                    <Button
                      key={d}
                      size="sm"
                      variant={bookingDialog.duration === d ? "default" : "outline"}
                      className="flex-1 text-xs rounded-lg"
                      onClick={() => setBookingDialog((s) => s ? { ...s, duration: d } : s)}
                    >
                      {d} min
                    </Button>
                  ))}
                </div>
              </div>

              {lightsAlwaysAuto && (
                <div className="rounded-xl border p-3" data-testid="lights-always-auto">
                  <Label className="text-xs font-semibold">Lights go on automatically</Label>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    {lightFeePerHour > 0
                      ? bookingSlotInProgress
                        ? "This slot has already started · pro-rata light fee for the minutes used"
                        : `Lights turn on when your booking starts · ${money(lightFeePerSlot)} per ${slotMinutes}-minute slot`
                      : "Lights turn on when your booking starts"}
                  </p>
                </div>
              )}



              {/* A visitor books on the strength of their pass — no extra court fee. */}
              {String((activeMember as any)?.role || "").toLowerCase() === "visitor" && myVisitorPass?.valid_until && (
                <p className="text-[11px] text-muted-foreground leading-snug">
                  Booking with your visitor pass, valid until{" "}
                  {new Date(myVisitorPass.valid_until).toLocaleString()}.
                </p>
              )}


              {canBookForMembers && (
                <div className="space-y-2" data-testid="book-for-member">
                  <Label className="text-xs font-semibold">Book for</Label>
                  <Popover open={bookForOpen} onOpenChange={setBookForOpen}>
                    <PopoverTrigger asChild>
                      <Button variant="outline" role="combobox" aria-label="Choose member to book for" aria-expanded={bookForOpen} className="w-full justify-between rounded-xl font-normal">
                        {bookFor ? bookFor.name : bookForSelfLabel}
                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-[min(320px,calc(100vw-2.5rem))] max-h-[var(--radix-popover-content-available-height)] overflow-hidden p-0" align="start" collisionPadding={12}>
                      <Command
                        filter={(value, search) => {
                          const q = search.trim().toLowerCase();
                          if (!q) return 1;
                          const v = value.toLowerCase();
                          return q.split(/\s+/).every((w) => v.includes(w)) ? 1 : 0;
                        }}
                        className="h-auto max-h-[var(--radix-popover-content-available-height)] [&_[cmdk-input-wrapper]]:shrink-0 [&_[cmdk-item]]:py-2.5"
                      >
                        <CommandInput aria-label="Search member to book for" placeholder="Search by name or surname..." className="text-base" />
                        <CommandList className="min-h-0 flex-1 max-h-[min(55dvh,420px)] overscroll-contain [touch-action:pan-y] [-webkit-overflow-scrolling:touch]">
                          <CommandEmpty>No members found.</CommandEmpty>
                          <CommandGroup>
                            <CommandItem
                              value={`Myself ${activeMember?.name || ""}`}
                              onSelect={() => {
                                setBookingDialog((s) => (s ? { ...s, bookForId: "" } : s));
                                setBookForOpen(false);
                              }}
                            >
                              <Check className={cn("mr-2 h-4 w-4", !bookFor ? "opacity-100" : "opacity-0")} />
                              {bookForSelfLabel}
                            </CommandItem>
                            {bookForOptions.map((p: any) => (
                              <CommandItem
                                key={p.id}
                                value={p.name}
                                onSelect={() => {
                                  setBookingDialog((s) => (s ? { ...s, bookForId: p.id, opponentId: s.opponentId === p.id ? "" : s.opponentId } : s));
                                  setBookForOpen(false);
                                }}
                              >
                                <Check className={cn("mr-2 h-4 w-4", bookFor?.id === p.id ? "opacity-100" : "opacity-0")} />
                                {p.name}
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                  {bookFor && (
                    <p className="text-[11px] text-muted-foreground leading-snug">
                      {bookFor.name} is the player on this booking. Their account pays and their own booking limits apply; you are only recorded as the person who booked.
                    </p>
                  )}
                </div>
              )}

              <div className="space-y-2">
                <Label className="text-xs font-semibold">
                  {secondPlayerRequired ? "2nd Player (required)" : "2nd Player (optional)"}
                </Label>
                {secondPlayerRequired && (
                  <p className="text-[11px] text-muted-foreground leading-snug">
                    Name your opponent. If they're not a member, choose Visitor
                    {visitorFee > 0 ? ` — a ${money(visitorFee)} visitor fee applies.` : "."}
                  </p>
                )}
                <div className="flex flex-wrap gap-1.5">
                  {(["member", "visitor"] as const).map((mode) => (
                    <Button
                      key={mode}
                      size="sm"
                      variant={bookingDialog.playerMode === mode ? "default" : "outline"}
                      aria-pressed={bookingDialog.playerMode === mode}
                      className="flex-1 text-xs rounded-lg min-w-[60px]"
                      onClick={() => setBookingDialog((s) => s ? { ...s, playerMode: mode, opponentId: "", guestName: "" } : s)}
                    >
                      {mode === "member" ? "Member" : "Visitor"}
                    </Button>
                  ))}
                </div>

                {bookingDialog.playerMode === "member" && (
                  <Popover open={memberSearchOpen} onOpenChange={setMemberSearchOpen}>
                    <PopoverTrigger asChild>
                      <Button variant="outline" role="combobox" aria-label="Choose booking partner" aria-expanded={memberSearchOpen} className="w-full justify-between rounded-xl font-normal">
                        {bookingDialog.opponentId
                          ? (() => {
                              const p = eligibleOpponents.find((op: any) => op.id === bookingDialog.opponentId);
                              return p ? `${p.name} ${typeof p.rank === "number" ? `(#${p.rank})` : "(Unranked)"}` : "Select member...";
                            })()
                          : (bookingDialog.isFriendly ? "Choose anyone" : "Choose eligible opponent")}
                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-[min(320px,calc(100vw-2.5rem))] max-h-[var(--radix-popover-content-available-height)] overflow-hidden p-0" align="start" collisionPadding={12}>
                      <Command
                        filter={(value, search) => {
                          const q = search.trim().toLowerCase();
                          if (!q) return 1;
                          const v = value.toLowerCase();
                          // Plain word matching — every typed word must appear,
                          // so "andre visser" and "visser" both find the player.
                          return q.split(/\s+/).every((w) => v.includes(w)) ? 1 : 0;
                        }}
                        className="h-auto max-h-[var(--radix-popover-content-available-height)] [&_[cmdk-input-wrapper]]:shrink-0 [&_[cmdk-item]]:py-2.5"
                      >
                        <CommandInput aria-label="Search booking partner" placeholder="Search by name or surname..." className="text-base" />
                        {/* Touch-friendly scrolling: taller list, scrolling stays
                            inside the dropdown (the dialog behind won't jerk around),
                            and momentum scrolling on phones. */}
                        <CommandList className="min-h-0 flex-1 max-h-[min(55dvh,420px)] overscroll-contain [touch-action:pan-y] [-webkit-overflow-scrolling:touch]">
                          <CommandEmpty>
                            {bookingDialog.isFriendly
                              ? "No other players found."
                              : !me?.rank
                                ? "You need a ladder rank first."
                                : "No eligible opponents available."}
                          </CommandEmpty>
                          <CommandGroup>
                            {eligibleOpponents.map((p: any) => (
                              <CommandItem
                                key={p.id}
                                value={`${p.name} ${typeof p.rank === "number" ? `#${p.rank}` : ""}`}
                                onSelect={() => {
                                  setBookingDialog((s) => (s ? { ...s, opponentId: p.id } : s));
                                  setMemberSearchOpen(false);
                                }}
                              >
                                <Check className={cn("mr-2 h-4 w-4", bookingDialog.opponentId === p.id ? "opacity-100" : "opacity-0")} />
                                {p.name} {typeof p.rank === "number" ? `(#${p.rank})` : "(Unranked)"}
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                )}

                {bookingDialog.playerMode === "guest" && (
                  <Input
                    placeholder="Guest name"
                    value={bookingDialog.guestName}
                    onChange={(e) => setBookingDialog((s) => s ? { ...s, guestName: e.target.value } : s)}
                    className="rounded-xl"
                  />
                )}

                {bookingDialog.playerMode === "visitor" && (
                  <Popover open={visitorSearchOpen} onOpenChange={setVisitorSearchOpen}>
                    <PopoverTrigger asChild>
                      <Button variant="outline" role="combobox" className="w-full justify-between rounded-xl font-normal">
                        {bookingDialog.guestName || "Choose a registered visitor"}
                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-[min(320px,calc(100vw-2.5rem))] max-h-[var(--radix-popover-content-available-height)] overflow-hidden p-0" align="start" collisionPadding={12}>
                      <Command className="h-auto max-h-[var(--radix-popover-content-available-height)] [&_[cmdk-input-wrapper]]:shrink-0 [&_[cmdk-item]]:py-2.5">
                        <CommandInput aria-label="Search booking visitor" placeholder="Search visitor..." className="text-base" />
                        <CommandList className="min-h-0 flex-1 max-h-[min(55dvh,420px)] overscroll-contain [touch-action:pan-y] [-webkit-overflow-scrolling:touch]">
                          <CommandEmpty>No visitors with an active pass.</CommandEmpty>
                          <CommandGroup>
                            {clubVisitors.map((v) => {
                              const home = (v.home_club_name || "").trim();
                              const showHome = showVisitorHomeClub && home && home.toLowerCase() !== "visitor";
                              const val = showHome ? `${v.name} (${home})` : v.name;
                              return (
                                <CommandItem
                                  key={v.id}
                                  value={`${v.name} ${showHome ? home : ""}`}
                                  onSelect={() => {
                                    setBookingDialog((s) => (s ? { ...s, guestName: val } : s));
                                    setVisitorSearchOpen(false);
                                  }}
                                >
                                  <Check className={cn("mr-2 h-4 w-4", bookingDialog.guestName === val ? "opacity-100" : "opacity-0")} />
                                  {v.name}{showHome ? ` · ${home}` : ""}
                                </CommandItem>
                              );
                            })}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                )}

                {bookingDialog.playerMode === "visitor" && (
                  <>
                    <Input
                      placeholder="Or type the visitor's name (required)"
                      value={bookingDialog.guestName}
                      onChange={(e) => setBookingDialog((s) => s ? { ...s, guestName: e.target.value } : s)}
                      className="rounded-xl"
                    />
                    {visitorFee > 0 && (
                      <p className="text-[11px] text-muted-foreground leading-snug">
                        A visitor fee of {money(visitorFee)} will be charged to your account for letting this
                        visitor play. It's added after the booking time has passed.
                        {(myClub as any)?.visitor_fee_prepay_required &&
                          " If your account doesn't have enough credit, you'll pay the fee by card first and the booking is made straight after."}
                      </p>
                    )}
                  </>
                )}
              </div>

              {bookingDialog.lightsOn && lightFeePerHour > 0 && (
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Who pays for lights?</Label>
                  <div className="flex gap-1.5">
                    <Button
                      size="sm"
                      variant={displayedLightFeeSplit === "booker" ? "default" : "outline"}
                      aria-pressed={displayedLightFeeSplit === "booker"}
                      className="flex-1 text-xs rounded-lg"
                      onClick={() => setBookingDialog((s) => s ? { ...s, lightFeeSplit: "booker" } : s)}
                    >
                      I'll pay (not sharing)
                    </Button>
                    <Button
                      size="sm"
                      variant={displayedLightFeeSplit === "shared" ? "default" : "outline"}
                      aria-pressed={displayedLightFeeSplit === "shared"}
                      disabled={bookingDialog.playerMode !== "member" || !bookingDialog.opponentId}
                      className="flex-1 text-xs rounded-lg"
                      onClick={() => setBookingDialog((s) => s ? { ...s, lightFeeSplit: "shared" } : s)}
                    >
                      Share light fees
                    </Button>
                  </div>
                  <p className="text-[10px] text-muted-foreground">
                    {displayedLightFeeSplit === "shared"
                      ? bookingSlotInProgress
                        ? "Each player pays half of the pro-rata fee for minutes used at their own membership rate."
                        : "Each player pays half at their own membership rate."
                      : bookingDialog.playerMode !== "member" || !bookingDialog.opponentId
                        ? bookingSlotInProgress
                          ? "You pay the pro-rata light fee for minutes used. Select a member partner to share light fees."
                          : "You pay the full light fee. Select a member partner to share light fees."
                        : bookingSlotInProgress
                          ? "The pro-rata light fee for minutes used will be deducted from your account at your membership type's rate"
                          : "Full light fee will be deducted from your account at your membership type's rate"}
                  </p>
                </div>
              )}

              {!quickBooking && messageOptions.data && <BookingMessageChoices options={messageOptions.data} value={messageChoices} onChange={setMessageChoices} players={bookingDialog.opponentId ? 2 : 1} disabled={createBooking.isPending} />}
              {messageOptions.isError && <p className="text-xs text-destructive">Message options could not load. Your club’s usual booking messages will apply.</p>}

              {bookingDialog.lightsOn && lightFeePerHour > 0 && (
                <div className="rounded-xl bg-accent/10 border border-accent/30 p-3 text-xs">
                  <span className="font-semibold">💡 Your light fee:</span>{" "}
                  {bookingSlotInProgress
                    ? `Pro rata for the minutes used, based on the normal ${slotMinutes}-minute slot fee of ${money(lightFeePerSlot)}; if split, each player pays half at his own rate`
                    : `${money(lightFeePerSlot)} per ${slotMinutes}-minute slot — charged for actual usage; if split, each player pays half at his own rate`}
                </div>
              )}

            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setBookingDialog(null)}>Cancel</Button>
            <Button onClick={handleBook} disabled={(!hasPlayingMembership(activeMember) && !bookFor) || submittingBooking || createBooking.isPending || createChallenge.isPending}>
              {submittingBooking || createBooking.isPending || createChallenge.isPending
                ? ((myClub as any)?.uses_gobook ? "Submitting to GoBook…" : "Booking…")
                : "Confirm Booking"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Visitor fee payable now */}
      <Dialog
        open={visitorFeePrompt.open}
        onOpenChange={(open) => { if (!visitorFeePrompt.starting) setVisitorFeePrompt((s) => ({ ...s, open })); }}
      >
        <DialogContent className={cn("max-w-sm max-h-[92dvh] overflow-y-auto", memberWindow)}>
          <DialogHeader>
            <DialogTitle className="font-heading">Pay the visitor fee now</DialogTitle>
            <DialogDescription>
              Your account doesn't have enough credit for the visitor fee, so the club asks for it upfront.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-1 text-sm">
            <div className="rounded-lg border p-3 bg-muted/40 flex justify-between">
              <span className="text-muted-foreground">Visitor fee{bookingDialog?.guestName ? ` – ${bookingDialog.guestName.trim()}` : ""}</span>
              <span className="font-bold">{money(visitorFeePrompt.amount)}</span>
            </div>
            <p className="text-xs text-muted-foreground">
              Your slot is <span className="font-medium">not booked yet</span>. Pay by card and your booking is made
              straight after. The payment goes onto your member account to cover this visitor fee. If you cancel
              the booking later, the money stays on your account for later use.
            </p>
          </div>
          {memberPilot && <WindowMessages />}
          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              variant="outline"
              disabled={visitorFeePrompt.starting}
              onClick={() => {
                try { localStorage.removeItem(PENDING_BOOKING_KEY); } catch { /* noop */ }
                setVisitorFeePrompt((s) => ({ ...s, open: false }));
              }}
            >
              Not now
            </Button>
            <Button onClick={payVisitorFee} disabled={visitorFeePrompt.starting}>
              {visitorFeePrompt.starting ? "Opening payment…" : `Pay ${money(visitorFeePrompt.amount)} now`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Insufficient balance prompt */}
      <Dialog
        open={topUpPrompt.open}
        onOpenChange={(open) => setTopUpPrompt((s) => ({ ...s, open }))}
      >
        <DialogContent className={cn("max-w-sm max-h-[92dvh] overflow-y-auto", memberWindow)}>
          <DialogHeader>
            <DialogTitle className="font-heading">Top up needed to book</DialogTitle>
            <DialogDescription>
              Your account balance is below the minimum required to book a court.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-1 text-sm">
            <div className="rounded-lg border p-3 bg-muted/40 space-y-1">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Currently owing</span>
                <span className="font-medium">
                  {topUpPrompt.currentOwing >= 0
                    ? money(topUpPrompt.currentOwing)
                    : `-${money(Math.abs(topUpPrompt.currentOwing))} (credit)`}
                </span>
              </div>
              {topUpPrompt.planAllowedDebt > 0 && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Outstanding membership allowed</span>
                  <span className="font-medium">{money(topUpPrompt.planAllowedDebt)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-muted-foreground">Booking buffer required</span>
                <span className="font-medium">{money(topUpPrompt.requiredBuffer)}</span>
              </div>
              <div className="flex justify-between pt-1 border-t">
                <span className="text-muted-foreground">Minimum balance</span>
                <span className="font-medium">
                  -{money(Math.max(0, topUpPrompt.planAllowedDebt - topUpPrompt.requiredBuffer))}
                </span>
              </div>
              <div className="flex justify-between pt-1 border-t">
                <span className="font-semibold">Please top up</span>
                <span className="font-bold text-destructive">
                  {money(topUpPrompt.shortfall)}
                </span>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Your slot is <span className="font-medium">not booked yet</span>. We'll keep it ready —
              once the top-up reflects, come back to Courts to finish your booking.
            </p>
          </div>


          {memberPilot && <WindowMessages />}
          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              variant="outline"
              onClick={() => {
                try { localStorage.removeItem(PENDING_BOOKING_KEY); } catch { /* noop */ }
                setTopUpPrompt((s) => ({ ...s, open: false }));
              }}
            >
              Not now
            </Button>

            <Button
              onClick={() => {
                const amt = Math.max(topUpPrompt.shortfall, 0).toFixed(2);
                setTopUpPrompt((s) => ({ ...s, open: false }));
                navigate(`/my-account?topup=${amt}`);
              }}
            >
              Top up now
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add to Google Calendar Prompt */}
      <Dialog
        open={calendarPrompt.open}
        onOpenChange={(open) => setCalendarPrompt((s) => ({ ...s, open }))}
      >
        <DialogContent className={cn("max-w-sm max-h-[92dvh] overflow-y-auto", memberWindow)}>
          <DialogHeader>
            <DialogTitle className="font-heading">Add to Calendar?</DialogTitle>
            <DialogDescription className="sr-only">Choose whether to share the booking or add it to Google Calendar.</DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="rounded-xl bg-primary/5 border border-primary/20 p-3 space-y-1">
              <p className="text-sm font-semibold">
                {getCourtName(calendarPrompt.courtId)} · {calendarPrompt.dateStr}
              </p>
              <p className="text-xs text-muted-foreground">
                {calendarPrompt.startTime} - {calendarPrompt.endTime}
                {calendarPrompt.opponentName ? ` · vs ${calendarPrompt.opponentName}` : ""}
              </p>
            </div>

            <div className="flex items-center gap-2 rounded-xl border p-3">
              <p className="text-xs text-muted-foreground flex-1">Share this booking?</p>
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5 rounded-lg"
                onClick={() => {
                  setCalendarPrompt((s) => ({ ...s, open: false }));
                  setShareDialog({
                    open: true,
                    bookingId: calendarPrompt.bookingId,
                    courtId: calendarPrompt.courtId,
                    dateStr: calendarPrompt.dateStr,
                    startTime: calendarPrompt.startTime,
                    endTime: calendarPrompt.endTime,
                    opponentName: calendarPrompt.opponentName,
                  });
                }}
              >
                <Mail className="w-3.5 h-3.5" /> Email
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5 rounded-lg"
                onClick={() => {
                  const msg = encodeURIComponent(
                    `🏸 Squash booking!\n\n${getCourtName(calendarPrompt.courtId)} on ${calendarPrompt.dateStr} from ${calendarPrompt.startTime} to ${calendarPrompt.endTime}.\n\nJoin me!`
                  );
                  window.open(`https://wa.me/?text=${msg}`, "_blank");
                }}
              >
                <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
              </Button>
            </div>
          </div>

          {memberPilot && <WindowMessages />}
          <DialogFooter>
            <Button variant="outline" onClick={() => setCalendarPrompt((s) => ({ ...s, open: false }))}>
              Not now
            </Button>
            <Button
              onClick={async () => {
                const start = new Date(`${calendarPrompt.dateStr}T${calendarPrompt.startTime}:00`);
                const end = new Date(`${calendarPrompt.dateStr}T${calendarPrompt.endTime}:00`);
                const title = calendarPrompt.opponentName
                  ? `Squash: vs ${calendarPrompt.opponentName}`
                  : "Squash booking";
                const details = [
                  calendarPrompt.isFriendly ? "Friendly match." : "Ladder match.",
                  getCourtName(calendarPrompt.courtId),
                  `Time: ${calendarPrompt.startTime}-${calendarPrompt.endTime}`,
                  "Booked via SquashHub.",
                ].join("\n");
                const url = buildGoogleCalendarEventUrl({
                  title,
                  startLocal: start,
                  endLocal: end,
                  details,
                  location: getCourtName(calendarPrompt.courtId),
                  guestEmail: calendarPrompt.opponentEmail,
                });
                await openExternalUrl(url);
                setCalendarPrompt((s) => ({ ...s, open: false }));
              }}
            >
              <CalendarIcon className="w-3.5 h-3.5 mr-1.5" />
              Add to Calendar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Share Booking Dialog */}
      <ShareBookingDialog
        open={shareDialog.open}
        onOpenChange={(open) => setShareDialog((s) => ({ ...s, open }))}
        bookingId={shareDialog.bookingId}
        courtId={shareDialog.courtId}
        courtName={getCourtName(shareDialog.courtId)}
        dateStr={shareDialog.dateStr}
        startTime={shareDialog.startTime}
        endTime={shareDialog.endTime}
        opponentName={shareDialog.opponentName}
        inviterName={me?.name || undefined}
        className={memberWindow || undefined}
      />

      {/* Transfer Court Dialog */}
      <Dialog open={!!transferDialog} onOpenChange={() => setTransferDialog(null)}>
        <DialogContent className={cn("max-w-sm max-h-[92dvh] overflow-y-auto", memberWindow)}>
          <DialogHeader>
            <DialogTitle className="font-heading">Transfer to Another Court</DialogTitle>
            <DialogDescription className="sr-only">Select another court and transfer the active light session.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <p className="text-sm text-muted-foreground">
              Select a court to transfer your lights to. The current court's lights will turn off and you'll be charged for actual usage.
            </p>
            <div className="grid gap-2">
              {courts
                .filter((c: number) => c !== transferDialog?.currentCourtId)
                .map((courtId: number) => (
                  <Button
                    key={courtId}
                    variant="outline"
                    className="justify-start gap-2"
                    disabled={terminatingSession}
                    onClick={() => {
                      if (transferDialog) {
                        handleTransferCourt(transferDialog.sessionId, courtId);
                      }
                    }}
                  >
                    <ArrowRightLeft className="w-4 h-4" />
                    {getCourtName(courtId)}
                  </Button>
                ))}
            </div>
          </div>
          {memberPilot && <WindowMessages />}
          <DialogFooter>
            <Button variant="outline" onClick={() => setTransferDialog(null)}>Cancel</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm End Session Dialog */}
      <Dialog open={!!confirmEndSession} onOpenChange={() => setConfirmEndSession(null)}>
        <DialogContent className={cn("max-w-sm max-h-[92dvh] overflow-y-auto", memberWindow)}>
          <DialogHeader>
            <DialogTitle className="font-heading flex items-center gap-2">
              <ZapOff className="w-4 h-4" /> End Court Session?
            </DialogTitle>
            <DialogDescription className="sr-only">Confirm ending the active court light session.</DialogDescription>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            This will turn off the lights and end your session. You'll be charged based on actual usage.
          </p>
          {memberPilot && <WindowMessages />}
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setConfirmEndSession(null)} disabled={terminatingSession}>
              Keep Playing
            </Button>
            <Button
              variant="destructive"
              disabled={terminatingSession}
              onClick={() => {
                if (confirmEndSession) {
                  handleTerminateSession(confirmEndSession);
                  setConfirmEndSession(null);
                }
              }}
            >
              <ZapOff className="w-3.5 h-3.5 mr-1" />
              {terminatingSession ? "Ending..." : "End Session"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={champPickerOpen} onOpenChange={setChampPickerOpen}>
        <DialogContent className={cn("max-w-md", memberWindow)}>
          <DialogHeader><DialogTitle>Which tournament match is this booking for?</DialogTitle>
            <DialogDescription>Choose the game you want to play in this slot. Nothing is booked until you confirm the court and time.</DialogDescription></DialogHeader>
          <div className="space-y-2" data-testid="champ-match-chooser">
            {myOpenChampMatches.map((m: any) => {
              const rn = uitsigLadiesBRoundFromDeadline(m.champ_id, m.group_number, m.play_by) ?? m.round_number;
              return (
                <Button key={m.id} variant="outline" className="w-full justify-between h-auto py-3"
                  onClick={() => { setChampPickerOpen(false); setChampSlotMatch(m); }}>
                  <span className="min-w-0 text-left whitespace-normal">
                    <b className="block">{m.player_a?.name || m.placeholder_a || "TBD"} vs {m.player_b?.name || m.placeholder_b || "TBD"}</b>
                    <small className="block text-muted-foreground">{[m.champ?.name, rn ? `Round ${rn}` : null].filter(Boolean).join(" · ")}</small>
                  </span>
                  {m.play_by && <span className="shrink-0 text-xs text-muted-foreground">Play by {String(m.play_by).slice(0, 10)}</span>}
                </Button>
              );
            })}
          </div>
          {memberPilot && <WindowMessages />}
        </DialogContent>
      </Dialog>
      <ScheduleMatchDialog
        open={!!champSlotMatch}
        onOpenChange={(v) => !v && setChampSlotMatch(null)}
        clubId={myClub?.id}
        match={champSlotMatch}
        opponentName={champSlotMatch ? (champSlotMatch.player_a_member_id === activeMember?.id ? champSlotMatch.player_b?.name : champSlotMatch.player_a?.name) : undefined}
        durationMinutes={champSlotMatch?.champ?.match_duration_minutes ?? undefined}
        initialSlot={champInitialSlot}
        allowedCourtIds={champSlotMatch?.champ?.court_ids ?? []}
      />
      {!memberPilot && <BackToDashboard />}
    </div>
  );
}
