import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { addDays, format } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useMemberContext } from "@/contexts/MemberContext";
import { useMemberBookingRules } from "@/hooks/use-booking-category-rules";
import { useBookings } from "@/hooks/use-data";
import { useMinute } from "@/hooks/use-minute";
import { bookingsForGridRow } from "@/lib/booking-grid";
import { hasLeftCourt } from "@/lib/bookings/end-game";
import { memberLightFeePerHour } from "@/lib/bookings/category-rules";
import { clubSlotStarts, isPeakSlot, toHHMM, toMin } from "@/lib/peak-hours";
import { southernAfricaMinutes } from "@/lib/member-pilot";
import { cn } from "@/lib/utils";
import type { HomeTap } from "@/pages/Bookings";

/** The Courts page, for its windows: booking, changing and cancelling follow one set of rules, wherever they are opened. */
const loadBookings = () => import("@/pages/Bookings");
const Bookings = lazy(loadBookings);
const courtLink = ({ date, court, time }: HomeTap) => `/bookings?date=${date}&court=${court}&time=${time}`;

export function PilotCourtArtwork({ courtName, occupied }: { courtName: string; occupied: boolean }) {
  const number = courtName.match(/\d+/)?.[0] || courtName.trim().slice(0, 1).toUpperCase();
  return (
    <svg className={cn("member-pilot-court-art", occupied && "is-occupied")} viewBox="0 0 260 174" role="img" aria-label={`${courtName}, ${occupied ? "booked" : "free"}`}>
      <path className="court-roof" d="M0 0h260l-42 38H42z" />
      <path className="court-wall" d="M42 38h176v82H42z" />
      <path className="court-left" d="M0 0l42 38v82L0 174z" />
      <path className="court-right" d="M260 0l-42 38v82l42 54z" />
      <path className="court-floor" d="M0 174l42-54h176l42 54z" />
      <path className="court-lamp" d="M78 13h36l-7 12H71zm68 0h36l7 12h-36z" />
      <g className="court-lines" fill="none" strokeWidth="2">
        <path d="M42 38h176v82H42zM0 174l42-54h176l42 54M42 75h176M0 151h260M130 120v54" />
      </g>
      <path className="court-tin" d="M42 104h176v10H42z" />
      <text x="130" y="68" textAnchor="middle">{number}</text>
      {occupied && (
        <g className="court-players" fill="currentColor" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="91" cy="112" r="6" stroke="none" /><path d="M91 120v21m0-15-11 8m11-8 12 5m-12 10-10 18m10-18 11 18m5-50 14-11" fill="none" strokeWidth="4" /><ellipse cx="123" cy="96" rx="5" ry="8" transform="rotate(42 123 96)" fill="none" strokeWidth="3" />
          <circle cx="171" cy="105" r="6" stroke="none" /><path d="M171 113v21m0-14-11 6m11-6 11 8m-11 6-9 19m9-19 10 19m-30-41-13-9" fill="none" strokeWidth="4" /><ellipse cx="135" cy="97" rx="5" ry="8" transform="rotate(-42 135 97)" fill="none" strokeWidth="3" />
        </g>
      )}
    </svg>
  );
}

const DAYS = 7;

type SlotClub = { booking_slot_minutes?: number | string | null; booking_open_time?: string | null; booking_last_slot_time?: string | null } | null | undefined;
const slotLength = (club: SlotClub) => ([30, 40, 45, 60].includes(Number(club?.booking_slot_minutes)) ? Number(club.booking_slot_minutes) : 30);
const slotStarts = (club: SlotClub) => clubSlotStarts(slotLength(club), club?.booking_open_time, club?.booking_last_slot_time);
type Court = { id: number; name: string };
export type StageBooking = {
  id: string; court_id: number; start_time: string; end_time: string; date?: string; status?: string; source?: string | null;
  club_member_id?: string | null; opponent_member_id?: string | null; player_name?: string | null; opponent_name?: string | null;
  is_blocked?: boolean | null; block_reason?: string | null;
};
type CourtState = "checking" | "free" | "taken" | "own" | "closed" | "ended";

const covers = (booking: StageBooking, time: string, slotMinutes: number) =>
  toMin(booking.start_time) < toMin(time) + slotMinutes && toMin(booking.end_time) > toMin(time);

/** The member plays in it, whether they booked it or their partner did. */
const isOwnBooking = (booking: StageBooking, memberId?: string | null) =>
  !!memberId && !booking.is_blocked && booking.source !== "club_event" && [booking.club_member_id, booking.opponent_member_id].includes(memberId);

/** The member design's court. The QR court pages of every club keep PilotCourtArtwork. */
function StageCourtArt({ courtName, state, pose }: { courtName: string; state: CourtState; pose: number }) {
  const number = courtName.match(/\d+/)?.[0] || courtName.trim().slice(0, 1).toUpperCase();
  return (
    <svg className={cn("member-pilot-court-art", state !== "free" && state !== "own" && state !== "ended" && "is-occupied")} viewBox="0 13 176 121" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <path className="court-roof" d="M0 0H176L128 24H48z" />
      <path className="court-lamp" d="M58 13H80L82 20H64zM96 13H118L112 20H94z" />
      <path className="court-left" d="M0 0L48 24V92L0 150z" />
      <path className="court-right" d="M176 0L128 24V92L176 150z" />
      <path className="court-wall" d="M48 24H128V92H48z" />
      <path className="court-floor" d="M48 92H128L176 150H0z" />
      <path className="court-tin" d="M48 86H128V92H48z" />
      <path className="court-lines" fill="none" strokeWidth="1.6" d="M0 93L48 37H128L176 93M48 70.5H128M30.6 113H145.4M88 113V150M59.3 113L55 123.5H22M116.7 113L121 123.5H154" />
      <text x="88" y="63" textAnchor="middle">{number}</text>
      {(state === "taken" || state === "own") && ["a", "b"].map((player) => (
        <g key={player} className={`court-player ${player} pose-${pose}`}>
          <g transform={player === "b" ? "scale(-1 1)" : undefined} fill="currentColor" stroke="currentColor" strokeLinecap="round">
            <path d="M-3-14L-6 0M3-14L8-1" strokeWidth="4" fill="none" />
            <path d="M0-26L0-16" strokeWidth="10" />
            <circle cy="-37" r="4.6" stroke="none" />
            <path d="M4-28L13-24L17-31" strokeWidth="3" fill="none" />
            <ellipse cx="20" cy="-37" rx="4" ry="5.6" fill="none" strokeWidth="1.8" transform="rotate(25 20 -37)" />
          </g>
        </g>
      ))}
    </svg>
  );
}

export function MemberCourtStage({ club, clubId, beforeCourts, memberId, simple }: { club: any; clubId: string; beforeCourts?: ReactNode; memberId?: string | null; simple?: boolean }) {
  useMinute();
  // Until the member picks a day, show today: at their own booking if they still play, else this evening. Tomorrow once today has no times left.
  const [pickedDay, setDayOffset] = useState<number | null>(null);
  const days = useMemo(() => Array.from({ length: DAYS }, (_, day) => format(addDays(new Date(), day), "yyyy-MM-dd")), []);
  const timesLeftToday = slotStarts(club).some((time) => toMin(time) + slotLength(club) > southernAfricaMinutes());
  const dayOffset = pickedDay ?? (timesLeftToday ? 0 : 1);
  const { data: fetched, isLoading: bookingsLoading, isError: bookingsError, isPaused: bookingsWait, refetch: refetchBookings } = useBookings(days[dayOffset], clubId);
  const bookings = fetched ?? [];
  // The days beside the chosen one, so their times are filled in before you slide to them. Today is for Play now.
  const today = useBookings(days[0], clubId).data;
  // A game ended early still counts until its time has passed: the member sees the court is empty now.
  const nowSlot = slotStarts(club).filter((time) => toMin(time) <= southernAfricaMinutes()).pop();
  const ownToday = (today || []).filter((booking) => isOwnBooking(booking, memberId) && (toMin(booking.end_time) > southernAfricaMinutes() || (!!nowSlot && covers(booking, nowSlot, slotLength(club)))))
    .sort((a, b) => toMin(a.start_time) - toMin(b.start_time))[0];
  const before = useBookings(days[Math.max(0, dayOffset - 1)], clubId).data;
  const after = useBookings(days[Math.min(DAYS - 1, dayOffset + 1)], clubId).data;
  const { data: courtList, isLoading: courtsLoading, isError: courtsError, isPaused: courtsWait, refetch: refetchCourts } = useQuery({
    queryKey: ["courts-list", clubId],
    enabled: !!clubId,
    queryFn: async () => {
      const { data, error } = await supabase.from("courts").select("id, name").eq("club_id", clubId).eq("is_external", false).order("id");
      if (error) throw error;
      return (data || []) as Court[];
    },
  });
  // Without the bookings every court would look free. Old data stays when a refresh fails. Offline the request waits (`isPaused`) and is no error.
  const failed = ((bookingsError || bookingsWait) && !fetched) || ((courtsError || courtsWait) && !courtList);
  // A tapped court opens its window over Home. The page behind it is fetched early, so that the first tap is quick.
  const [tap, setTap] = useState<HomeTap & { at: number } | null>(null), [opening, setOpening] = useState<HomeTap | null>(null);
  useEffect(() => { const early = setTimeout(() => { loadBookings().catch(() => {}); }, 2000); return () => clearTimeout(early); }, []);
  const tappedAt = useRef(0), navigate = useNavigate();
  const openCourt = (next: HomeTap) => {
    if (opening) { if (Date.now() - tappedAt.current > 5000) navigate(courtLink(next)); return; } // a second tap changes nothing, unless it takes very long
    tappedAt.current = Date.now();
    setOpening(next);
    loadBookings().then(() => setTap({ ...next, at: tappedAt.current }), () => window.location.assign(courtLink(next))); // not fetched, such as just after an update: the page itself
  };
  return <MemberCourtStageView club={club} courts={courtList ?? []} bookings={bookings} onRetry={failed ? () => { void refetchBookings(); void refetchCourts(); } : undefined} otherDays={{ [dayOffset - 1]: before, [dayOffset + 1]: after, 0: today }}
    courtsLoading={courtsLoading} bookingsLoading={bookingsLoading} dayOffset={dayOffset} onDayOffsetChange={setDayOffset}
    beforeCourts={beforeCourts} memberId={memberId} simple={simple} startAt={ownToday?.start_time}
    onOpen={openCourt} opening={opening} windows={tap && <Suspense fallback={null}><Bookings key={tap.at} tap={tap} onOpened={() => setOpening(null)} /></Suspense>} />;
}

/** One day's times in the strip, each with a square per court. */
const StripDay = memo(function StripDay({ day, label, times, courts, bookings, slotMinutes, selected, now, onPick }: {
  day: number; label: string; times: string[]; courts: Court[]; bookings?: StageBooking[]; slotMinutes: number;
  selected: string | null; now: string | null; onPick: (day: number, time: string) => void;
}) {
  return <>
    {day > 0 && <h2>{label}</h2>}
    {times.map((time) => (
      <button key={time} type="button" data-day={day} data-time={time} tabIndex={time === selected ? 0 : -1} aria-pressed={time === selected}
        aria-label={selected ? `Show courts at ${time}` : `Show courts at ${time}, ${label}`} onClick={() => onPick(day, time)}>
        <i aria-hidden className={bookings ? undefined : "is-unknown"}>{courts.map((court) => <u key={court.id} className={bookings && bookingsForGridRow(bookings, court.id, time, slotMinutes).length ? "taken" : ""} />)}</i>
        {time === now ? "Now" : time}
      </button>
    ))}
  </>;
});

/** Only where this member pays for lights in the time that is on: its start decides, as in the booking form. A visitor can pay for the booking too, so nothing is promised there. */
function PaysOnlyLights({ club, memberId, time }: Pick<Parameters<typeof MemberCourtStage>[0], "club" | "memberId"> & { time: string }) {
  const { activeMember } = useMemberContext();
  const { data: rules } = useMemberBookingRules(memberId);
  const pays = !!activeMember && activeMember.role !== "visitor"
    && memberLightFeePerHour(rules, club, isPeakSlot(new Date(), time, club)) > 0;
  return pays ? <> You pay only for the lights you use.</> : null;
}

export function MemberCourtStageView({
  club, courts, bookings: dayBookings, otherDays = {}, courtsLoading = false, bookingsLoading = false, onRetry, dayOffset, onDayOffsetChange, beforeCourts, memberId, startAt, simple = false, onOpen, opening, windows,
}: {
  club: any;
  courts: Court[];
  bookings: StageBooking[];
  otherDays?: Record<number, StageBooking[] | undefined>;
  courtsLoading?: boolean;
  bookingsLoading?: boolean;
  /** Set when the courts or bookings could not be fetched: no court is called free then. */
  onRetry?: () => void;
  dayOffset: number;
  onDayOffsetChange: (offset: number) => void;
  beforeCourts?: ReactNode;
  memberId?: string | null;
  startAt?: string | null;
  /** Plain squares instead of the drawings: the member's choice in Customize Home. */
  simple?: boolean;
  /** Opens a court's window here. Without it a court is a link to the Courts page. */
  onOpen?: (tap: HomeTap) => void;
  opening?: HomeTap | null;
  windows?: ReactNode;
}) {
  const [chosenTime, setChosenTime] = useState<string | null>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const slidTo = useRef("");
  const drag = useRef({ on: false, moved: false, x: 0, left: 0 });
  const slotMinutes = slotLength(club);
  const slots = useMemo(() => clubSlotStarts(slotMinutes, club?.booking_open_time, club?.booking_last_slot_time), [slotMinutes, club?.booking_open_time, club?.booking_last_slot_time]);
  const nowMinutes = southernAfricaMinutes();
  const slotsLeft = slots.filter((time) => toMin(time) + slotMinutes > nowMinutes).length;
  const todaySlots = useMemo(() => slots.slice(slots.length - slotsLeft), [slots, slotsLeft]);
  const timesOn = (day: number) => (day === 0 ? todaySlots : slots);
  const nowSlot = todaySlots.find((time) => toMin(time) <= nowMinutes) || null;
  // A game that was ended leaves its court free for the rest of its time, except where bookings are kept in another system.
  const booksElsewhere = !!club?.uses_gobook || (!!club?.external_booking_provider && club.external_booking_provider !== "none");
  const bookings = useMemo(() => (dayOffset || booksElsewhere ? dayBookings : dayBookings.filter((booking) => !hasLeftCourt(booking, nowMinutes))),
    [dayBookings, dayOffset, booksElsewhere, nowMinutes]);
  const todayList = otherDays[0], todayBookings = useMemo(() => (booksElsewhere ? todayList : todayList?.filter((booking) => !hasLeftCourt(booking, nowMinutes))),
    [todayList, booksElsewhere, nowMinutes]);

  const date = addDays(new Date(), dayOffset);
  const dateStr = format(date, "yyyy-MM-dd");
  const dateQuery = `date=${dateStr}`;
  const loading = courtsLoading || bookingsLoading || !!onRetry;
  const bookingsOn = (day: number) => (day === dayOffset ? (loading ? undefined : bookings) : day === 0 ? todayBookings : otherDays[day]);
  // What is left here ended early but can't be booked again: a tournament game, or a club that books elsewhere.
  const isOver = (booking: StageBooking) => toMin(booking.end_time) <= nowMinutes;
  const bookingAt = (courtId: number, time: string, list: StageBooking[] = bookings) => bookingsForGridRow(list, courtId, time, slotMinutes)[0];
  const isOwn = (booking: StageBooking) => isOwnBooking(booking, memberId);

  const dayTimes = timesOn(dayOffset);
  const evening = dayTimes.filter((time) => toMin(time) >= 18 * 60);
  const defaultTime = (startAt && dayTimes.find((time) => toMin(time) + slotMinutes > toMin(startAt)))
    || evening.find((time) => courts.some((court) => !bookingAt(court.id, time))) || evening[0] || dayTimes[0] || "18:00";
  const selected = chosenTime && dayTimes.includes(chosenTime) ? chosenTime : defaultTime;
  const isNow = dayOffset === 0 && selected === nowSlot;
  const ended = dayTimes.length === 0;

  const dayName = (day: number) => (day === 0 ? "Today" : day === 1 ? "Tomorrow" : format(addDays(new Date(), day), "EEEE d MMMM"));
  const freeCount = ended ? 0 : courts.filter((court) => !bookingAt(court.id, selected)).length;
  const ownCourt = courts.find((court) => { const booking = bookingAt(court.id, selected); return booking && isOwn(booking) && !(isNow && isOver(booking)); });
  const count = onRetry ? "No connection" : loading ? "Checking courts…" : ended ? "No more times today" : ownCourt ? `You’re on ${ownCourt.name}` : freeCount ? `${freeCount} ${freeCount === 1 ? "court" : "courts"} free` : "All taken";

  const today = bookingsOn(0);
  const playNowCourt = !onRetry && !!nowSlot && !!today && !today.some((booking) => isOwn(booking) && !isOver(booking) && covers(booking, nowSlot, slotMinutes))
    && courts.find((court) => !bookingAt(court.id, nowSlot, today));

  // Until the next booking on that court, else until the club's last time ends.
  const playNowUntil = playNowCourt && toHHMM(Math.min(...today!.filter((booking) => booking.court_id === playNowCourt.id && toMin(booking.start_time) > nowMinutes)
    .map((booking) => toMin(booking.start_time)), toMin(todaySlots[todaySlots.length - 1]) + slotMinutes));

  // Always the newest version, so the strip's days needn't be drawn again for each slide.
  const pickRef = useRef<(day: number, time: string) => void>(() => {});
  pickRef.current = (day, time) => {
    if (day !== dayOffset) onDayOffsetChange(day);
    setChosenTime(time);
  };
  const pick = useMemo(() => (day: number, time: string) => { slidTo.current = ""; pickRef.current(day, time); }, []);

  const shiftDay = (amount: number) => {
    const day = dayOffset + amount, times = timesOn(day);
    pick(day, times.find((time) => toMin(time) >= toMin(selected)) || times[times.length - 1]);
  };

  // On a wide screen the strip lies still and you pick a time in it. On a phone the time in the middle is the one you see.
  const wide = () => window.matchMedia("(min-width: 768px)").matches;
  const showChosen = useCallback(() => {
    const rail = railRef.current, button = rail?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (!rail || !button) return;
    if (wide() && button.offsetLeft >= rail.scrollLeft && button.offsetLeft + button.offsetWidth <= rail.scrollLeft + rail.clientWidth * 0.94) return;
    rail.scrollLeft = Math.max(0, button.offsetLeft + button.offsetWidth / 2 - rail.clientWidth / 2);
  }, []);
  useEffect(() => {
    if (slidTo.current !== `${dayOffset}|${selected}`) showChosen();
  }, [dayOffset, selected, courts.length, showChosen]);
  // Again when the strip gets its size: Safari can draw it before the styles arrive, and phones are turned sideways.
  useEffect(() => {
    if (!railRef.current || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(showChosen);
    watch.observe(railRef.current);
    return () => watch.disconnect();
  }, [showChosen]);

  const buttons = () => [...(railRef.current?.querySelectorAll<HTMLElement>("button") || [])];
  const onSlide = () => {
    const rail = railRef.current;
    if (!rail || wide()) return;
    const middle = rail.scrollLeft + rail.clientWidth / 2;
    const off = (button: HTMLElement) => Math.abs(button.offsetLeft + button.offsetWidth / 2 - middle);
    const near = buttons().reduce<HTMLElement | null>((best, button) => (!best || off(button) < off(best) ? button : best), null);
    if (!near) return;
    const day = Number(near.dataset.day), time = near.dataset.time!;
    if (day === dayOffset && time === selected) return;
    slidTo.current = `${day}|${time}`;
    pickRef.current(day, time);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    const all = buttons(), next = step && all[all.indexOf(event.target as HTMLElement) + step];
    if (!next) return;
    event.preventDefault();
    next.focus({ preventScroll: true });
    pick(Number(next.dataset.day), next.dataset.time!);
  };
  // Dragging with a mouse; touch screens slide the strip by themselves.
  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType === "mouse" && event.button === 0) drag.current = { on: true, moved: false, x: event.clientX, left: railRef.current!.scrollLeft };
  };
  const onPointerMove = (event: PointerEvent) => {
    const rail = railRef.current, state = drag.current;
    if (!rail || !state.on) return;
    if (!state.moved) {
      if (Math.abs(event.clientX - state.x) <= 5) return;
      state.moved = true;
      rail.setPointerCapture(event.pointerId);
      rail.classList.add("is-dragging");
    }
    if (!wide()) { rail.scrollLeft = state.left - (event.clientX - state.x); return; }
    const under = buttons().find((button) => { const box = button.getBoundingClientRect(); return event.clientX >= box.left && event.clientX < box.right; });
    if (under && under.getAttribute("aria-pressed") !== "true") pick(Number(under.dataset.day), under.dataset.time!);
  };
  const endDrag = () => {
    drag.current.on = false;
    railRef.current?.classList.remove("is-dragging");
  };

  const courtProps = (court: number, time: string, day: string) => {
    const tap: HomeTap = { date: day, court, time };
    return {
      to: courtLink(tap), "aria-busy": (!!opening && opening.court === court && opening.time === time && opening.date === day) || undefined,
      onClick: (event: MouseEvent) => {
        if (!onOpen || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        onOpen(tap);
      },
    };
  };

  return (
    <section className="member-pilot-stage" aria-label="Court bookings">
      <div className="member-pilot-stage-inner">
        {beforeCourts}
        {windows}

        <div className="member-pilot-when">
          <div><span>{dayName(dayOffset)}</span><h1>{isNow ? "Now" : selected}</h1></div>
          <div className="member-pilot-availability">
            <div className="member-pilot-day-arrows">
              <button type="button" aria-label="Day before" disabled={dayOffset <= 0 || timesOn(dayOffset - 1).length === 0} onClick={() => shiftDay(-1)}><ChevronLeft /></button>
              <button type="button" aria-label="Day after" disabled={dayOffset >= DAYS - 1} onClick={() => shiftDay(1)}><ChevronRight /></button>
            </div>
            <p aria-live="polite">{count}</p>
            {!ended && <span>{isNow ? `Until ${ownCourt ? bookingAt(ownCourt.id, selected).end_time.slice(0, 5) : toHHMM(toMin(selected) + slotMinutes)}` : isPeakSlot(date, selected, club) ? "Peak time" : "Off-peak"}</span>}
          </div>
        </div>

        <div className={cn("member-pilot-courts", simple && "is-simple")}>
          {courts.map((court, index) => {
            const booking = loading ? null : bookingAt(court.id, selected);
            const state: CourtState = loading ? "checking" : !booking ? (ended ? "taken" : "free") : booking.is_blocked ? "closed" : isNow && isOver(booking) ? "ended" : isOwn(booking) ? "own" : "taken";
            const other = booking && (booking.club_member_id === memberId ? booking.opponent_name : booking.player_name);
            const names = state === "checking" ? "…" : state === "free" ? "Free"
              : state === "ended" ? "Game ended"
              : state === "closed" ? ["Closed", booking.block_reason].filter(Boolean).join(", ")
              : state === "own" ? ["You", other].filter(Boolean).join(" and ")
              : booking ? [booking.player_name, booking.opponent_name].filter(Boolean).join(" and ") || "Booked" : "Ended";
            return (
              <Link key={court.id} {...(ended ? { to: `/bookings?${dateQuery}` } : courtProps(court.id, selected, format(date, "yyyy-MM-dd")))} className={cn("member-pilot-court", `is-${state}`)}
                aria-label={`${state === "free" ? "Book" : "View"} ${court.name} at ${selected}`}>
                {simple ? <b>{court.name}</b> : <StageCourtArt courtName={court.name} state={ended ? "closed" : state} pose={(Math.floor(toMin(selected) / slotMinutes) + index * 3 + dayOffset) % 4} />}
                <span>{names}</span>
              </Link>
            );
          })}
          {!loading && courts.length === 0 && <p className="member-pilot-empty">No courts have been set up yet.</p>}
        </div>

        <div className="member-pilot-time-strip" role="group" aria-label="Choose a court time" ref={railRef} onScroll={onSlide} onKeyDown={onKeyDown}
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={endDrag}
          onClickCapture={(event) => { if (drag.current.moved) { drag.current.moved = false; event.preventDefault(); event.stopPropagation(); } }}>
          {Array.from({ length: DAYS }, (_, day) => (
            <StripDay key={day} day={day} label={day === 1 ? "Tomorrow" : format(addDays(new Date(), day), "EEEE")} times={timesOn(day)} courts={courts}
              bookings={bookingsOn(day)} slotMinutes={slotMinutes} selected={day === dayOffset ? selected : null} now={day === 0 ? nowSlot : null} onPick={pick} />
          ))}
        </div>

        <div className="member-pilot-stage-actions">
          {onRetry && <><p role="alert">We can’t get the courts now. Check your connection.</p><button type="button" className="member-pilot-button primary" onClick={onRetry}>Try again</button></>}
          {playNowCourt && <p>{playNowCourt.name} is free until {playNowUntil}.{club?.lights_integration_enabled && <PaysOnlyLights club={club} memberId={memberId} time={nowSlot!} />}</p>}
          {playNowCourt && <Link className="member-pilot-button primary" {...courtProps(playNowCourt.id, nowSlot!, format(new Date(), "yyyy-MM-dd"))}>Play now</Link>}
          <Link className="member-pilot-button secondary" to={`/bookings?${dateQuery}`}>See whole day</Link>
        </div>
      </div>
    </section>
  );
}
