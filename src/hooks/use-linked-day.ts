import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { dayFromSearch } from "@/lib/bookings/slot-watch";

/** The bell is on the Courts page too: a message that links to another day (`/bookings?date=…`) opens it there, also when tapped twice. */
export function useLinkedDay(onDay: (day: Date) => void) {
  const { key, search } = useLocation();
  const seen = useRef(key); // the page itself opens on the day of its first link
  useEffect(() => {
    if (seen.current === key) return;
    seen.current = key;
    if (/[?&](day|date)=/.test(search)) onDay(dayFromSearch(search));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
