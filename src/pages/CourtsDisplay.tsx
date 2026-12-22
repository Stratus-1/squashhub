import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, Maximize } from "lucide-react";
import { rpcExt } from "@/lib/supabase-ext";
import { isPeakSlot, type PeakOverrides } from "@/lib/peak-hours";
import { PeakTimeIndicator } from "@/components/PeakTimeIndicator";
import { ThemeToggle } from "@/components/ThemeToggle";

type Board = {
  club: {
    name: string; logo_url: string | null; slot_minutes: number | null; open_time: string | null; last_slot_time: string | null;
    peak_weekday_start?: string | null; peak_weekday_end?: string | null;
    peak_weekend_start?: string | null; peak_weekend_end?: string | null;
    peak_day_overrides?: PeakOverrides | null;
  };
  contact?: { name: string; phone: string } | null;
  date: string;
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

/** Public full-screen court schedule for today; booking only through the opt-in "Make a booking" sign-in page. */
export default function CourtsDisplay() {
  const { token = "" } = useParams();
  const [now, setNow] = useState(nowSast());
  useEffect(() => { const prevOverflow = document.body.style.overflow; document.body.style.overflow = "hidden"; const i = setInterval(() => setNow(nowSast()), 30000); return () => { clearInterval(i); document.body.style.overflow = prevOverflow; }; }, []);
  const gridRef = useRef<HTMLDivElement>(null);
  const [gridH, setGridH] = useState(0);
  useEffect(() => {
    const el = gridRef.current; if (!el) return;
    const ro = new ResizeObserver(() => setGridH(el.clientHeight)); ro.observe(el); setGridH(el.clientHeight);
    return () => ro.disconnect();
  });
  const { data, isLoading } = useQuery({
    queryKey: ["courts-display", token],
    queryFn: async () => { const { data, error } = await rpcExt("court_display_board", { _token: token }); if (error) throw error; return data as Board | null; },
    refetchInterval: 60000,
  });
  // Club opt-in: members may book from this page after signing in with their member number.
  const { data: bookingState } = useQuery({
    queryKey: ["court-qr-booking-state", token],
    queryFn: async () => { const { data, error } = await rpcExt("court_qr_booking_state", { _display_token: token }); if (error) return { enabled: false }; return (data ?? { enabled: false }) as { enabled: boolean }; },
    enabled: !!token,
    staleTime: 60000,
  });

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

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-background text-foreground flex flex-col p-1.5 gap-1.5 lg:p-4 lg:gap-3 select-none">
      <header className="relative flex flex-col gap-1 overflow-hidden rounded-xl border border-border bg-card/60 px-2 py-1.5 lg:px-5 lg:py-3">
        <span aria-hidden className="absolute inset-y-0 left-0 w-1.5 bg-accent" />
        <div className="flex items-center gap-1.5 lg:gap-4">
          <ClubMark logoUrl={data.club.logo_url} name={data.club.name} />
          <div className="min-w-0 flex-1">
            <h1 className="text-sm leading-tight lg:truncate lg:text-3xl font-extrabold tracking-tight xl:text-4xl">{data.club.name}</h1>
            <p className="text-[10px] text-muted-foreground lg:truncate lg:text-base xl:text-lg">Court bookings · {dateLabel}</p>
          </div>
          <div className="ml-auto flex items-baseline gap-1.5 shrink-0 text-right lg:ml-0 lg:block">
            <div className="text-lg lg:text-5xl font-extrabold tabular-nums text-accent xl:text-6xl">{hhmm(now)}</div>
            <div className="hidden lg:block text-xs uppercase tracking-widest text-muted-foreground">SAST</div>
          </div>
          {/* Dark by default; anyone may switch, remembered on this device. */}
          <ThemeToggle />
          <button aria-label="Full screen" className="shrink-0 p-1 text-muted-foreground hover:text-foreground" onClick={() => document.documentElement.requestFullscreen?.()}>
            <Maximize className="w-4 h-4 lg:w-6 lg:h-6" />
          </button>
        </div>
        {data.contact?.name && data.contact.phone && (
          <p className="text-center text-[11px] font-semibold leading-snug lg:text-base">
            <span className="text-destructive">Urgent queries:</span> contact {data.contact.name},{" "}
            <a href={`tel:${data.contact.phone.replace(/[^\d+]/g, "")}`} className="underline tabular-nums select-text">{data.contact.phone}</a>
          </p>
        )}
        {bookingState?.enabled ? (
          <div className="flex flex-wrap justify-center items-center gap-1.5">
            <Link to={`/courts-display/${token}/book`} className="inline-flex min-h-8 justify-center items-center gap-2 rounded-lg bg-accent px-2 py-1 text-xs font-bold text-accent-foreground lg:w-auto lg:text-base">
              <CalendarDays className="h-4 w-4" /> Make a booking
            </Link>
            <p className="flex items-center justify-center gap-2 text-center text-[10px] font-semibold text-success-foreground lg:text-sm">
              <span aria-hidden className="h-3 w-3 shrink-0 rounded-sm border border-success/60 bg-success/20" />
              Tap a green open slot to make a booking.
            </p>
            <p className="flex items-center justify-center gap-2 text-center text-[10px] font-semibold text-success-foreground lg:text-sm">
              <span aria-hidden className="h-3 w-3 shrink-0 rounded-sm border border-border bg-accent" />
              Tap your existing booking to switch or cancel it.
            </p>
          </div>
        ) : (
          <p className="text-center text-xs font-medium leading-snug text-accent lg:text-sm">
            <span className="font-semibold">View only</span> — To make changes to your booking, please log in to the SquashHub app.
          </p>
        )}
      </header>

      <div ref={gridRef} role="region" aria-label="Court schedule grid" tabIndex={0} className="flex-1 min-h-0 rounded-xl border border-border overflow-auto">
      <div className="flex h-full min-w-0 min-h-[var(--grid-height)]" style={{ "--grid-height": `calc(1.75rem + ${slots.length * MIN_ROW_PX}px)` } as React.CSSProperties}>
        <div className="sticky left-0 z-30 w-10 lg:w-16 shrink-0 flex flex-col border-r border-border bg-background">
          {/* Spacer matching the court header row so hour labels line up with the booking grid. */}
          <div aria-hidden className="sticky top-0 z-20 h-7 lg:h-11 border-b border-border bg-card">&nbsp;</div>
          <div className="flex-1 relative">
            {slots.map((h) => <div key={h} className="absolute left-0 right-0 text-[10px] lg:text-sm leading-none text-muted-foreground px-1 pt-1" style={{ top: pct(h) }}>{hhmm(h)}</div>)}
            {/* End of the final slot, kept inside the frame so it's never clipped. */}
            {showEnd && <div className="absolute left-0 right-0 bottom-0 text-[10px] lg:text-sm leading-none text-muted-foreground px-1 pb-1">{hhmm(end)}</div>}
          </div>
        </div>
        {data.courts.map((c) => (
          <div key={c.id} className="min-w-[64px] lg:min-w-0 flex-1 flex flex-col border-r border-border last:border-r-0">
            <div className="sticky top-0 z-20 flex h-7 lg:h-11 items-center justify-center text-center font-semibold text-[11px] lg:text-xl border-b border-border bg-card truncate px-2" title={c.name}>{c.name}</div>
            <div className="flex-1 relative">
              {data.bookings.filter((b) => b.court_id === c.id).map((b, i) => {
                const s = toMin(b.start), e = toMin(b.end), live = now >= s && now < e, past = now >= e;
                const cls = `absolute left-1 right-1 rounded-md px-1 py-0.5 overflow-hidden border flex items-center ${live ? "bg-primary text-primary-foreground border-primary" : past ? "bg-muted text-muted-foreground border-border opacity-60" : "bg-accent text-accent-foreground border-border"}`;
                const style = { top: pct(s), height: `calc(${((e - s) / span) * 100}% - 2px)` };
                const name = <div className="text-[10px] leading-tight font-medium truncate lg:line-clamp-none lg:text-base lg:truncate">{b.label || "Booked"}</div>;
                // With bookings switched on, a booking that has not ended opens the member login; only its own member can then move or cancel it.
                return bookingState?.enabled && !past ? (
                  <Link key={i} to={`/courts-display/${token}/book?manage=1&court=${c.id}&time=${b.start.slice(0, 5)}`}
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
                return bookingState?.enabled && isOpenSlot(data.bookings, c.id, h, slot, now) ? (
                  <Link key={h} to={`/courts-display/${token}/book?court=${c.id}&time=${hhmm(h)}`} aria-label={`Book ${c.name} at ${hhmm(h)}`}
                    title={`Open slot — click to book ${c.name} at ${hhmm(h)}`}
                    className={`${cls} group cursor-pointer border-success/40 bg-success/15 text-success-foreground transition-colors hover:bg-success/25 focus-visible:bg-success/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-success`} style={style}>
                    {peak}
                    <span className="absolute inset-0 flex items-center justify-center gap-1 overflow-hidden px-1 text-[10px] lg:text-xs font-semibold text-foreground">
                      <CalendarDays aria-hidden className="hidden h-3 w-3 shrink-0 lg:block" /> Open
                    </span>
                  </Link>
                ) : (
                  <div key={h} className={`${cls} pointer-events-none`} style={style}>{peak}</div>
                );
              })}
              {now >= start && now <= end && <div className="absolute left-0 right-0 h-0.5 bg-destructive z-10" style={{ top: pct(now) }} />}
            </div>
          </div>
        ))}
      </div>
      </div>
    </div>
  );
}
