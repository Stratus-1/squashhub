/**
 * Shared membership pro-rata rules.
 *
 * Club rule:
 *  - Joining within ONE MONTH of the renewal date (owner, 24 Dec 2026) → NO
 *    membership fee at joining, only the once-off registration fee. The fee
 *    for the upcoming fee year is the club's normal renewal invoice: issued by
 *    the database at approval when the club has already invoiced its other
 *    members, otherwise with everyone else.
 *  - Joining earlier than one month before renewal → charge pro-rata for the
 *    whole months remaining until the renewal date; the member is invoiced
 *    again at the next renewal.
 *
 * Months are CALENDAR months (owner, 11 Nov 2026): the join month counts in
 * full and the renewal month starts the new fee year. With a 1 January
 * renewal, any November join pays 2 months (Nov + Dec) and any December join
 * pays only the registration fee and gets the new year's renewal invoice.
 */

export interface ProRataResult {
  /** Amount to charge now. */
  amount: number;
  /** Whole months charged (12 when the full fee applies). */
  monthsCharged: number;
  /**
   * Fee year the payment belongs to: the calendar year in which that fee
   * year STARTS (i.e. the year of the renewal date that opens it). A pro-rata
   * join belongs to the season already running, a full "close to renewal" fee
   * belongs to the season starting at the upcoming renewal.
   */
  seasonYear: number;
  /** True when the full annual fee is charged (pro-rata switched off). */
  fullFee: boolean;
  /**
   * True when the join is in the final month before renewal: nothing is
   * charged for membership now; the upcoming year's renewal invoice covers it.
   */
  invoicedAtRenewal?: boolean;
}

/** Date of the next renewal on/after `from`. */
export function nextRenewalDate(dueMonth: number, dueDay = 1, from: Date = new Date()): Date {
  const y = from.getFullYear();
  let next = new Date(y, (dueMonth || 1) - 1, dueDay || 1);
  if (next <= from) next = new Date(y + 1, (dueMonth || 1) - 1, dueDay || 1);
  return next;
}

/**
 * Calendar months left in the current fee year: from the join month
 * (inclusive) up to the renewal month (exclusive).
 */
export function monthsUntilRenewal(dueMonth: number, dueDay = 1, from: Date = new Date()): number {
  const next = nextRenewalDate(dueMonth, dueDay, from);
  return (next.getFullYear() * 12 + next.getMonth()) - (from.getFullYear() * 12 + from.getMonth());
}

/**
 * Compute the joining fee for a member.
 * `proRate=false` always charges the full annual fee for the current fee year.
 */
export function computeJoinFee(
  annualFee: number,
  dueMonth: number,
  dueDay = 1,
  proRate = true,
  from: Date = new Date(),
): ProRataResult {
  const renewal = nextRenewalDate(dueMonth, dueDay, from);
  const months = monthsUntilRenewal(dueMonth, dueDay, from);

  // The fee year currently running ends at the upcoming renewal, so it is
  // identified by the year of the PREVIOUS renewal date.
  const currentSeasonYear = renewal.getFullYear() - 1;
  // The fee year that starts at the upcoming renewal.
  const upcomingSeasonYear = renewal.getFullYear();

  if (!annualFee || annualFee <= 0) {
    return { amount: 0, monthsCharged: 0, seasonYear: currentSeasonYear, fullFee: false };
  }

  // Within a month of renewal → no membership fee at joining; the member is
  // invoiced for the fee year starting at the upcoming renewal like everyone else.
  if (months <= 1) {
    return { amount: 0, monthsCharged: 0, seasonYear: upcomingSeasonYear, fullFee: false, invoicedAtRenewal: true };
  }

  // Pro-rata disabled → full fee for the fee year currently running; the member
  // is invoiced again at the upcoming renewal.
  if (!proRate) {
    return { amount: annualFee, monthsCharged: 12, seasonYear: currentSeasonYear, fullFee: true };
  }

  const monthsCharged = Math.min(12, Math.max(1, months));
  const amount = Math.round((annualFee / 12) * monthsCharged * 100) / 100;
  return { amount, monthsCharged, seasonYear: currentSeasonYear, fullFee: false };
}
