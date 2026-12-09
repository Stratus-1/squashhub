// Mirrors RECURRING_GATEWAYS in src/lib/recurring-payments.ts.
export const RECURRING: Record<string, string> = { payfast: 'recurring card payment', stitch: 'debit order' }

type ClubGateways = { payment_gateway?: string | null; payment_gateways?: string[] | null } | null | undefined

/** First gateway the club has switched on that can run recurring payments. */
export function recurringGateway(club: ClubGateways): string | null {
  const ids = [...(club?.payment_gateways ?? []), club?.payment_gateway].filter(Boolean).map((g) => String(g).toLowerCase())
  return ids.find((g) => RECURRING[g]) ?? null
}

/** How this member may pay monthly, or null when the club or the fee category does not offer it. */
export function recurringOffer(
  club: ClubGateways,
  settings: { recurring_enabled?: boolean | null } | null | undefined,
  category: { debit_order_eligible?: boolean | null } | null | undefined,
): string | null {
  const gateway = recurringGateway(club)
  if (!gateway) return null
  if (settings && settings.recurring_enabled === false) return null
  // The Fees screen's "Recurring" switch per fee category.
  if (!category || category.debit_order_eligible !== true) return null
  return RECURRING[gateway]
}

/** Periods a member may choose (same default as the My Account screen). */
export function allowedMonths(settings: { allowed_months?: number[] | null } | null | undefined): number[] {
  const base = (settings?.allowed_months?.length ? settings.allowed_months : [3, 4, 6, 10, 12]).map(Number).filter((m) => m >= 1)
  return [...new Set(base)].sort((a, b) => a - b)
}

/** Monthly instalment rounded UP to the cent so the fee is always covered. */
export const instalment = (amount: number, months: number) => (months > 0 ? Math.ceil((amount / months) * 100 - 1e-9) / 100 : 0)

/** Is a "set up recurring payment" link still inside its validity window? */
export const linkOpen = (expiresEpochSeconds: number, nowMs: number) =>
  Number.isFinite(expiresEpochSeconds) && expiresEpochSeconds * 1000 > nowMs
