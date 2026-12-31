import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { addDays, format, isSameDay, startOfDay } from "date-fns";
import { ChevronLeft, ChevronRight, Mail } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAppOpening } from "@/lib/app-opening";
import { southernAfricaMinutes, southernAfricaToday } from "@/lib/member-pilot";
import { bookingGridLabel, countFree, freeTournamentSlotLabel, isClosed, isFreeTournamentBlock, type CourtDay, type DayBooking, type FreeSlot, type TakenBlock } from "@/lib/bookings/court-day";
import type { SlotWatch } from "@/lib/bookings/slot-watch";
import { watchForBooking } from "@/lib/bookings/slot-watch";
import { isPeakSlot, toHHMM, toMin } from "@/lib/peak-hours";
import { cn } from "@/lib/utils";

const NOON = 12 * 60, EVENING = 17 * 60, AFTER_WORK = 18 * 60;
const dayKey = (day: Date) => format(day, "yyyy-MM-dd");
const dayTitle = (day: Date, today: Date) =>
  isSameDay(day, today) ? "Today" : isSameDay(day, addDays(today, 1)) ? "Tomorrow" : isSameDay(day, addDays(today, -1)) ? "Yesterday" : format(day, "EEEE");

/** Minutes since midnight at the club, also on a device set to another country: a day that has passed is all over, one to come has not begun. */
export function minutesInto(day: Date, now = new Date()): number {
  const today = southernAfricaToday(now);
  if (dayKey(day) === today) return southernAfricaMinutes(now);
  return dayKey(day) < today ? Infinity : -1;
}
const jumpTo = (time: string) => {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.getElementById(`court-time-${time}`)?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
};

type Court = { id: number; name: string };
type Shared = {
  day: Date; club: any; courts: Court[]; courtDays: CourtDay[]; memberId?: string | null;
  onFree: (courtId: number, time: string) => void; onBooking: (booking: DayBooking) => void;
  /** Set on a day past the club's limit: says when it opens, and no time can be booked. */
  notOpenYet?: string | null;
};

/** The member plays in it, whether they booked it or their partner did. */
export const playsIn = (booking: DayBooking, memberId?: string | null) =>
  !!memberId && !isClosed(booking) && booking.source !== "club_event" && [booking.club_member_id, booking.opponent_member_id].includes(memberId);

/** Every booking in the days you can choose, only to count free evenings and mark your own days. */
function useDaysAhead(clubId: string | undefined, days: Date[]) {
  const from = dayKey(days[0]), to = dayKey(days[days.length - 1]);
  const { data } = useQuery({
    queryKey: ["bookings", "days-ahead", clubId, from, to],
    enabled: !!clubId,
    queryFn: async () => {
      const { data: rows, error } = await supabase.from("bookings")
        .select("id, date, court_id, start_time, end_time, club_member_id, opponent_member_id, source, booking_type")
        .eq("club_id", clubId!).eq("status", "active").gte("date", from).lte("date", to).order("date").limit(1000);
      if (error) throw error;
      return (rows || []) as unknown as DayBooking[];
    },
  });
  return useMemo(() => {
    if (!data) return null;
    // The database hands out 1,000 rows at most: a day that may be cut off has no count.
    const complete = data.length < 1000 ? "9999" : String(data[data.length - 1].date);
    return (day: string) => (day < complete ? data.filter((booking) => booking.date === day) : null);
  }, [data]);
}

/** The chosen day: your own games, a time to book, where the gaps are, and the days to choose from. */
export function MemberCourtsTop({
  day, club, courts, courtDays, memberId, onFree, onBooking, onDay, daysAhead, canGoOn, times, slotMinutes, loading: fetching, onRetry, bookable, champsDays, notice, picker, actions, publicBoard, nowMinutes, notOpenYet,
}: Shared & {
  onDay: (day: Date) => void; daysAhead: number; canGoOn: boolean; times: string[]; slotMinutes: number; loading: boolean;
  /** Set when the bookings could not be fetched: nothing is called free then. */ onRetry?: () => void;
  /** False where a free time cannot be booked from this page. */
  bookable: boolean;
  /** Days on which only the championship's reserved times can be booked. */
  champsDays: string[];
  notice?: ReactNode; picker?: ReactNode; actions?: ReactNode;
  /** Anonymous QR board: no claim about this viewer’s own bookings. */ publicBoard?: boolean;
  /** Public board supplies the club-local clock. */ nowMinutes?: number;
}) {
  const loading = fetching || !!onRetry;
  const today = startOfDay(new Date());
  const now = nowMinutes ?? minutesInto(day);
  const days = Array.from({ length: daysAhead }, (_, offset) => addDays(today, offset));
  const bookingsOn = useDaysAhead(club?.id, days);
  const courtIds = courts.map((court) => court.id);
  const tabs = useRef<HTMLDivElement>(null);
  const shown = dayKey(day);
  useEffect(() => {
    const box = tabs.current, on = box?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (box && on) box.scrollLeft = on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2;
  }, [shown, daysAhead]);

  const left = (slot: FreeSlot) => slot.end > now;
  const free = courtDays.flatMap((court) => court.free.filter(left).map((slot) => ({ ...slot, courtId: court.courtId })));
  const own = courtDays.flatMap((court) => court.taken).filter((block) => playsIn(block.booking, memberId) && toMin(block.booking.end_time) > now)
    .sort((a, b) => a.start - b.start);
  const over = !loading && !free.length && times.every((time) => toMin(time) + slotMinutes <= now);
  const playNow = free.find((slot) => slot.start <= now);
  const next = playNow || free.filter((slot) => slot.start >= AFTER_WORK).sort((a, b) => a.start - b.start)[0];
  const courtName = (id: number) => courts.find((court) => court.id === id)?.name || "Court";

  const parts = ([["Morning", 0, NOON], ["Afternoon", NOON, EVENING], ["Evening", EVENING, 24 * 60]] as const).map(([name, from, to]) => {
    const inPart = times.filter((time) => toMin(time) >= from && toMin(time) < to && toMin(time) + slotMinutes > now);
    return { name, times: inPart, free: free.filter((slot) => slot.start >= from && slot.start < to).length };
  }).filter((part) => part.times.length);
  const square = (court: CourtDay, time: string) => {
    const start = toMin(time), end = start + slotMinutes;
    const block = court.taken.find((taken) => taken.start < end && taken.end > start);
    return !block ? undefined : playsIn(block.booking, memberId) ? "own" : "taken";
  };
  const evening = times.filter((time) => toMin(time) >= EVENING);

  return (
    <>
      {createPortal(<div className="member-pilot-top-edge" aria-hidden />, document.body)}
      <section className="member-pilot-stage member-pilot-day" aria-label="Day">
        {notice}
        <div className="member-pilot-stage-inner">
          <div>
            <div className="member-pilot-day-title">
              <h1><span>{format(day, "EEEE d MMMM")}</span>{dayTitle(day, today)}</h1>
              <div className="member-pilot-day-arrows">
                <button type="button" aria-label="Day before" disabled={publicBoard && day <= today} onClick={() => onDay(addDays(day, -1))}><ChevronLeft /></button>
                <button type="button" aria-label="Day after" disabled={!canGoOn} onClick={() => onDay(addDays(day, 1))}><ChevronRight /></button>
              </div>
            </div>
            {(courts.length > 0 || onRetry) && <div className="member-pilot-day-own">
              {onRetry ? <><p role="alert">We can’t get the bookings now. Check your connection.</p><button type="button" className="member-pilot-button primary" onClick={onRetry}>Try again</button></>
                : loading ? <p>Checking courts…</p>
                : now === Infinity ? <p>This day has passed, so its bookings can’t be changed here.</p>
                : own.length ? <ul>{own.map(({ booking }) => {
                  const other = booking.club_member_id === memberId ? bookingGridLabel(booking).opponent : bookingGridLabel(booking).player;
                  return (
                    <li key={booking.id}>
                      <p><b>{booking.start_time.slice(0, 5)}, {courtName(booking.court_id)}</b><span>{other ? `You and ${other}` : "No partner yet"}</span></p>
                      <button type="button" className="member-pilot-button secondary" onClick={() => onBooking(booking)}>See booking</button>
                    </li>
                  );
                })}</ul>
                : over ? <><p>No more court times today.</p>{canGoOn && <button type="button" className="member-pilot-button primary" onClick={() => onDay(addDays(day, 1))}>See tomorrow</button>}</>
                : <>
                  <p>{publicBoard ? "Sign in to book or change your own booking." : "You have nothing booked."}</p>
                  {bookable && !notOpenYet && next && <button type="button" className="member-pilot-button primary" onClick={() => onFree(next.courtId, next.time)}>
                    {playNow ? `Play now, ${courtName(next.courtId)}` : `Book ${next.time}, ${courtName(next.courtId)}`}
                  </button>}
                </>}
              {!loading && notOpenYet && <p>{notOpenYet}</p>}
            </div>}
          </div>
          {courts.length > 0 && !loading && !notOpenYet && parts.length > 0 && (
            <div className="member-pilot-day-parts" role="group" aria-label="Go to a part of the day">
              {parts.map((part) => (
                <button key={part.name} type="button" onClick={() => jumpTo(part.times[0])}>
                  <b>{part.name}</b><span>{part.free ? `${part.free} free` : "Full"}</span>
                  {/* The grid below in small: a column per court, a row per time. */}
                  <i aria-hidden style={{ gridTemplateColumns: `repeat(${courtDays.length}, 1fr)`, gridTemplateRows: `auto repeat(${part.times.length}, 1fr)` }}>
                    {courtDays.map((court) => <small key={court.courtId}>{/\d+/.exec(courtName(court.courtId))?.[0] ?? courtName(court.courtId)[0]}</small>)}
                    {part.times.map((time) => courtDays.map((court) => <u key={`${court.courtId}-${time}`} className={square(court, time)} />))}
                  </i>
                </button>
              ))}
            </div>
          )}
          {actions}
        </div>
      </section>
      <div className="member-pilot-days">
        <div ref={tabs} role="group" aria-label="Choose a day">
          {days.map((date) => {
            const key = dayKey(date), bookings = key === shown && !loading ? courtDays.flatMap((court) => court.taken.map((block) => block.booking)) : bookingsOn?.(key);
            const from = minutesInto(date), eveningLeft = evening.filter((time) => toMin(time) + slotMinutes > from);
            const count = bookings && courts.length && bookable ? countFree(bookings, courtIds, eveningLeft, slotMinutes) : null;
            const mine = !!bookings?.some((booking) => playsIn(booking, memberId));
            const note = champsDays.includes(key) ? "Champs" : count === null || !evening.length ? "" : count ? `${count} free` : eveningLeft.length ? "Full" : "Over";
            return (
              <button key={key} type="button" aria-pressed={key === shown} className={mine ? "has-own" : undefined} onClick={() => onDay(date)}
                aria-label={[format(date, "EEEE d MMMM"), note && `evening: ${note}`, mine && "you have a booking"].filter(Boolean).join(", ")}>
                {format(date, "EEE")}<b>{format(date, "d")}</b><span>{note}</span>
              </button>
            );
          })}
          {picker}
        </div>
      </div>
    </>
  );
}

const Name = ({ children }: { children: string }) => {
  const words = children.split(" "), last = words.pop();
  return <span>{words.length > 0 && <i>{words.join(" ")} </i>}{last}</span>;
};

/** Every time of the day, a column per court. A long game or closing is one block, as tall as it lasts. */
export function MemberCourtsGrid({
  day, club, courts, courtDays, memberId, userId, onFree, onBooking, rows, slotMinutes, watches, describe, hint, nowMinutes, notOpenYet, freeDisabled = false,
}: Shared & {
  userId?: string | null; rows: string[]; slotMinutes: number; watches: SlotWatch[];
  /** Keep free times visible but not bookable, e.g. when the member must top up first. */
  freeDisabled?: boolean;
  /** What a mouse shows on a booking. */
  describe: (booking: DayBooking) => string;
  /** Public QR boards do not offer the signed-in waiting list. */ hint?: string; nowMinutes?: number;
}) {
  const [earlier, setEarlier] = useState(false);
  const head = useRef<HTMLDivElement>(null), body = useRef<HTMLDivElement>(null);
  const shown = dayKey(day), now = nowMinutes ?? minutesInto(day), opening = useAppOpening();
  useEffect(() => setEarlier(false), [shown, opening]); // never remembered
  const all = courtDays.flatMap((court) => [...court.free, ...court.taken]);
  const opens = Math.min(...all.map((slot) => slot.start)), closes = Math.max(...all.map((slot) => slot.end));
  // Today starts at the time being played now; the rest of the day so far is one tap away.
  const current = rows.find((time) => toMin(time) + slotMinutes > now);
  const starts = now === Infinity || now < 0 || !current ? opens : Math.max(opens, toMin(current));
  const from = earlier ? opens : starts;
  if (!courts.length || !all.length) return null;

  const scale = Math.max(1, 48 / slotMinutes);
  const at = (start: number, end: number) => ({ top: (Math.max(start, from) - from) * scale, height: (end - Math.max(start, from)) * scale - 4 });
  const columns = { gridTemplateColumns: `44px repeat(${courts.length}, minmax(0, 1fr))` };
  const slide = (to: HTMLDivElement | null, by: HTMLDivElement) => { if (to && to.scrollLeft !== by.scrollLeft) to.scrollLeft = by.scrollLeft; };

  // Where the rest of an ended game can't be booked (a public board, a club that books elsewhere), its block says so.
  const rowEnd = current && now !== Infinity ? toMin(current) + slotMinutes : 0;
  const isOver = (block: TakenBlock) => block.end <= now && block.end > toMin(current || "00:00") && block.end < rowEnd && !isClosed(block.booking);

  const block = (taken: TakenBlock) => {
    const { booking, start, end, lane, lanes, drawn = [start, end] } = taken, over = isOver(taken);
    const { event, player, opponent } = bookingGridLabel(booking);
    const closed = isClosed(booking), own = playsIn(booking, memberId);
    const mine = own || (!!userId && !closed && [booking.user_id, booking.opponent_id].includes(userId));
    const watch = closed ? null : watchForBooking(watches, booking);
    const reason = String(booking.block_reason || booking.ops_purpose || "");
    const who = closed ? `Closed${reason ? `: ${reason}` : ""}` : event || [player, opponent].filter(Boolean).join(" and ") || "Booked";
    const partner = own && (booking.club_member_id === memberId ? opponent : player);
    const court = courts.find((c) => c.id === booking.court_id)?.name;
    return (
      <button key={booking.id + start} type="button" title={describe(booking)} onClick={() => onBooking(booking)}
        data-member-day-slot={isFreeTournamentBlock(booking) ? "free" : closed ? "closed" : over ? "ended" : mine ? "own" : "taken"} data-sync={booking.gobook_sync_status || undefined}
        style={{ ...at(drawn[0], drawn[1]), ...(lanes > 1 && { left: `${(lane / lanes) * 100}%`, right: `${100 - ((lane + 1) / lanes) * 100}%` }) }}
        aria-label={[court, `${toHHMM(start)} to ${toHHMM(end)}`, over ? "game ended" : own ? `your booking${partner ? ` with ${partner}` : ""}` : who,
          watch?.mine ? "you will be emailed if it opens" : watch && `${watch.waiting} waiting`].filter(Boolean).join(", ")}>
        <div>
          {drawn[0] === start && !rows.includes(toHHMM(start)) && <small>{toHHMM(start)}</small>}
          {closed ? <><b>Closed</b>{reason && <em>{reason}</em>}</>
            : over ? "Game ended"
            : isFreeTournamentBlock(booking) ? <><b>{freeTournamentSlotLabel(booking)}</b><small>No light fee · Tap to book your match</small></>
            : event ? <em>{event}</em>
            : own ? <><b>You</b>{partner && <Name>{partner}</Name>}</>
            : <>{player ? <Name>{player}</Name> : "Booked"}{opponent && <Name>{opponent}</Name>}</>}
          {booking.champ_context && <small>{booking.champ_context}</small>}
        </div>
        {watch && <span className={cn("member-pilot-waiting", watch.mine && "is-mine")} aria-hidden><Mail />{watch.waiting > 1 && watch.waiting}</span>}
      </button>
    );
  };

  return (
    <div className="member-pilot-times">
      {now !== Infinity && !notOpenYet && <p className="member-pilot-soft-line">{hint ?? "Tap a free time to book it. Tap a taken one, and we can email you if it opens up."}</p>}
      {starts > opens && <button type="button" className="member-pilot-text-link" onClick={() => setEarlier(!earlier)}>{earlier ? "Hide" : "Show"} earlier today</button>}
      <div className="member-pilot-times-head" ref={head} onScroll={(e) => slide(body.current, e.currentTarget)}>
        <div style={columns}><span>Time</span>{courts.map((court) => <span key={court.id}>{court.name}</span>)}</div>
      </div>
      <div className="member-pilot-times-body" ref={body} onScroll={(e) => slide(head.current, e.currentTarget)}>
        <div style={{ ...columns, height: (closes - from) * scale }}>
          <div className="member-pilot-times-rail">
            {rows.filter((time) => toMin(time) >= from).map((time, index, list) => {
              // Rows of a championship evening can lie minutes apart; a label that would cover the one above it is left out.
              if (index > 0 && (toMin(time) - toMin(list[index - 1])) * scale < 18) return <Fragment key={time} />;
              const start = toMin(time), current = start <= now && start + slotMinutes > now;
              return <time key={time} id={`court-time-${time}`} style={{ top: (start - from) * scale }}>{time}
                {current ? <small className="is-now">Now</small> : isPeakSlot(day, time, club) && <small>Peak</small>}</time>;
            })}
          </div>
          {courtDays.map((court) => (
            <div key={court.courtId} className="member-pilot-times-court">
              {[...(notOpenYet ? [] : court.free.filter((slot) => slot.end > Math.max(now, from))), ...court.taken.filter((slot) => slot.end > from)]
                .sort((a, b) => a.start - b.start)
                .map((slot) => ("booking" in slot ? block(slot) : (
                  <button key={slot.time} type="button" disabled={freeDisabled} data-member-day-slot="free" data-testid={`booking-open-slot-${court.courtId}-${slot.time}`} style={at(slot.start, slot.end)}
                    aria-label={`${courts.find((c) => c.id === court.courtId)?.name}, ${slot.time}, free${isPeakSlot(day, slot.time, club) ? ", peak time" : ""}`}
                    onClick={() => onFree(court.courtId, slot.time)}>Free</button>
                )))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
