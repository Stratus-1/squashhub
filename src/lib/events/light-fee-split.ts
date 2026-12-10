/**
 * How an event day's court-light fee is shared once the organiser submits the
 * final attendance. The server (`event_lights_settle`) is the authority; this
 * mirrors it so the screen can show each share before submitting.
 */

/** Total of every court's light fee for the event day, in cents. */
export function eventLightTotalCents(courtFees: number[]): number {
  return Math.round(courtFees.reduce((sum, fee) => sum + (Number(fee) || 0), 0) * 100);
}

/** Who pays: the ticked players, or the organiser alone when nobody is ticked. */
export function eventLightPayers(attendedMemberIds: string[], organiserMemberId: string | null): string[] {
  const attended = Array.from(new Set(attendedMemberIds.filter(Boolean)));
  if (attended.length > 0) return attended;
  return organiserMemberId ? [organiserMemberId] : [];
}

/** Equal shares to the cent; leftover cents go to the first payers so the shares add up to the total. */
export function splitLightFeeCents(totalCents: number, payerCount: number): number[] {
  if (payerCount <= 0 || totalCents <= 0) return [];
  const base = Math.floor(totalCents / payerCount);
  const remainder = totalCents % payerCount;
  return Array.from({ length: payerCount }, (_, i) => base + (i < remainder ? 1 : 0));
}
