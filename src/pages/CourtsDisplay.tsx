import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, Grid2X2, Maximize, RefreshCw } from "lucide-react";
import { rpcExt } from "@/lib/supabase-ext";
import { isPeakSlot, type PeakOverrides } from "@/lib/peak-hours";
import { PilotCourtArtwork } from "@/components/MemberCourtStage";
import { PeakTimeIndicator } from "@/components/PeakTimeIndicator";
import { ThemeToggle } from "@/components/ThemeToggle";
import { applyPendingUpdate, hasPendingUpdate, SW_UPDATE_EVENT } from "@/lib/pwa-update";
import { cn } from "@/lib/utils";

type Board = {
  club: {
    name: string; logo_url: string | null; slot_minutes: number | null; open_time: string | null; last_slot_time: string | null;
    peak_weekday_start?: string | null; peak_weekday_end?: string | null;
    peak_weekend_start?: string | null; peak_weekend_end?: string | null;
    peak_day_overrides?: PeakOverrides | null;
  };
  contact?: { name: string; phone: string } | null;
  date: string;
  /** The club's current day; absent on older responses, where the board is always today. */
  today?: string;
  courts: { id: number; name: string }[];
  bookings: { court_id: number; start: string; end: string; type: string | null; label: string }[];
};

/** Smallest readable slot row; shorter screens scroll inside the board instead of hiding rows. */
const MIN_ROW_PX = 22;
const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const nowSast = () => { const d = new Date(new Date().toLocaleString("en-US", { timeZone: "Africa/Johannesburg" })); return d.getHours() * 60 + d.getMinutes(); };

/** Slot rows for the board: every configured slot start, plus the full end of the final slot. */
export function displayGrid(data: Pick<Board, "club" | "bookings">) {
  const raw = Number(data.club.slot_minutes);
  const slot = Number.isFinite(raw) && raw >= 5 && raw <= 240 ? raw : 60;
  const times = data.bookings.flatMap((b) => [toMin(b.start), toMin(b.end)]);
  const openMin = data.club.open_time ? toMin(data.club.open_time) : times.length ? Math.min(...times) : 6 * 60;
  const lastStart = data.club.last_slot_time ? toMin(data.club.last_slot_time) : null;
  let start = openMin;
  let end = lastStart != null && lastStart >= openMin ? lastStart + slot : times.length ? Math.max(...times) : openMin + 16 * 60;
  // Extend (in whole slots, keeping the club's slot alignment) for any booking outside the configured day.
  if (times.length) {
    const lo = Math.min(...times), hi = Math.max(...times);
    while (start > lo) start -= slot;
    while (end < hi) end += slot;
  }
  end = Math.max(end, start + slot);
  const slots: number[] = [];
  for (let t = start; t < end; t += slot) slots.push(t);
  return { slot, start, end, slots };
}

/** A slot a member could still book from the board: nothing overlaps it and it has not ended. */
export function isOpenSlot(bookings: Board["bookings"], courtId: number, startMin: number, slot: number, nowMin: number) {
  if (startMin + slot <= nowMin) return false;
  return !bookings.some((b) => b.court_id === courtId && toMin(b.start) < startMin + slot && toMin(b.end) > startMin);
}

const GENERIC_WORDS = /^(squash|squashing|club|tc|tennis|racket|sports|association|federation|academy)$/i;

/** Short club monogram used when the club has no logo on file. */
function clubMonogram(name: string) {
  const words = name.split(/\s+/).filter(Boolean);
  const meaningful = words.filter((w) => !GENERIC_WORDS.test(w.replace(/[^\w]/g, "")));
  const source = meaningful.length ? meaningful : words;
  if (source.length === 1) return source[0].replace(/[^\w]/g, "").slice(0, 2).toUpperCase();
  const monogram = source.slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("");
  return monogram || name.slice(0, 2).toUpperCase();
}

/** Club badge: the uploaded logo on a light tile so dark logos stay readable, or a monogram. */
function ClubMark({ logoUrl, name }: { logoUrl: string | null; name: string }) {
  const [broken, setBroken] = useState(false);
  if (logoUrl && !broken) {
    return <img src={logoUrl} alt={`${name} logo`} onError={() => setBroken(true)}
      className="h-8 w-8 lg:h-16 lg:w-16 shrink-0 rounded-xl border border-border bg-white/95 p-1.5 object-contain" />;
  }
  return <div aria-hidden className="grid h-8 w-8 lg:h-16 lg:w-16 shrink-0 place-items-center rounded-xl bg-accent text-sm lg:text-2xl font-extrabold text-accent-foreground">
    {clubMonogram(name)}
  </div>;
}

/** How far ahead the public board can be browsed: today plus the next seven days. */
export const DISPLAY_DAYS_AHEAD = 7;
export function displayDays(today: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today || "");
  if (!m) return [];
  const start = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Array.from({ length: DISPLAY_DAYS_AHEAD + 1 }, (_, i) => new Date(start + i * 86_400_000).toISOString().slice(0, 10));
}
const validDate = (value: string | null) => (value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null);

/** One-day-at-a-time browsing, shared by Now and the whole-day schedule. */
function DayRail({ today, selected }: { today: string; selected: string; compact?: boolean }) {
  const [, setSearchParams] = useSearchParams();
  const days = displayDays(today);
  const index = days.indexOf(selected);
  const choose = (day?: string) => day && setSearchParams((previous) => {
    const next = new URLSearchParams(previous);
    next.delete("time");
    if (day === today) next.delete("date"); else next.set("date", day);
    return next;
  }, { replace: true });
  return (
    <div className="member-pilot-day-arrows" role="group" aria-label="Choose a day">
      <button type="button" aria-label="Previous day" disabled={index <= 0} onClick={() => choose(days[index - 1])}><ChevronLeft /></button>
      <button type="button" aria-label="Next day" disabled={index < 0 || index >= days.length - 1} onClick={() => choose(days[index + 1])}><ChevronRight /></button>
    </div>
  );
}

/** Selected slot for the Now view: a requested aligned slot, otherwise the slot containing now. */
/** How long the whole-day schedule or another chosen time stays up untouched before returning to Now. */
export const IDLE_RETURN_MS = 60_000;
export function selectedDisplaySlot(slots: number[], nowMin: number, requested?: string | null) {
  const requestedMin = requested && /^\d{2}:\d{2}$/.test(requested) ? toMin(requested) : NaN;
  if (slots.includes(requestedMin)) return requestedMin;
  return [...slots].reverse().find((t) => t <= nowMin) ?? slots[0] ?? nowMin;
}


/** Shared logo-coloured presentation over the unchanged public board data. */
function CourtNowView({ data, token, now, slot, slots, bookingEnabled, onWholeDay, refreshControl }: {
  data: Board; token: string; now: number; slot: number; slots: number[]; bookingEnabled: boolean; onWholeDay: () => void; refreshControl: ReactNode;
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get("time");
  const currentSlot = selectedDisplaySlot(slots, now);
  const selected = selectedDisplaySlot(slots, now, requested);
  const selectedIndex = Math.max(0, slots.indexOf(selected));
  const railRef = useRef<HTMLDivElement>(null);
  const selectedButtonRef = useRef<HTMLButtonElement>(null);
  const boardDate = new Date(data.date + "T12:00:00");
  const today = data.today ?? data.date, isToday = data.date === today;
  // On another day nothing is live or over yet, so the clock only applies to today.
  const liveNow = isToday ? now : -1;
  const dateQuery = isToday ? "" : `&date=${data.date}`;
  const peak = isPeakSlot(boardDate, hhmm(selected), data.club);
  const bookingAt = (courtId: number) => data.bookings.find((b) =>
    b.court_id === courtId && toMin(b.start) < selected + slot && toMin(b.end) > selected);
  const freeCount = data.courts.filter((c) => isOpenSlot(data.bookings, c.id, selected, slot, liveNow)).length;

  useEffect(() => {
    const rail = railRef.current, button = selectedButtonRef.current;
    if (!rail || !button) return;
    const centre = () => { rail.scrollLeft = Math.max(0, button.offsetLeft - rail.clientWidth / 2 + button.clientWidth / 2); };
    centre();
    const observer = new ResizeObserver(centre); observer.observe(rail);
    return () => observer.disconnect();
  }, [selected]);

  const chooseTime = (value: number | null) => {
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      next.delete("view");
      // "Now" always means today, right now.
      if (value == null) next.delete("date");
      if (value == null || value === currentSlot) next.delete("time");
      else next.set("time", hhmm(value));
      return next;
    }, { replace: true });
  };

  return (
    <main className="member-pilot-stage external-court-stage min-h-0 flex-1 overflow-y-auto">
      <div className="member-pilot-stage-inner">
        <section aria-label={`Courts at ${hhmm(selected)}`}>
          <div className="member-pilot-when">
            <div className="min-w-0">
              <span>{!isToday ? boardDate.toLocaleDateString("en-ZA", { weekday: "long", day: "numeric", month: "long" }) : selected === currentSlot ? "Now" : "Today"}</span>
              <h2 className="external-court-clock">{hhmm(selected)}</h2>
            </div>
            <div className="member-pilot-availability">
              <div className="external-court-browse">{refreshControl}<DayRail today={today} selected={data.date} /></div>
              <p className="external-court-free-count">{freeCount} {freeCount === 1 ? "court" : "courts"} free</p>
              {peak && <p className="mt-1 flex items-center justify-end gap-1.5 text-xs text-primary-foreground/70"><span aria-hidden className="rounded bg-accent px-1 py-0.5 text-[9px] font-extrabold text-accent-foreground">P</span> Peak time</p>}
              <p className="mt-1 hidden text-xs text-primary-foreground/60 sm:block">{slot} minute slots</p>
            </div>
          </div>

          <div className="member-pilot-courts">
            {data.courts.map((court) => {
              const booking = bookingAt(court.id);
              const free = isOpenSlot(data.bookings, court.id, selected, slot, liveNow);
              const ended = selected + slot <= liveNow || (!!booking && toMin(booking.end) <= liveNow);
              const live = !!booking && liveNow >= toMin(booking.start) && liveNow < toMin(booking.end);
              const canBook = bookingEnabled && free;
              const canManage = bookingEnabled && !!booking && !ended;
              const label = booking?.label || (free ? "Free" : ended ? "Ended" : "Booked");
              const detail = booking
                ? `${live ? "Playing now" : ended ? "Finished" : "Booked"} · ${booking.start.slice(0, 5)}–${booking.end.slice(0, 5)}`
                : free ? (bookingEnabled ? "Tap to book" : "Available") : "Not available";
              const cardClass = cn("member-pilot-court", free && "is-free", ended && "is-ended");
              const content = <>
                <PilotCourtArtwork courtName={court.name} occupied={!free} />
                <span title={label}>{label}</span>
                <small className="external-court-detail">{detail}</small>
              </>;
              if (canBook) return (
                <Link key={court.id} to={`/courts-display/${token}/book?court=${court.id}&time=${hhmm(selected)}${dateQuery}`}
                  aria-label={`Book ${court.name} at ${hhmm(selected)}`} className={cardClass}>{content}</Link>
              );
              if (canManage && booking) return (
                <Link key={court.id} to={`/courts-display/${token}/book?manage=1&court=${court.id}&time=${booking.start.slice(0, 5)}${dateQuery}`}
                  aria-label={`Move or cancel the ${booking.start.slice(0, 5)} booking on ${court.name}`} className={cardClass}>{content}</Link>
              );
              return <div key={court.id} className={cardClass}>{content}</div>;
            })}
          </div>
        </section>

        <section aria-label="Choose a court time" className="external-court-times">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button type="button" aria-label="Previous time" disabled={selectedIndex <= 0} onClick={() => chooseTime(slots[selectedIndex - 1])}
              className="grid h-10 w-9 shrink-0 place-items-center rounded-full border border-primary-foreground/20 text-primary-foreground transition hover:border-accent hover:text-accent disabled:opacity-30">
              <ChevronLeft className="h-5 w-5" />
            </button>
            <div ref={railRef} className="member-pilot-time-strip">
              <button type="button" onClick={() => chooseTime(null)} aria-pressed={!requested && isToday}
                className={cn("flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold", !requested && isToday ? "border-accent bg-accent text-accent-foreground" : "border-primary-foreground/15 text-primary-foreground/75 hover:border-accent")}>
                <Clock3 className="h-4 w-4" /> Now
              </button>
              {slots.map((time) => {
                const active = selected === time;
                return (
                  <button key={time} ref={active ? selectedButtonRef : undefined} type="button" aria-label={`Show courts at ${hhmm(time)}`} aria-pressed={active}
                    onClick={() => chooseTime(time)}>
                    <i aria-hidden>{data.courts.map((court) => <u key={court.id} className={!isOpenSlot(data.bookings, court.id, time, slot, liveNow) ? "taken" : ""} />)}</i>
                    {hhmm(time)}
                  </button>
                );
              })}
            </div>
            <button type="button" aria-label="Next time" disabled={selectedIndex >= slots.length - 1} onClick={() => chooseTime(slots[selectedIndex + 1])}
              className="grid h-10 w-9 shrink-0 place-items-center rounded-full border border-primary-foreground/20 text-primary-foreground transition hover:border-accent hover:text-accent disabled:opacity-30">
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        </section>

        <div className="member-pilot-stage-actions">
          {bookingEnabled && (
            <Link to={`/courts-display/${token}/book${isToday ? "" : `?date=${data.date}`}`} className="member-pilot-button primary">
              <CalendarDays className="h-4 w-4" /> Book a court
            </Link>
          )}
          <button type="button" onClick={onWholeDay} className="member-pilot-button secondary">
            <Grid2X2 className="h-4 w-4 text-accent" /> See whole day
          </button>
        </div>
        <p className="text-center text-xs leading-relaxed text-primary-foreground/60">Choose a day and time, then tap a free court. Tap your own booking to switch courts or cancel.</p>
      </div>
    </main>
  );
}

/** Public full-screen court schedule for today; booking only through the opt-in "Make a booking" sign-in page. */
export default function CourtsDisplay() {
  const { token = "" } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const [now, setNow] = useState(nowSast());
  useEffect(() => { const prevOverflow = document.body.style.overflow; document.body.style.overflow = "hidden"; const i = setInterval(() => setNow(nowSast()), 30000); return () => { clearInterval(i); document.body.style.overflow = prevOverflow; }; }, []);
  const gridRef = useRef<HTMLDivElement>(null);
  const [gridH, setGridH] = useState(0);
  useEffect(() => {
    const el = gridRef.current; if (!el) return;
    const ro = new ResizeObserver(() => setGridH(el.clientHeight)); ro.observe(el); setGridH(el.clientHeight);
    return () => ro.disconnect();
  });
  const requestedDate = validDate(searchParams.get("date"));
  const { data, isLoading, isFetching: fetchingBoard, refetch: refetchBoard } = useQuery({
    queryKey: ["courts-display", token, requestedDate],
    queryFn: async () => { const { data, error } = await rpcExt("court_display_board", requestedDate ? { _token: token, _date: requestedDate } : { _token: token }); if (error) throw error; return data as Board | null; },
    refetchInterval: 60000,
    // Keep the day on screen while the next one loads, so changing day never flashes blank.
    placeholderData: (previous: Board | null | undefined) => previous,
  });
  // Club opt-in: members may book from this page after signing in with their member number.
  const { data: bookingState, isFetching: fetchingBookingState, refetch: refetchBookingState } = useQuery({
    queryKey: ["court-qr-booking-state", token],
    queryFn: async () => { const { data, error } = await rpcExt("court_qr_booking_state", { _display_token: token }); if (error) throw error; return (data ?? { enabled: false }) as { enabled: boolean }; },
    enabled: !!token,
    staleTime: 60000,
    refetchInterval: 300000,
  });

  // Preload the booking screen while the board is open so tapping a free court opens immediately,
  // even if a new app version was published while this screen sat open.
  useEffect(() => {
    if (bookingState?.enabled) void import("./CourtQrBooking").catch(() => {});
  }, [bookingState?.enabled]);

  // Refresh the clock and slots straight away when a sleeping tab or screen wakes up.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "hidden") return;
      setNow(nowSast());
      void refetchBoard?.();
      void refetchBookingState?.();
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [refetchBoard, refetchBookingState]);

  // The Now view is the resting state: after a minute without a touch, click, key or scroll
  // on the whole-day schedule, another chosen time or another day, the display returns to Now.
  const awayFromNow = searchParams.get("view") === "day" || searchParams.has("time") || searchParams.has("date");
  // Public court screens hide the update banner; apply a waiting published update once resting on Now.
  useEffect(() => {
    if (awayFromNow) return;
    const apply = () => { if (hasPendingUpdate()) void applyPendingUpdate(); };
    apply();
    window.addEventListener(SW_UPDATE_EVENT, apply);
    return () => window.removeEventListener(SW_UPDATE_EVENT, apply);
  }, [awayFromNow]);
  useEffect(() => {
    if (!awayFromNow) return;
    let timer: ReturnType<typeof setTimeout>;
    const restart = () => {
      clearTimeout(timer);
      timer = setTimeout(() => setSearchParams((previous) => {
        const next = new URLSearchParams(previous); next.delete("view"); next.delete("time"); next.delete("date"); return next;
      }, { replace: true }), IDLE_RETURN_MS);
    };
    const events = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, restart, { passive: true }));
    restart();
    return () => { clearTimeout(timer); events.forEach((e) => window.removeEventListener(e, restart)); };
  }, [awayFromNow, searchParams, setSearchParams]);

  if (isLoading) return <div className="min-h-screen bg-background" />;
  if (!data) return <div className="min-h-screen bg-background text-foreground grid place-items-center text-xl">This display link is not valid or has been disabled.</div>;

  // Grid follows the club's real booking slots: any slot length, aligned to the club's opening
  // time, running through the END of the last configured slot (e.g. 21:45 slot -> 22:30).
  const { slot, start, end, slots } = displayGrid(data);
  const span = end - start;
  // Room for the closing-time label only when rows are tall enough not to overlap the last start label.
  const showEnd = gridH > 0 && (gridH - 44) / Math.max(slots.length, 1) >= 36;
  const pct = (m: number) => `${((m - start) / span) * 100}%`;
  const boardDate = new Date(data.date + "T12:00:00");
  const dateLabel = boardDate.toLocaleDateString("en-ZA", { weekday: "long", day: "numeric", month: "long" });
  const nowView = searchParams.get("view") !== "day";
  const today = data.today ?? data.date, isToday = data.date === today;
  const liveNow = isToday ? now : -1;
  const dateQuery = isToday ? "" : `&date=${data.date}`;
  const showWholeDay = () => setSearchParams((previous) => {
    const next = new URLSearchParams(previous); next.set("view", "day"); next.delete("time"); return next;
  });
  const showNow = () => setSearchParams((previous) => {
    const next = new URLSearchParams(previous); next.delete("view"); next.delete("time"); next.delete("date"); return next;
  });
  const refreshing = fetchingBoard || fetchingBookingState;
  const refreshDisplay = () => {
    setNow(nowSast());
    void refetchBoard();
    void refetchBookingState();
  };
  const refreshControl = (
    <button type="button" onClick={refreshDisplay} disabled={refreshing} aria-label="Refresh court bookings" aria-busy={!!refreshing} className="inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-accent/60 px-2 text-xs font-bold text-primary-foreground hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60 lg:px-3 lg:text-sm">
      <RefreshCw className={cn("h-4 w-4 text-accent", refreshing && "animate-spin")} /> Refresh
    </button>
  );
  const dayControls = (
    <div className="flex min-w-0 items-center gap-2">
      <button type="button" onClick={showNow} className="inline-flex min-h-9 shrink-0 items-center justify-center gap-2 rounded-lg border border-accent/60 px-2 py-1 text-xs font-bold text-primary-foreground lg:px-3 lg:text-sm">
        <Clock3 className="h-4 w-4 text-accent" /> Now view
      </button>
      <span className="ml-auto text-sm font-semibold">{dateLabel}</span>
      <DayRail today={today} selected={data.date} />
      {refreshControl}
    </div>
  );

  return (
    <div className={cn("member-pilot external-court-display fixed inset-0 z-[60] flex select-none flex-col gap-1.5 overflow-hidden p-1.5 lg:gap-3 lg:p-4", "bg-landing-navy text-primary-foreground")}>
      <header className={cn("relative flex flex-col gap-1 overflow-hidden rounded-xl border px-2 py-1.5 lg:px-5 lg:py-3", "border-primary-foreground/10 bg-landing-navy text-primary-foreground")}>
        <span aria-hidden className="absolute inset-y-0 left-0 w-1.5 bg-accent" />
        <div className="flex items-center gap-1.5 lg:gap-4">
          <ClubMark logoUrl={data.club.logo_url} name={data.club.name} />
          <div className="min-w-0 flex-1">
            <h1 className="text-sm font-extrabold leading-tight tracking-tight lg:truncate lg:text-3xl xl:text-4xl">{data.club.name}</h1>
            <p className={cn("text-[10px] lg:truncate lg:text-base xl:text-lg", "text-primary-foreground/60")}>Court bookings · {dateLabel}</p>
          </div>
          <div className="ml-auto flex shrink-0 items-baseline gap-1.5 text-right lg:ml-0 lg:block">
            <div className="text-lg font-extrabold tabular-nums text-accent lg:text-5xl xl:text-6xl">{hhmm(now)}</div>
            <div className={cn("hidden text-xs uppercase tracking-widest lg:block", "text-primary-foreground/55")}>SAST</div>
          </div>
          {/* Dark by default; anyone may switch, remembered on this device. */}
          <div className="[&_button]:text-primary-foreground"><ThemeToggle /></div>
          <button aria-label="Full screen" className={cn("shrink-0 p-1", "text-primary-foreground/65 hover:text-accent")} onClick={() => document.documentElement.requestFullscreen?.()}>
            <Maximize className="h-4 w-4 lg:h-6 lg:w-6" />
          </button>
        </div>
        {data.contact?.name && data.contact.phone && (
          <p className="text-center text-[11px] font-semibold leading-snug lg:text-base">
            <span className="text-destructive">Urgent queries:</span> contact {data.contact.name},{" "}
            <a href={`tel:${data.contact.phone.replace(/[^\d+]/g, "")}`} className="underline tabular-nums select-text">{data.contact.phone}</a>
          </p>
        )}
        {bookingState?.enabled ? (
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <Link to={`/courts-display/${token}/book${isToday ? "" : `?date=${data.date}`}`} className="inline-flex min-h-8 items-center justify-center gap-2 rounded-lg bg-accent px-2 py-1 text-xs font-bold text-accent-foreground lg:w-auto lg:text-base">
              <CalendarDays className="h-4 w-4" /> Make a booking
            </Link>
            <p className="flex items-center justify-center gap-2 text-center text-[10px] font-semibold text-primary-foreground/75 lg:text-sm">
              <span aria-hidden className="h-3 w-3 shrink-0 rounded-sm border border-accent bg-accent/25" />
              {nowView ? "Tap a free court to book." : "Tap an amber open slot to make a booking."} Tap your booking to switch or cancel it.
            </p>
          </div>
        ) : (
          <p className="text-center text-xs font-medium leading-snug text-accent lg:text-sm">
            <span className="font-semibold">View only</span> — To make changes to your booking, please log in to the SquashHub app.
          </p>
        )}
      </header>

      {nowView ? (
        <CourtNowView data={data} token={token} now={now} slot={slot} slots={slots} bookingEnabled={!!bookingState?.enabled} onWholeDay={showWholeDay} refreshControl={refreshControl} />
      ) : (
      <>
      <div className="px-3 py-1 sm:px-5 lg:px-8">{dayControls}</div>
      <div ref={gridRef} role="region" aria-label="Court schedule grid" tabIndex={0} className="min-h-0 flex-1 overflow-auto rounded-xl border border-border bg-background text-foreground">
      <div className="flex h-full min-h-[var(--grid-height)] min-w-0" style={{ "--grid-height": `calc(1.75rem + ${slots.length * MIN_ROW_PX}px)` } as React.CSSProperties}>
        <div className="sticky left-0 z-30 flex w-10 shrink-0 flex-col border-r border-border bg-background lg:w-16">
          {/* Spacer matching the court header row so hour labels line up with the booking grid. */}
          <div aria-hidden className="sticky top-0 z-20 h-7 border-b border-border bg-card lg:h-11">&nbsp;</div>
          <div className="relative flex-1">
            {slots.map((h) => <div key={h} className="absolute left-0 right-0 px-1 pt-1 text-[10px] leading-none text-muted-foreground lg:text-sm" style={{ top: pct(h) }}>{hhmm(h)}</div>)}
            {/* End of the final slot, kept inside the frame so it's never clipped. */}
            {showEnd && <div className="absolute bottom-0 left-0 right-0 px-1 pb-1 text-[10px] leading-none text-muted-foreground lg:text-sm">{hhmm(end)}</div>}
          </div>
        </div>
        {data.courts.map((c) => (
          <div key={c.id} className="flex min-w-[64px] flex-1 flex-col border-r border-border last:border-r-0 lg:min-w-0">
            <div className="sticky top-0 z-20 flex h-7 items-center justify-center truncate border-b border-border bg-card px-2 text-center text-[11px] font-semibold lg:h-11 lg:text-xl" title={c.name}>{c.name}</div>
            <div className="relative flex-1">
              {data.bookings.filter((b) => b.court_id === c.id).map((b, i) => {
                const s = toMin(b.start), e = toMin(b.end), live = liveNow >= s && liveNow < e, past = liveNow >= e;
                const cls = `absolute left-1 right-1 rounded-md px-1 py-0.5 overflow-hidden border flex items-center ${live ? "bg-primary text-primary-foreground border-primary" : past ? "bg-muted text-muted-foreground border-border opacity-60" : "bg-accent text-accent-foreground border-border"}`;
                const style = { top: pct(s), height: `calc(${((e - s) / span) * 100}% - 2px)` };
                const name = <div className="truncate text-[10px] font-medium leading-tight lg:line-clamp-none lg:truncate lg:text-base">{b.label || "Booked"}</div>;
                // With bookings switched on, a booking that has not ended opens the member login; only its own member can then move or cancel it.
                return bookingState?.enabled && !past ? (
                  <Link key={i} to={`/courts-display/${token}/book?manage=1&court=${c.id}&time=${b.start.slice(0, 5)}${dateQuery}`}
                    aria-label={`Move or cancel the ${b.start.slice(0, 5)} booking on ${c.name}`} title={`${b.label || "Booked"} — your booking? Click to move or cancel it`}
                    className={`${cls} z-[5] cursor-pointer hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`} style={style}>{name}</Link>
                ) : (
                  <div key={i} title={b.label || "Booked"} className={cls} style={style}>{name}</div>
                );
              })}
              {slots.map((h) => {
                const cls = `absolute left-0 right-0 border-t ${h % 60 === 0 ? "border-border" : "border-border/40"}`;
                const style = { top: pct(h), height: `${(slot / span) * 100}%` };
                const peak = isPeakSlot(boardDate, hhmm(h), data.club) && <PeakTimeIndicator />;
                // With bookings switched on, an open slot that has not ended opens the member login for that court and time.
                return bookingState?.enabled && isOpenSlot(data.bookings, c.id, h, slot, liveNow) ? (
                  <Link key={h} to={`/courts-display/${token}/book?court=${c.id}&time=${hhmm(h)}${dateQuery}`} aria-label={`Book ${c.name} at ${hhmm(h)}`}
                    title={`Open slot — click to book ${c.name} at ${hhmm(h)}`}
                    className={cn(cls, "group cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset", "border-accent/50 bg-accent/15 text-accent-foreground hover:bg-accent/25 focus-visible:bg-accent/25 focus-visible:ring-accent")} style={style}>
                    {peak}
                    <span className="absolute inset-0 flex items-center justify-center gap-1 overflow-hidden px-1 text-[10px] font-semibold text-foreground lg:text-xs">
                      <CalendarDays aria-hidden className="hidden h-3 w-3 shrink-0 lg:block" /> Open
                    </span>
                  </Link>
                ) : (
                  <div key={h} className={`${cls} pointer-events-none`} style={style}>{peak}</div>
                );
              })}
              {isToday && now >= start && now <= end && <div className="absolute left-0 right-0 z-10 h-0.5 bg-destructive" style={{ top: pct(now) }} />}
            </div>
          </div>
        ))}
      </div>
      </div>
      </>
      )}
    </div>
  );
}
