// Shared wallet auto-settlement helper.
//
// When a member tops up their wallet (Stitch / Yoco / Paynow "topup" purpose),
// immediately apply the topped-up funds against their outstanding club fees
// (oldest first). This mirrors the manual "Pay from credit balance" flow so a
// member who has effectively paid is not left with unpaid fee rows — which
// otherwise keeps nudging them (e.g. the recurring-payment prompt) even though
// money is sitting in their wallet.
//
import { todayJohannesburg } from "./invoice-date.ts";

// Idempotent by construction: it only touches fees that are still unpaid at
// call time, and settlement is driven by the payment provider's once-off
// finalisation which itself is guarded against double-processing.

/**
 * Sum of recent card/EFT GoBook Lights top-ups that this payment may be
 * funding: still waiting for payment, released for sending, or sent within
 * the last few minutes (i.e. released by the payment being settled now).
 */
export async function earmarkedLightsAmount(admin: any, clubMemberId: string): Promise<number> {
  const since = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
  const releasedSince = Date.now() - 15 * 60 * 1000;
  const { data, error } = await admin
    .from("gobook_lights_topups")
    .select("amount, status, updated_at")
    .eq("club_member_id", clubMemberId)
    .in("method", ["card", "eft"])
    .in("status", ["awaiting_payment", "ready", "submitting", "submitted", "posted"])
    .gte("created_at", since);
  if (error) throw error;
  let total = 0;
  for (const r of data || []) {
    const pending = ["awaiting_payment", "ready", "submitting"].includes(String(r.status));
    const justSent = !pending && new Date(r.updated_at).getTime() >= releasedSince;
    if (pending || justSent) total += Number(r.amount) || 0;
  }
  return total;
}

/** True for a fee a top-up must not pay ahead on: invoice not yet due, or renewal period not started. */
export function feeNotOwedYet(
  fee: { invoice_issued_at?: string | null; invoice_due_date?: string | null; invoice_renewal_date?: string | null },
  today: string,
): boolean {
  const day = (v?: string | null) => (v ? String(v).slice(0, 10) : "");
  if (fee.invoice_issued_at && day(fee.invoice_due_date) > today) return true;
  return day(fee.invoice_renewal_date) > today;
}

export async function autoSettleFeesFromTopup(
  admin: any,
  opts: {
    clubId: string;
    clubMemberId: string;
    amount: number;
    /** Short tag appended to the ledger description, e.g. "Stitch". */
    sourceTag: string;
  },
) {
  const { clubId, clubMemberId, sourceTag } = opts;
  let remaining = Number(opts.amount);
  if (!clubId || !clubMemberId || !(remaining > 0)) return;

  // Protect the club's floating booking balance: a top-up first fills the
  // member's required buffer (e.g. R20 at Gordon's Bay); only money above the
  // buffer is swept onto old fees. Without this, a top-up made to unblock
  // bookings was immediately swallowed by the oldest unpaid fee.
  try {
    const { data: clubRow } = await admin
      .from("clubs")
      .select("min_booking_balance")
      .eq("id", clubId)
      .maybeSingle();
    const buffer = Number(clubRow?.min_booking_balance ?? 0);
    if (buffer > 0) remaining = Math.max(0, remaining - buffer);
  } catch (e) {
    console.error("auto-settle: club buffer lookup failed, settling full amount:", e);
  }
  if (remaining <= 0) return;

  // Card/EFT money paid for a GoBook Lights top-up travels through this same
  // wallet top-up, but it is earmarked for Lights and is sent to GoBook (with a
  // matching statement debit). It must never also settle club fees, otherwise
  // fee rows show paid while the debtor balance still owes them.
  try {
    remaining = Math.max(0, remaining - (await earmarkedLightsAmount(admin, clubMemberId)));
  } catch (e) {
    // Fail safe: if we cannot tell, leave the money as balance rather than
    // risk marking fees paid with Lights money.
    console.error("auto-settle: lights earmark lookup failed, skipping:", e);
    return;
  }
  if (remaining <= 0) return;

  const { data: unpaid, error } = await admin
    .from("club_member_fee_payments")
    .select("id, fee_label, amount, fee_type, invoice_issued_at, invoice_due_date, invoice_renewal_date")
    .eq("club_member_id", clubMemberId)
    .eq("paid", false)
    .order("created_at", { ascending: true });
  if (error) {
    console.error("auto-settle: fee lookup failed:", error);
    return;
  }

  // A member on an active recurring arrangement is already paying their fees
  // monthly — a top-up must stay as balance (it covers lights, bar and court
  // fees), not be swallowed by the very fees the arrangement is settling.
  try {
    const { data: mandate } = await admin
      .from("stitch_mandates")
      .select("id")
      .eq("club_member_id", clubMemberId)
      .eq("status", "active")
      .eq("frequency", "monthly")
      .is("suspended_at", null)
      .maybeSingle();
    if (mandate) return;
  } catch (e) {
    console.error("auto-settle: mandate lookup failed:", e);
  }

  // A top-up is spending money (courts, lights, bar). It never pays ahead on
  // a fee that is not owed yet: an issued invoice before its due date, or a
  // renewal for a period that has not started. Those fees stay whole, so the
  // member's spending allowance (member_account_gate) keeps covering them and
  // the top-up remains available to spend.
  const today = todayJohannesburg();
  const fees = (unpaid || []).filter((f: any) => Number(f.amount) > 0 && !feeNotOwedYet(f, today));
  if (!fees.length) return;

  const settledLabels: string[] = [];
  let settledTotal = 0;

  for (const fee of fees) {
    if (remaining <= 0) break;
    const feeAmt = Number(fee.amount);
    const deduction = Math.min(remaining, feeAmt);
    remaining -= deduction;
    settledTotal += deduction;
    settledLabels.push(String(fee.fee_label || "Club fee"));

    if (deduction >= feeAmt - 0.001) {
      // Fully settled. Keep the original amount on the row for reporting —
      // `paid` is the settlement flag.
      await admin
        .from("club_member_fee_payments")
        .update({ paid: true, paid_at: new Date().toISOString(), settled_from_wallet: true })
        .eq("id", fee.id);
    } else {
      // Partially settled — reduce the outstanding amount.
      await admin
        .from("club_member_fee_payments")
        .update({ amount: feeAmt - deduction })
        .eq("id", fee.id);
    }
  }

  if (settledTotal > 0) {
    const { error: txErr } = await admin.from("member_credit_transactions").insert({
      club_id: clubId,
      club_member_id: clubMemberId,
      amount: settledTotal,
      type: "debit",
      method: "credit",
      description: `Fee payment from wallet: ${settledLabels.join(", ")} [${sourceTag} auto-settle]`,
      status: "confirmed",
      confirmed_at: new Date().toISOString(),
    });
    if (txErr) console.error("auto-settle: credit_tx insert failed:", txErr);
  }
}
