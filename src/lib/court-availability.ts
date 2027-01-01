import { format } from "date-fns";
import { supabase } from "@/integrations/supabase/client";

/**
 * Check if a court is available on a given date/time, for an hour unless told otherwise.
 * Returns true if available, false if there's a conflicting booking.
 */
export async function isCourtAvailable(
  courtId: number,
  date: string,
  startTime: string,
  minutes = 60,
): Promise<{ available: boolean; conflictMessage?: string }> {
  // Normalise to HH:MM:SS
  const start = startTime.length === 5 ? startTime + ":00" : startTime;
  const endMin = (parseInt(start.slice(0, 2)) * 60 + parseInt(start.slice(3, 5)) + minutes) % 1440;
  const end = `${String(Math.floor(endMin / 60)).padStart(2, "0")}:${String(endMin % 60).padStart(2, "0")}:00`;

  const { data, error } = await supabase
    .from("bookings")
    .select("id, start_time, end_time")
    .eq("court_id", courtId)
    .eq("date", date)
    .eq("status", "active")
    .lt("start_time", end)
    .gt("end_time", start);

  if (error) {
    console.error("Court availability check failed:", error);
    return { available: true }; // fail open so challenges aren't blocked by a bug
  }

  if (data && data.length > 0) {
    return {
      available: false,
      conflictMessage: `This court is already booked on ${format(new Date(`${date}T12:00:00`), "EEE d MMM")} at ${startTime.slice(0, 5)}. Please choose a different time.`,
    };
  }

  return { available: true };
}
