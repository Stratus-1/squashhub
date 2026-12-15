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
