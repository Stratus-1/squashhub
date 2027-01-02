import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { addDays, format } from "date-fns";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useBookings } from "@/hooks/use-data";
import { bookingDaysAhead } from "@/lib/bookings/booking-window";
import { closestTime, freeTimes } from "@/lib/challenge-times";
import { southernAfricaMinutes, southernAfricaToday } from "@/lib/member-pilot";
import { toMin } from "@/lib/peak-hours";

/** When a challenge can be played: the free times of a day over all courts. The court itself is chosen here, not by the member. */
export function useChallengeTimes({ club, date, wanted, players, minutes, fromTomorrow = false }: { club: any; date: string; wanted: string; players: (string | null | undefined)[]; minutes: number; fromTomorrow?: boolean }) {
  const clubId = club?.id as string | undefined, today = southernAfricaToday();
  const inDays = (days: number) => format(addDays(new Date(`${today}T12:00:00`), days), "yyyy-MM-dd");
  const first = fromTomorrow ? inDays(1) : today, last = inDays(Math.max(fromTomorrow ? 1 : 0, bookingDaysAhead(club) - 1));
  const inWindow = !!date && date >= first && date <= last;
  const { data: bookings, isError: noBookings, refetch } = useBookings(inWindow ? date : today, clubId);
  const { data: courts, isError: noCourts, refetch: refetchCourts } = useQuery({
    queryKey: ["courts-list", clubId, "challenge"],
    enabled: !!clubId,
    queryFn: async () => {
      const { data, error } = await supabase.from("courts").select("id, name").eq("club_id", clubId!).eq("is_external", false).order("blocked_pair_under_age", { nullsFirst: true }).order("id"); // a court not every pair may use comes last
      if (error) throw error;
      return data || [];
    },
  });
  const now = date === today ? southernAfricaMinutes() : -1;
  const times = useMemo(() => (inWindow && bookings && courts ? freeTimes(club, courts, bookings as any[], players, minutes, now) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [club, courts, bookings, inWindow, minutes, now, players.join()]);
  const failed = (noBookings && !bookings) || (noCourts && !courts);
  return { first, last, inWindow, times, chosen: closestTime(times, wanted), failed, loading: !failed && !(bookings && courts), retry: () => { void refetch(); void refetchCourts(); } };
}

/** `length`: how long, only shown where there is something to choose. */
export function ChallengeWhen({ when, date, onDate, onTime, length }: { when: ReturnType<typeof useChallengeTimes>; date: string; onDate: (date: string) => void; onTime: (time: string) => void; length: { choices: number[]; chosen: number; onChoose: (minutes: number) => void } }) {
  const { first, last, inWindow, times, chosen, failed, loading, retry } = when;
  const [all, setAll] = useState(false);
  const evening = times.filter(({ time }) => toMin(time) >= 16 * 60);
  // Most play after work. The rest of the day is one tap away, and shows by itself when the evening is full.
  const shown = all || !evening.length || !!chosen && !evening.includes(chosen) ? times : evening;
  const day = (value: string) => format(new Date(`${value}T12:00:00`), "EEE d MMM");
  return (
    <div className="space-y-3">
      {length.choices.length > 1 && <div role="group" aria-label="How long">
        <p className="text-xs font-medium">How long</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {length.choices.map((minutes) => <Button key={minutes} type="button" variant={minutes === length.chosen ? "default" : "outline"} aria-pressed={minutes === length.chosen} className="h-11 px-0" onClick={() => length.onChoose(minutes)}>{minutes} min</Button>)}
        </div>
      </div>}
      <div>
        <Label htmlFor="challenge-date" className="text-xs">Date</Label>
        <Input id="challenge-date" type="date" value={date} min={first} max={last} onChange={(e) => onDate(e.target.value)} className="mt-1" />
      </div>
      <div role="group" aria-label="Time" aria-busy={loading}>
        <p className="text-xs font-medium">Time</p>
        {!inWindow ? <p className="mt-1 text-sm text-muted-foreground">Choose a day from {day(first)} to {day(last)}.</p>
          : failed ? <p className="mt-1 text-sm">The free times didn't load. <button type="button" className="font-medium text-primary underline" onClick={retry}>Try again</button></p>
          : loading ? <p className="mt-1 text-sm text-muted-foreground">Looking for free courts…</p>
          : !times.length ? <p className="mt-1 text-sm text-muted-foreground">No free times on {day(date)}. Choose another day.</p>
          : <>
            {times[0].courtId && <p className="text-xs text-muted-foreground">Every time here has a free court.</p>}
            <div className="mt-2 grid grid-cols-4 gap-2">
              {shown.map(({ time }) => <Button key={time} type="button" variant={time === chosen?.time ? "default" : "outline"} aria-pressed={time === chosen?.time} className="h-11 px-0 tabular-nums" onClick={() => onTime(time)}>{time}</Button>)}
            </div>
            {shown.length < times.length && <Button type="button" variant="ghost" className="mt-1 h-11 px-0 text-primary" onClick={() => setAll(true)}>Show earlier times</Button>}
          </>}
      </div>
    </div>
  );
}
