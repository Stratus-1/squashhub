/**
 * Recurring payments: gateway capability + club rules.
 *
 * Which gateways can run recurring payments is declared ONCE here. Screens
 * must call `supportsRecurring()` / `clubRecurringAvailable()` and never
 * compare gateway names themselves.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { enabledGatewayIds } from "@/lib/club-gateways";

export type RecurringKind = "card" | "debit_order";

/** Gateways that support recurring collections, and how. Add new gateways here only. */
export const RECURRING_GATEWAYS: Record<string, { kind: RecurringKind; label: string; capped: boolean }> = {
  payfast: { kind: "card", label: "recurring card payment", capped: false },
  stitch: { kind: "debit_order", label: "debit order", capped: true },
};

export const supportsRecurring = (gateway: string | null | undefined) =>
  !!gateway && !!RECURRING_GATEWAYS[String(gateway).toLowerCase()];

/** First gateway the club has switched on that can run recurring payments. */
export function recurringGatewayFor(club: { payment_gateway?: string | null; payment_gateways?: string[] | null } | null | undefined) {
  return enabledGatewayIds(club).find((g) => supportsRecurring(g)) || null;
}

/** Whether a higher monthly amount needs the payer to re-approve (bank-capped rails). */
export const needsReapprovalToIncrease = (gateway: string | null | undefined) =>
  !!RECURRING_GATEWAYS[String(gateway || "").toLowerCase()]?.capped;

export const PERIOD_CHOICES = [2, 3, 4, 6, 9, 10, 12];

export interface RecurringSettings {
  club_id: string;
  recurring_enabled: boolean;
  allowed_months: number[];
  arrears_enabled: boolean;
  arrears_from: string | null;
  arrears_until: string | null;
  arrears_max_months: number;
  arrears_min_amount: number;
}

export const DEFAULT_RECURRING_SETTINGS = (clubId: string): RecurringSettings => ({
  club_id: clubId,
  recurring_enabled: true,
  allowed_months: [3, 4, 6, 10, 12],
  arrears_enabled: false,
  arrears_from: null,
  arrears_until: null,
  arrears_max_months: 6,
  arrears_min_amount: 0,
});

/** Recurring is offered when the club has a capable gateway AND the switch is on. */
export function clubRecurringAvailable(gateway: string | null | undefined, s: RecurringSettings | null | undefined) {
  return supportsRecurring(gateway) && (s?.recurring_enabled ?? true);
}

/** Periods a member may choose; for outstanding balances also capped at the max. */
export function allowedPeriods(s: RecurringSettings | null | undefined, forArrears = false): number[] {
  const base = (s?.allowed_months?.length ? s.allowed_months : [3, 4, 6, 10, 12]).filter((m) => m >= 1);
  const list = forArrears && s ? base.filter((m) => m <= s.arrears_max_months) : base;
  return [...new Set(list)].sort((a, b) => a - b);
}

/** Is the outstanding-balance offer open on `today` (YYYY-MM-DD) for this balance? */
export function arrearsOfferOpen(s: RecurringSettings | null | undefined, outstanding: number, today = new Date().toISOString().slice(0, 10)) {
  if (!s || !s.recurring_enabled || !s.arrears_enabled) return false;
  if (s.arrears_from && today < s.arrears_from) return false;
  if (s.arrears_until && today > s.arrears_until) return false;
  if (!(outstanding > 0) || outstanding < Number(s.arrears_min_amount || 0)) return false;
  return allowedPeriods(s, true).length > 0;
}

/**
 * A year of membership paid by recurring payment: the category's monthly fee x 12, or the annual
 * fee when no monthly fee is entered. Mirrors recurringTotal in supabase/functions/_shared/recurring-offer.ts.
 */
export function recurringYearTotal(annualFee: number | null | undefined, monthlyFee: number | null | undefined): number {
  const annual = Number(annualFee) || 0;
  if (monthlyFee === null || monthlyFee === undefined || !(Number(monthlyFee) > 0)) return annual;
  return Math.round(Number(monthlyFee) * 12 * 100) / 100;
}

/** A saved zero-fee membership must not inherit unrelated outstanding charges. */
export function hasMonthlyMembershipFee(
  category: { annual_fee: number; monthly_fee?: number | null } | null | undefined,
  fallbackAnnual = 0,
) {
  return category
    ? recurringYearTotal(category.annual_fee, category.monthly_fee) > 0
    : Number(fallbackAnnual) > 0;
}

/** Fee rows that are the membership fee itself (annual renewal, or the fee raised on joining). */
export const MEMBERSHIP_FEE_TYPES = ["renewal", "club"];

export interface MembershipFeeRow {
  fee_type?: string | null;
  amount?: number | string | null;
  paid?: boolean | null;
  season_year?: number | null;
  invoice_renewal_date?: string | null;
}

/**
 * The member's membership fee is paid in full, so there is nothing left to pay monthly: no
 * membership fee is unpaid and a paid one covers a fee year that still runs. The offer returns
 * three months before that year's next renewal (clubs prepare renewals then, and the monthly
 * option stays open before the new invoice is out), or as soon as a new membership invoice is unpaid.
 * `today` is the Johannesburg date, `YYYY-MM-DD`.
 */
export function membershipPaidInFull(fees: MembershipFeeRow[] | null | undefined, today: string): boolean {
  const own = (fees || []).filter((f) => MEMBERSHIP_FEE_TYPES.includes(String(f.fee_type)) && Number(f.amount || 0) > 0);
  if (own.some((f) => !f.paid)) return false;
  return own.some((f) => {
    const start = (f.invoice_renewal_date || (f.season_year ? `${f.season_year}-01-01` : "")).slice(0, 10);
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(start);
    if (!m) return false;
    // Three months before the next renewal (start + 1 year).
    const reopen = new Date(Date.UTC(Number(m[1]) + 1, Number(m[2]) - 1 - 3, Number(m[3]))).toISOString().slice(0, 10);
    return today < reopen;
  });
}

/** Monthly instalment rounded UP to the cent so the balance is always covered. */
export const monthlyInstalment = (outstanding: number, months: number) =>
  months > 0 ? Math.ceil((outstanding / months) * 100) / 100 : 0;

/** Extra to add to this charge: never more than what is left on the plan or owed. */
export function planChargeExtra(plan: { total_amount: number; monthly_extra: number; amount_collected: number }, stillOwed: number) {
  const left = Math.max(0, Number(plan.total_amount) - Number(plan.amount_collected));
  return Math.round(Math.max(0, Math.min(Number(plan.monthly_extra), left, Math.max(0, stillOwed))) * 100) / 100;
}

export function useClubRecurringSettings(clubId?: string | null) {
  return useQuery({
    queryKey: ["club-recurring-settings", clubId],
    enabled: !!clubId,
    queryFn: async (): Promise<RecurringSettings> => {
      const { data, error } = await (supabase as any)
        .from("club_recurring_settings").select("*").eq("club_id", clubId!).maybeSingle();
      if (error) throw error;
      return data ? { ...data, arrears_min_amount: Number(data.arrears_min_amount || 0) } : DEFAULT_RECURRING_SETTINGS(clubId!);
    },
  });
}

/** The next time the card is charged on this day of the month, with today in UTC, as the server counts. Never today, because the first payment is taken today; a short month uses its last day. */
export function nextDebitDate(day: number, today = new Date()): Date {
  const year = today.getUTCFullYear(), month = today.getUTCMonth();
  const inMonth = (m: number) => new Date(year, m, Math.min(day, new Date(year, m + 1, 0).getDate()));
  return inMonth(month) > new Date(year, month, today.getUTCDate()) ? inMonth(month) : inMonth(month + 1);
}

/**
 * The charge day to start with: today, so that the second payment comes a month after the first one, also from a long month into a short one.
 * In UTC, as the server counts. Only for PayFast, which never charges again on the day of approval; for Stitch that isn't known, so it stays the 1st.
 */
export const firstDebitDay = (gateway: string | null | undefined, today = new Date()) => gateway === "payfast" ? today.getUTCDate() : 1;
