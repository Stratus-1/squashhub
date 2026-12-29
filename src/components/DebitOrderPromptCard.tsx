import { useEffect, useMemo, useState } from "react";
import { clubRecurringAvailable, recurringGatewayFor } from "@/lib/recurring-payments";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fromExt } from "@/lib/supabase-ext";
import { checkBookingBalance } from "@/lib/booking-balance-gate";
import { longDate, todayJohannesburg } from "@/lib/invoices/invoice-date";
import { HomeNotice } from "@/components/MemberHomeNotices";
import { useClubCurrency } from "@/hooks/use-currency";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Banknote, X } from "lucide-react";

const DISMISS_KEY = "sh.debit.prompt.dismissedUntil";
type Fee = { id: string; fee_label: string | null; paid_by_member_id?: string | null; invoice_issued_at?: string | null; invoice_due_date?: string | null };
type Entry = { fee_payment_id: string; debit: number | null; credit: number | null };
type Part = { amount: number; by: string };

const total = (parts: Part[]) => parts.reduce((sum, p) => sum + p.amount, 0);
/** Money in the account pays the oldest fee first, so the day to name is that of the oldest fee it doesn't cover. */
const firstDay = (parts: Part[], owed: number) => {
  let left = owed;
  return [...parts].sort((a, b) => b.by.localeCompare(a.by)).find((p) => (left -= p.amount) < 0.005)?.by ?? "";
};

/**
 * Shows the "Switch to a monthly debit order" prompt only when:
 *  1. The club's active payment gateway supports recurring pulls (Stitch or PayFast).
 *  2. The member has no active/pending mandate.
 *  3. Fees have actually been raised and are still unpaid on a category flagged
 *     `debit_order_eligible = true` (i.e. actually pullable by the gateway).
 *  4. The account doesn't cover the fee. One that is due comes first. The notice also
 *     says by when an invoice must be paid that was sent but isn't due yet.
 *
 * Members who owe nothing — and non-eligible fees (once/off, EFT-only, etc.) —
 * never trigger the prompt.
 *
 * `notice` is one row on the member Home, under its rules in MemberHomeNotices.
 */
export default function DebitOrderPromptCard({ clubMemberId, notice = false }: { clubMemberId: string | null | undefined; notice?: boolean }) {
  const navigate = useNavigate();
  const { format } = useClubCurrency();
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const until = localStorage.getItem(DISMISS_KEY);
    if (until && Date.now() < Number(until)) setHidden(true);
  }, []);

  const { data } = useQuery({
    enabled: !!clubMemberId,
    queryKey: ["debit-prompt", clubMemberId],
    queryFn: async () => {
      // 1) Look up the member's club so we can check the gateway + eligible fee labels.
      const { data: member } = await supabase
        .from("club_members")
        .select("club_id")
        .eq("id", clubMemberId!)
        .maybeSingle();
      const clubId = member?.club_id;
      if (!clubId) return { eligible: false, outstanding: 0 };

      const [clubRes, settingsRes, mandateRes, catRes, assocRes, nbRes, feesRes] = await Promise.all([
        supabase.from("clubs").select("payment_gateway, payment_gateways").eq("id", clubId).maybeSingle(),
        (supabase as any).from("club_recurring_settings").select("*").eq("club_id", clubId).maybeSingle(),
        fromExt("stitch_mandates").select("id, status")
          .eq("club_member_id", clubMemberId!).in("status", ["active", "pending"]).limit(1),
        fromExt("member_fee_categories").select("name")
          .eq("club_id", clubId).eq("debit_order_eligible", true),
        fromExt("league_associations").select("name, abbreviation")
          .eq("club_id", clubId).eq("debit_order_eligible", true),
        fromExt("national_body_fees").select("body_name, abbreviation")
          .eq("club_id", clubId).eq("debit_order_eligible", true),
        supabase.from("club_member_fee_payments").select("id, fee_label, paid_by_member_id, invoice_issued_at, invoice_due_date")
          .eq("club_member_id", clubMemberId!).eq("paid", false)
          // What the club itself pays to the associations is not the member's.
          .not("fee_type", "in", "(club_payable_assoc,club_payable_national)"),
      ]);

      // Gate 1: a recurring-capable gateway is on and the club allows recurring.
      const gateway = recurringGatewayFor(clubRes.data as any);
      if (!clubRecurringAvailable(gateway, settingsRes.data as any)) {
        return { eligible: false, outstanding: 0 };
      }
      // Gate 2: no active/pending mandate already.
      if ((mandateRes.data || []).length > 0) {
        return { eligible: false, outstanding: 0 };
      }

      // Build the eligible-label set (lowercased for match).
      const labels = new Set<string>();
      (catRes.data || []).forEach((r: any) => r.name && labels.add(String(r.name).toLowerCase()));
      (assocRes.data || []).forEach((r: any) => {
        if (r.name) labels.add(String(r.name).toLowerCase());
        if (r.abbreviation) labels.add(String(r.abbreviation).toLowerCase());
      });
      (nbRes.data || []).forEach((r: any) => {
        if (r.body_name) labels.add(String(r.body_name).toLowerCase());
        if (r.abbreviation) labels.add(String(r.abbreviation).toLowerCase());
      });

      // What the books hold for each fee, as on Account. An invoice that isn't sent yet can be in them or not.
      const fees = (feesRes.data || []) as Fee[];
      const { data: entries, error } = await fromExt("club_journal_entries").select("fee_payment_id, debit, credit")
        .eq("club_member_id", clubMemberId!).eq("club_id", clubId).in("account", ["debtors", "member_credits"])
        .in("fee_payment_id", fees.map((f) => f.id));
      if (error) throw error;
      const booked = (id: string) => ((entries || []) as Entry[]).reduce((sum, e) => e.fee_payment_id === id ? sum + Number(e.debit || 0) - Number(e.credit || 0) : sum, 0);

      // Only this member's own fees count. One that is due later, or that somebody else pays,
      // is taken off the balance too: what is left then can be a bar tab.
      const today = todayJohannesburg();
      const now: Part[] = [], soon: Part[] = [];
      let notNow = 0;
      for (const f of fees) {
        const lbl = String(f.fee_label || "").toLowerCase();
        // The last day to pay, from the club's fee settings, as the invoice has it.
        const by = (f.invoice_due_date || "").slice(0, 10);
        const mine = !f.paid_by_member_id || f.paid_by_member_id === clubMemberId;
        if (!mine || by > today) notNow += booked(f.id);
        if (!mine || !lbl || ![...labels].some((el) => lbl.includes(el)) || (by > today && !f.invoice_issued_at)) continue;
        const amount = booked(f.id);
        if (amount > 0) (by > today ? soon : now).push({ amount, by });
      }

      // Gate 3: fees must actually have been raised.
      if (!now.length && !soon.length) return { eligible: false, outstanding: 0 };

      // Gate 4: never more than the member owes. planAllowedDebt is no help here: it holds relatives' fees too.
      const { currentOwing } = await checkBookingBalance({ clubMemberId: clubMemberId!, clubId, minBookingBalance: null });
      const due = Math.min(total(now), Number(currentOwing) - notNow);
      if (due > 0) return { eligible: true, outstanding: due, by: firstDay(now, due) };
      const early = Math.min(total(soon), Number(currentOwing) - notNow + total(soon));
      return early > 0 ? { eligible: true, outstanding: early, by: firstDay(soon, early), early: true } : { eligible: false, outstanding: 0 };
    },
  });

  const visible = useMemo(() => {
    if (hidden || !data || !data.eligible || (data.early && !notice)) return false;
    return data.outstanding > 0;
  }, [hidden, data, notice]);

  if (!visible) return null;

  const dismiss = () => {
    // The notice is back on the last day to pay, and every week after that.
    const days = notice && data!.by && !data!.early ? 7 : 30;
    const until = Math.min(Date.now() + days * 24 * 60 * 60 * 1000, data!.early ? Date.parse(`${data!.by}T00:00:00+02:00`) : Infinity);
    localStorage.setItem(DISMISS_KEY, String(until));
    setHidden(true);
  };

  // "31 Jan 2027": short, so it fits on a narrow phone.
  const by = longDate(data!.by).replace(/ (\w{3})\w* /, " $1 ");
  const overdue = !!by && data!.by! < todayJohannesburg();
  const amount = format(data!.outstanding, 2);

  if (notice) return (
    // Once put away, the id differs, so it can come back.
    <HomeNotice id={`card-payment:${localStorage.getItem(DISMISS_KEY) ?? ""}`} priority={4.5} onHide={dismiss} problem={overdue}
      title={overdue ? "Club fee overdue" : by ? `Club fee due by ${by}` : "Your club fee is due"}
      detail={overdue ? `${amount} was due by ${by}` : `${amount}. Pay it all, or monthly.`}>
      <Link className="is-yes" to="/my-account">Top up</Link>
    </HomeNotice>
  );

  return (
    <Card className="p-3 border-sky-500/40 bg-sky-500/5">
      <div className="flex items-start gap-3">
        <div className="rounded-full bg-sky-500/15 p-2"><Banknote className="h-4 w-4 text-sky-700 dark:text-sky-400" /></div>
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold">Switch to monthly card payment</div>
          <p className="text-xs text-muted-foreground">
            {data!.outstanding > 0
              ? `You have R${data!.outstanding.toFixed(0)} outstanding. Set up automatic monthly card payments once and never miss a fee again.`
              : "Set up automatic monthly card payments once and never miss a club fee again."}
          </p>
          <div className="mt-2 flex gap-2">
            <Button size="sm" className="h-7 text-xs" onClick={() => navigate("/my-account#recurring-payments")}>Set up</Button>
            <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={dismiss}>Not now</Button>
          </div>
        </div>
        <button onClick={dismiss} className="text-muted-foreground hover:text-foreground" aria-label="Dismiss"><X className="h-3.5 w-3.5" /></button>
      </div>
    </Card>
  );
}
