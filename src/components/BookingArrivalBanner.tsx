import { MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useBookingArrival } from "@/hooks/use-booking-arrival";
import { releaseAt } from "@/lib/booking-arrival";

const hm = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

/**
 * Shown only to a player whose booking today is on a court the club has ticked
 * for the arrival check, from 30 minutes before the start until someone has
 * arrived. Members of clubs that do not use the check never see it.
 */
export function BookingArrivalBanner() {
  const { target, checking, message, checkIn } = useBookingArrival();
  if (!target) return null;
  if (target.attendance_only) return (
    <div className="mx-auto flex max-w-7xl items-center gap-2 rounded border bg-card px-3 py-2 text-xs" role="status" data-testid="booking-observation-banner">
      <MapPin className="h-4 w-4 shrink-0" />
      <div className="flex-1">
        <p>{target.court_name}: attendance check only. Keep SquashHub open and allow location. Lights and booking are unchanged.</p>
        {message && <p className="text-muted-foreground">{message}</p>}
      </div>
      <Button size="sm" variant="outline" disabled={checking} onClick={checkIn}>{checking ? "Checking…" : "I'm here"}</Button>
    </div>
  );
  return (
    <div
      className="fixed inset-x-2 bottom-[calc(env(safe-area-inset-bottom)+4.5rem)] z-40 mx-auto max-w-md rounded-xl border bg-card p-3 text-card-foreground shadow-lg md:bottom-4"
      data-testid="booking-arrival-banner"
      role="status"
    >
      <div className="flex items-center gap-3">
        <MapPin className="h-4 w-4 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold">
            {target.court_name} at {target.start_time.slice(0, 5)}
          </p>
          <p className="text-[11px] leading-tight text-muted-foreground">
            Be at the club by {hm(releaseAt(target))} or the booking is released. Keep SquashHub open, or tap I'm here.
          </p>
        </div>
        <Button size="sm" className="h-8 shrink-0" onClick={checkIn} disabled={checking}>
          {checking ? "Checking…" : "I'm here"}
        </Button>
      </div>
      {message && <p className="mt-2 text-[11px] text-destructive">{message}</p>}
    </div>
  );
}
