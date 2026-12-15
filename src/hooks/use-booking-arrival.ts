import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { rpcExt } from "@/lib/supabase-ext";
import { useAuth } from "@/contexts/AuthContext";
import {
  arrivalFailureText, bookingNeedingArrival, distanceMetres, isAtClub, type ArrivalBooking,
} from "@/lib/booking-arrival";

const KEY = "my-arrival-bookings";

/**
 * Arrival check on the member's phone. Does nothing (no location request, no
 * extra work) unless the member has a booking today on a court their club has
 * ticked for the arrival check. While such a booking is open it watches the
 * phone's position with SquashHub open and checks the member in once they are
 * at the club; "I'm here" does the same on demand. The server re-checks it all.
 */
export function useBookingArrival() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [now, setNow] = useState(() => Date.now());
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const sending = useRef(false);

  const { data: bookings = [] } = useQuery({
    queryKey: [KEY, user?.id],
    enabled: !!user?.id,
    staleTime: 60_000,
    refetchInterval: 60_000,
    queryFn: async () => {
      const [enforced, observed] = await Promise.all([
        rpcExt("my_arrival_bookings"), rpcExt("my_observation_bookings"),
      ]);
      return [
        ...(!enforced.error && Array.isArray(enforced.data) ? enforced.data : []),
        ...(!observed.error && Array.isArray(observed.data) ? observed.data : []),
      ] as ArrivalBooking[];
    },
  });

  useEffect(() => {
    if (!bookings.length) return;
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, [bookings.length]);

  const target = bookingNeedingArrival(bookings, now);

  const send = useCallback(
    async (b: ArrivalBooking, pos: GeolocationPosition, manual: boolean) => {
      if (sending.current) return null;
      sending.current = true;
      try {
        const { data, error } = await rpcExt(b.attendance_only ? "record_booking_observation" : "record_booking_arrival", {
          _booking_id: b.booking_id,
          _latitude: pos.coords.latitude,
          _longitude: pos.coords.longitude,
          _accuracy_m: pos.coords.accuracy,
          _manual: manual,
        });
        if (error) return { ok: false, reason: "error", message: error.message } as any;
        if ((data as any)?.ok) qc.invalidateQueries({ queryKey: [KEY] });
        return data as any;
      } finally {
        sending.current = false;
      }
    },
    [qc],
  );

  // Automatic: only while a booking is open for check-in.
  const targetId = target?.booking_id ?? null;
  useEffect(() => {
    if (!target || typeof navigator === "undefined" || !navigator.geolocation) return;
    const b = target;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const d = distanceMetres(pos.coords.latitude, pos.coords.longitude, b.latitude!, b.longitude!);
        if (isAtClub(d, pos.coords.accuracy, b.radius_m)) void send(b, pos, false);
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 15_000, timeout: 30_000 },
    );
    return () => navigator.geolocation.clearWatch(watchId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetId, send]);

  /** "I'm here": one fresh fix, checked by the server. */
  const checkIn = useCallback(() => {
    if (!target) return;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setMessage("This phone does not share its location with SquashHub.");
      return;
    }
    setChecking(true);
    setMessage(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const res = await send(target, pos, true);
        setChecking(false);
        if (!res?.ok) setMessage(res?.reason === "outside_time" && target.attendance_only
          ? "Attendance can be checked from ten minutes into your booking until it ends."
          : res?.message || arrivalFailureText(res?.reason, res?.distance_m));
      },
      (err) => {
        setChecking(false);
        setMessage(
          err.code === err.PERMISSION_DENIED
            ? "Allow location for SquashHub on this phone, then tap I'm here again."
            : arrivalFailureText("no_position"),
        );
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    );
  }, [target, send]);

  return { target, now, checking, message, checkIn };
}
