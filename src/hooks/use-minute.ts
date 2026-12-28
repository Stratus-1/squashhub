import { useEffect, useState } from "react";

/** Draws again when the clock moves to the next minute, so a page that stays open keeps showing what is on now. */
export function useMinute(): number {
  const [minute, setMinute] = useState(() => Math.floor(Date.now() / 60_000));
  useEffect(() => {
    const timer = window.setInterval(() => setMinute(Math.floor(Date.now() / 60_000)), 10_000);
    return () => window.clearInterval(timer);
  }, []);
  return minute;
}
