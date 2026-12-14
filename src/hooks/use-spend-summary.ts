import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { computeSpendSummary } from "@/lib/account-charge-gate";
import { notYetDueInvoices, todayJohannesburg } from "@/lib/invoices/invoice-date";

/** Read-only composition of the existing booking-eligibility and bar-preview checks. Fails closed to hidden. */
export function useSpendSummary(clubId?: string | null, memberId?: string | null) {
  return useQuery({
    queryKey: ["member-spend-summary", clubId, memberId],
    enabled: !!clubId && !!memberId,
    staleTime: 15_000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const [elig, bar, club, fees] = await Promise.all([
        supabase.rpc("member_booking_eligibility", { _club_id: clubId!, _club_member_id: memberId!, _extra: 0 }),
        (supabase as any).rpc("bar_account_charge_preview", { _club_member_id: memberId }),
        (supabase as any).from("clubs").select("min_booking_balance").eq("id", clubId).maybeSingle(),
        (supabase as any).from("club_member_fee_payments")
          .select("id, club_member_id, paid_by_member_id, paid, amount, invoice_issued_at, invoice_due_date")
          .or(`club_member_id.eq.${memberId},paid_by_member_id.eq.${memberId}`)
          .eq("paid", false).not("invoice_issued_at", "is", null),
      ]);
      if (elig.error) throw elig.error;
      const e = elig.data as any;
      const p = bar.error ? null : (Array.isArray(bar.data) ? bar.data[0] : bar.data);
      const min = club.data?.min_booking_balance;
      // An invoice that is not due yet is left out of both sides, so the balance shows as if it were not there.
      const planAllowed = Number(e?.planAllowedDebt ?? 0);
      const mine = ((fees.data as any[]) ?? []).filter((f) => f.club_member_id !== memberId || !f.paid_by_member_id || f.paid_by_member_id === memberId);
      const notDue = Math.min(planAllowed, notYetDueInvoices(mine, todayJohannesburg()).reduce((s, f) => s + Number(f.amount || 0), 0));
      return computeSpendSummary({
        currentOwing: Number(e?.currentOwing ?? 0) - notDue,
        mandateAllowance: planAllowed - notDue,
        approvedCredit: Number(e?.approvedCredit ?? 0),
        bookingMin: min == null ? null : Number(min),
        barGated: !!(p?.bar_gated || p?.shop_gated),
      });
    },
  });
}
