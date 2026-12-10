function minutes(t: string) {
  const [h, m] = t.slice(0, 5).split(":").map(Number);
  return h * 60 + m;
}
function time(m: number) {
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** The same configured slot starts for the booking grid and event form. */
export function buildTimeSlots(stepMinutes: number, openTime?: string | null, lastSlotTime?: string | null): string[] {
  const step = [40, 45, 60].includes(stepMinutes) ? stepMinutes : 30;
  const start = openTime ? minutes(openTime) : step === 40 ? 420 : 300;
  const last = lastSlotTime ? minutes(lastSlotTime) : 1320 - step;
  const slots: string[] = [];
  for (let m = start; m <= last; m += step) slots.push(time(m));
  return slots;
}

export function courtSlots(settings: { booking_slot_minutes?: number | null; booking_open_time?: string | null; booking_last_slot_time?: string | null }) {
  const step = [40, 45, 60].includes(Number(settings.booking_slot_minutes)) ? Number(settings.booking_slot_minutes) : 30;
  return buildTimeSlots(step, settings.booking_open_time, settings.booking_last_slot_time)
    .map(start => ({ start, end: time(minutes(start) + step) }));
}

export function includedCourtSlots(slots: ReturnType<typeof courtSlots>, start: string, end: string) {
  const first = slots.findIndex(s => s.start === start);
  const last = slots.findIndex(s => s.end === end);
  return first >= 0 && last >= first ? slots.slice(first, last + 1) : [];
}