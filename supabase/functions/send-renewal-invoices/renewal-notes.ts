// Extra lines for the annual fee invoice email. Pure rules only, so the same checks can be tested.
// The early payment bonus line must follow the database rule in `_early_payment_bonus_due`.

export interface BonusClub {
  early_payment_bonus_enabled?: boolean | null
  early_payment_bonus_percent?: number | string | null
  early_payment_bonus_pay_by?: string | null
  early_payment_bonus_season_year?: number | null
}
export interface BonusFee {
  fee_type?: string | null
  season_year?: number | null
  is_pass_through?: boolean | null
  auto_seeded?: boolean | null
  amount?: number | string | null
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** "2027-01-31" -> "31 January 2027" */
export function longDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return `${d} ${MONTHS[m - 1]} ${y}`
}

/** The bonus this invoice can still earn, or null when the club's bonus does not apply to it. */
export function earlyBonusNote(club: BonusClub | null | undefined, fee: BonusFee, today: string): { percent: string; payBy: string; amount: number } | null {
  if (!club?.early_payment_bonus_enabled || !club.early_payment_bonus_pay_by) return null
  const percent = Number(club.early_payment_bonus_percent ?? 0)
  if (!(percent > 0)) return null
  const payBy = club.early_payment_bonus_pay_by.slice(0, 10)
  if (today > payBy) return null
  if (fee.fee_type !== 'club' && fee.fee_type !== 'renewal') return null
  if (fee.is_pass_through || fee.auto_seeded) return null
  const season = club.early_payment_bonus_season_year ?? Number(payBy.slice(0, 4))
  if (fee.season_year !== season) return null
  const amount = Math.round(Number(fee.amount ?? 0) * percent) / 100
  if (!(amount > 0)) return null
  return { percent: String(Number(percent.toFixed(2))), payBy: longDate(payBy), amount }
}

// Mirrors RECURRING_GATEWAYS in src/lib/recurring-payments.ts.
const RECURRING: Record<string, string> = { payfast: 'recurring card payment', stitch: 'debit order' }

/** How this member may pay monthly, or null when the club or the fee category does not offer it. */
export function recurringOffer(
  club: { payment_gateway?: string | null; payment_gateways?: string[] | null } | null | undefined,
  settings: { recurring_enabled?: boolean | null } | null | undefined,
  category: { debit_order_eligible?: boolean | null } | null | undefined,
): string | null {
  const ids = [...(club?.payment_gateways ?? []), club?.payment_gateway].filter(Boolean).map((g) => String(g).toLowerCase())
  const gateway = ids.find((g) => RECURRING[g])
  if (!gateway) return null
  if (settings && settings.recurring_enabled === false) return null
  // The Fees screen's "Recurring" switch per fee category.
  if (!category || category.debit_order_eligible !== true) return null
  return RECURRING[gateway]
}
