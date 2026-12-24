import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { spendIncludesCourtLights } from "@/components/dashboard/AvailableToSpendCard";
import { useGoBookMemberBalance } from "@/components/GoBookBalance";
import { useClubCurrency } from "@/hooks/use-currency";
import { useFreeLightsMember } from "@/hooks/use-free-lights";
import { useSpendSummary } from "@/hooks/use-spend-summary";
import type { SpendSummary } from "@/lib/account-charge-gate";
import { memberGoBookBalance } from "@/lib/gobook-member-balance";

type Money = (amount: number, decimals?: number) => string;

function Row({ name, note, amount, due, warn, children }: { name: string; note?: string; amount?: string; /** Money the member owes. */ due?: boolean; /** The note asks the member to do something. */ warn?: boolean; children?: ReactNode }) {
  return (
    <li>
      <p><strong>{name}</strong>{note && <span className={warn ? "is-due" : undefined}>{note}</span>}</p>
      {amount && <b className={due ? "is-due" : undefined}>{amount}</b>}
      {children}
    </li>
  );
}

export type AccountAmounts = {
  spend?: SpendSummary;
  loading?: boolean;
  failed?: boolean;
  freeLights?: { remaining: number; used: number; limit: number | null } | null;
  /** Only for clubs that book through GoBook, whose Lights credit is a separate account. */
  goBook?: { credit: number | null } | null;
  includesCourtLights?: boolean;
  barEnabled?: boolean;
  money: Money;
};

/** The words and amounts for what a member has and owes, the same wherever they show. */
export function accountLines({ spend, loading, failed, goBook, includesCourtLights, barEnabled, money }: AccountAmounts) {
  const r = (amount: number) => money(Math.abs(amount), 2);
  const nothing = !!spend && spend.available <= 0;
  // Reaching a booking minimum above zero opens the bar again too, so one amount covers both.
  const oneAmount = !!spend && spend.bookingShortfall > 0 && Number(spend.bookingMin) > 0;
  const asks = spend ? [
    spend.bookingShortfall > 0 && `Top up at least ${r(spend.bookingShortfall)} to book a court${oneAmount && spend.barBlocked ? " or charge bar and shop items" : ""}`,
    spend.barBlocked && !oneAmount && `Top up ${spend.available < 0 ? `at least ${r(spend.available)}` : "your account"} to charge bar and shop items`,
  ].filter(Boolean) : [];
  const includes = [includesCourtLights && "court lights", spend && spend.allowance > 0 && `${r(spend.allowance)} you may owe`].filter(Boolean).join(" and ");
  const note = failed ? "Could not load your balance" : loading ? "Loading your balance" : asks.length ? asks.join(". ")
    : [includes && `Including ${includes}`, goBook && "Without your GoBook Lights credit"].filter(Boolean).join(". ") || "Top up by card or EFT";
  // In credit with nothing extra to owe, the balance is the amount to spend: don't show it twice.
  const balance = !!spend && (spend.owing > 0 || (spend.owing < 0 && spend.allowance > 0));
  return {
    available: { name: nothing ? "Nothing available to spend" : "Available to spend", note, warn: !!failed || asks.length > 0, amount: spend && money(Math.max(0, spend.available), 2), due: nothing },
    fees: {
      note: !spend ? "Your payments and invoices" : spend.owing > 0 ? `Owing${barEnabled ? ", fees and bar together" : ""}` : balance ? "In credit" : "Nothing due",
      amount: balance ? r(spend.owing) : undefined, due: !!spend && spend.owing > 0,
    },
  };
}

/**
 * Account on the member Home: one line per amount, with its button. The club keeps one balance for fees and the
 * bar, so do not list those apart: the same debt would show twice. What a member must act on stays in the line;
 * the rest goes under "How is this worked out?".
 */
export function AccountRows(amounts: AccountAmounts) {
  const { spend, freeLights, goBook, includesCourtLights, barEnabled, money } = amounts;
  const [explained, setExplained] = useState(false);
  const r = (amount: number) => money(Math.abs(amount), 2);
  const lines = accountLines(amounts);
  return <>
    <ul className="member-pilot-cash">
      <Row {...lines.available}>
        <Link className="is-main" to="/my-account" aria-label="Top up credit">Top up</Link>
      </Row>
      <Row name="Membership and fees" amount={lines.fees.amount} due={lines.fees.due}
        note={lines.fees.note}>
        <Link to="/my-account" aria-label="Statement and membership">Statement</Link>
      </Row>
      {freeLights && <Row name="Free lights" amount={freeLights.limit == null ? "Unlimited" : money(freeLights.remaining, 2)}
        note={freeLights.limit == null ? "Available to spend" : `Used ${r(freeLights.used)} of ${r(freeLights.limit)}. Resets on 1 January`} />}
      {barEnabled && <Row name="Bar / POS" note="Your tab at the bar"><Link to="/honesty-bar" aria-label="Open your bar tab">Open</Link></Row>}
    </ul>
    {spend && <button type="button" className="member-pilot-text-link" aria-expanded={explained} onClick={() => setExplained(!explained)}>How is this worked out?</button>}
    {spend && explained && <div className="member-pilot-soft-line">
      <p>Available = what you’re allowed to owe (unpaid fees on a recurring payment plus any credit the club has given you) minus what you currently owe. Money paid in advance adds to it.</p>
      {spend.allowance > 0 && <p>Allowed to owe: {r(spend.allowance)}.</p>}
      {includesCourtLights && <p>Your court-light fees are paid from this member account.</p>}
      {spend.bookingMin != null && <p>{spend.bookingShortfall > 0 ? "" : "Court bookings OK. "}Minimum to book a court: {r(spend.bookingMin)}.</p>}
      {goBook && <p>This is your SquashHub member account. It excludes your GoBook Lights credit{goBook.credit != null && <>, which amounts to {money(goBook.credit, 2)}</>}. Top up Lights under Courts or My Account.</p>}
    </div>}
  </>;
}

/** The same reads as the account card other clubs show on Home. */
export function useAccountAmounts({ clubId, memberId, club, barEnabled }: { clubId?: string | null; memberId: string | null; club?: Parameters<typeof spendIncludesCourtLights>[0]; barEnabled?: boolean }): AccountAmounts {
  const { data: spend, isLoading, error } = useSpendSummary(clubId, memberId);
  const { data: free, error: freeError } = useFreeLightsMember(memberId);
  const { enabled: usesGoBook, query: goBook } = useGoBookMemberBalance(clubId, memberId);
  const { format } = useClubCurrency();
  return {
    spend: error ? undefined : spend, loading: isLoading, failed: !!error, money: format, barEnabled,
    includesCourtLights: spendIncludesCourtLights(club),
    freeLights: !freeError && free?.applies && (free.override ?? free.by_category)
      ? { remaining: Number(free.remaining ?? 0), used: Number(free.used ?? 0), limit: free.yearly_limit == null ? null : Number(free.yearly_limit) } : null,
    goBook: usesGoBook ? { credit: goBook.data?.state === "available" ? (goBook.data.accounts ?? []).reduce((sum, account) => sum + memberGoBookBalance(account.balance), 0) : null } : null,
  };
}

export function MemberHomeAccount(member: Parameters<typeof useAccountAmounts>[0]) {
  return <AccountRows {...useAccountAmounts(member)} />;
}
