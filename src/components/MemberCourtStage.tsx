import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { addDays, format } from "date-fns";
import { CalendarDays, ChevronLeft, ChevronRight, Grid2X2, Play } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useBookings } from "@/hooks/use-data";
import { bookingsForGridRow } from "@/lib/booking-grid";
import { clubSlotStarts, isPeakSlot, toMin } from "@/lib/peak-hours";
import { southernAfricaMinutes } from "@/lib/member-pilot";
import { cn } from "@/lib/utils";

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

export function MemberCourtStage({ club, clubId, beforeCourts }: { club: any; clubId: string; beforeCourts?: ReactNode }) {
  const [dayOffset, setDayOffset] = useState(0);
  const dateStr = format(addDays(new Date(), dayOffset), "yyyy-MM-dd");
  const { data: bookings = [], isLoading: bookingsLoading } = useBookings(dateStr, clubId);
  const { data: courts = [], isLoading: courtsLoading } = useQuery({
    queryKey: ["courts-list", clubId],
    enabled: !!clubId,
    queryFn: async () => {
      const { data, error } = await supabase.from("courts").select("id, name").eq("club_id", clubId).eq("is_external", false).order("id");
      if (error) throw error;
      return (data || []) as { id: number; name: string }[];
    },
  });
  return <MemberCourtStageView club={club} courts={courts} bookings={bookings} courtsLoading={courtsLoading} bookingsLoading={bookingsLoading} dayOffset={dayOffset} onDayOffsetChange={setDayOffset} beforeCourts={beforeCourts} />;
}

export function MemberCourtStageView({
  club, courts, bookings, courtsLoading = false, bookingsLoading = false, dayOffset, onDayOffsetChange, beforeCourts,
}: {
  club: any;
  courts: { id: number; name: string }[];
  bookings: any[];
  courtsLoading?: boolean;
  bookingsLoading?: boolean;
  dayOffset: number;
  onDayOffsetChange: (offset: number) => void;
  beforeCourts?: ReactNode;
}) {
  const [chosenTime, setChosenTime] = useState<string | null>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef<HTMLButtonElement>(null);
  const date = addDays(new Date(), dayOffset);
  const dateStr = format(date, "yyyy-MM-dd");
  const slotMinutes = [30, 40, 45, 60].includes(Number(club?.booking_slot_minutes)) ? Number(club.booking_slot_minutes) : 30;
  const slots = useMemo(() => clubSlotStarts(slotMinutes, club?.booking_open_time, club?.booking_last_slot_time), [slotMinutes, club?.booking_open_time, club?.booking_last_slot_time]);
  const nowMinutes = southernAfricaMinutes();
  const defaultTime = useMemo(() => {
    if (dayOffset === 0) return slots.find((time) => toMin(time) + slotMinutes > nowMinutes) || slots[slots.length - 1] || "18:00";
    const evening = slots.find((time) => toMin(time) >= 18 * 60);
    return evening || slots[0] || "18:00";
  }, [dayOffset, nowMinutes, slotMinutes, slots]);
  const selected = chosenTime && slots.includes(chosenTime) ? chosenTime : defaultTime;
  const selectedMinutes = toMin(selected);
  const ended = dayOffset === 0 && selectedMinutes + slotMinutes <= nowMinutes;
  const bookingAt = (courtId: number) => bookingsForGridRow(bookings as any[], courtId, selected, slotMinutes)[0] as any;
  const freeCount = courts.filter((court) => !bookingAt(court.id) && !ended).length;
  const peak = isPeakSlot(date, selected, club);
  const dayName = dayOffset === 0 ? "Today" : dayOffset === 1 ? "Tomorrow" : format(date, "EEEE");
  const dateQuery = `date=${dateStr}`;

  useEffect(() => {
    const rail = railRef.current, button = selectedRef.current;
    if (!rail || !button) return;
    rail.scrollLeft = Math.max(0, button.offsetLeft - rail.clientWidth / 2 + button.clientWidth / 2);
  }, [selected, courts.length]);

  const shiftDay = (amount: number) => {
    onDayOffsetChange(Math.min(6, Math.max(0, dayOffset + amount)));
    setChosenTime(null);
  };

  return (
    <section className="member-pilot-stage" aria-label="Court bookings">
      <div className="member-pilot-stage-inner">
        <div className="member-pilot-when">
          <div><span>{dayName}</span><small className="member-pilot-full-date">{format(date, "d MMMM yyyy")}</small><h1>{selected}</h1></div>
          <div className="member-pilot-availability">
            <div className="member-pilot-day-arrows">
              <button type="button" aria-label="Day before" disabled={dayOffset <= 0} onClick={() => shiftDay(-1)}><ChevronLeft /></button>
              <button type="button" aria-label="Day after" disabled={dayOffset >= 6} onClick={() => shiftDay(1)}><ChevronRight /></button>
            </div>
            <p>{courtsLoading || bookingsLoading ? "Checking courts…" : `${freeCount} ${freeCount === 1 ? "court" : "courts"} free`}</p>
            {!courtsLoading && !bookingsLoading && <small className="member-pilot-free-names">{courts.filter((court) => !bookingAt(court.id) && !ended).map((court) => court.name).join(" · ")}</small>}
            {peak && <span>Peak time</span>}
          </div>
        </div>

        {beforeCourts}

        <div className="member-pilot-courts">
          {courts.map((court) => {
            const booking = bookingAt(court.id);
            const free = !booking && !ended;
            const names = booking ? [booking.player_name, booking.opponent_name].filter(Boolean).join(" & ") || "Booked" : ended ? "Ended" : "Free";
            return (
              <Link key={court.id} to={`/bookings?${dateQuery}`} className={cn("member-pilot-court", free && "is-free", ended && "is-ended")} aria-label={`${free ? "Book" : "View"} ${court.name} at ${selected}`}>
                <PilotCourtArtwork courtName={court.name} occupied={!!booking} />
                <span>{names}</span>
              </Link>
            );
          })}
          {!courtsLoading && courts.length === 0 && <p className="member-pilot-empty">No courts have been set up yet.</p>}
        </div>

        <div className="member-pilot-time-strip" role="group" aria-label="Choose a court time" ref={railRef}>
          {slots.map((time) => {
            const active = time === selected;
            return (
              <button key={time} ref={active ? selectedRef : undefined} type="button" aria-label={`Show courts at ${time}`} aria-pressed={active} onClick={() => setChosenTime(time)}>
                <i aria-hidden>{courts.map((court) => <u key={court.id} className={bookingAt(court.id) ? "taken" : ""} />)}</i>
                {time}
              </button>
            );
          })}
        </div>

        <div className="member-pilot-stage-actions">
          <Link className="member-pilot-button primary" to={`/bookings?date=${format(new Date(), "yyyy-MM-dd")}`}><Play /> Play now</Link>
          <Link className="member-pilot-button secondary" to={`/bookings?${dateQuery}`}><Grid2X2 /> See whole day</Link>
        </div>
      </div>
    </section>
  );
}
