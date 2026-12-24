/** Display conversion only. Stored rates and server charging remain hourly. */
const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function lightFeePerSlot(hourlyRate: number, slotMinutes: number): number {
  const minutes = Number(slotMinutes);
  if (!Number.isFinite(minutes) || minutes <= 0) return roundMoney(Math.max(0, Number(hourlyRate) || 0));
  return roundMoney(Math.max(0, Number(hourlyRate) || 0) * minutes / 60);
}

export function hourlyLightFeeFromSlot(slotFee: number, slotMinutes: number): number {
  const minutes = Number(slotMinutes);
  if (!Number.isFinite(minutes) || minutes <= 0) return roundMoney(Math.max(0, Number(slotFee) || 0));
  return roundMoney(Math.max(0, Number(slotFee) || 0) * 60 / minutes);
}

/** Display only: true while today's bookable slot is already running (club court time is UTC+2). */
export function isSlotInProgress(date: string, time: string, slotMinutes: number, now = new Date()): boolean {
  const start = Date.parse(`${date}T${time.slice(0, 5)}:00+02:00`);
  const minutes = Number(slotMinutes);
  if (!Number.isFinite(start) || !Number.isFinite(minutes) || minutes <= 0) return false;
  const nowMs = now.getTime();
  return start < nowMs && nowMs < start + minutes * 60_000;
}
