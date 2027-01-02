/**
 * Gateway payouts: one bank deposit from a payment gateway (e.g. Stitch) is the
 * sum of payments the app already recorded, less the gateway's payout fee.
 * Pure grouping rules; nothing here reads or writes the database.
 */
import { format } from "date-fns";

export type GatewayProvider = "stitch" | "payfast" | "yoco";

/** One ledger journal with its net movement on the bank account. */
export type GatewayJournal = {
  journal_ref: string;
  created_at: string;
  net_bank: number;
  description: string;
  member_name?: string | null;
  has_fee?: boolean;
  payout_id?: string | null;
};

/** A payment with the fee entries and fee corrections that belong to it. */
export type GatewayBundle = {
  key: string;
  provider: GatewayProvider | null;
  at: string;
  refs: string[];
  net: number;
  label: string;
  member: string | null;
  payoutId: string | null;
};

export type PayoutProposal = {
  keys: string[];
  fee: number;
  total: number;
  /** total − fee − deposit; zero when the payout balances. */
  difference: number;
  exact: boolean;
};

const cents = (n: number) => Math.round(Number(n || 0) * 100);
const rands = (c: number) => Math.round(c) / 100;
const localDay = (iso: string) => format(new Date(iso), "yyyy-MM-dd");
const TAG = /\s*\[(stitch|payfast|yoco)\]\s*$/i;
const FEE_MARK = " — gateway fee";
const ORIGINAL = /original journal ([0-9a-f]{8}-[0-9a-f-]{27})/i;

export function gatewayProviderOf(text: string | null | undefined): GatewayProvider | null {
  const t = String(text || "");
  if (/stitch/i.test(t)) return "stitch";
  if (/payfast/i.test(t)) return "payfast";
  if (/yoco/i.test(t)) return "yoco";
  return null;
}

/** Which gateway a bank statement deposit came from. Only Stitch deposits are grouped for now. */
export function gatewayOfBankLine(row: { amount: number; description: string }): GatewayProvider | null {
  return Number(row.amount) > 0 && /stitch/i.test(row.description || "") ? "stitch" : null;
}

/** A payout is checked only when every journal under it has the Treasurer's check. */
export function payoutIsReconciled(refs: string[], reconciledRefs: Set<string>): boolean {
  return refs.length > 0 && refs.every((ref) => reconciledRefs.has(ref));
}

/** Deposit dates and the same checked/unchecked split as the surrounding Bank list. */
export function payoutInView(date: string, refs: string[], filter: {
  reconciledRefs: Set<string>; showReconciled: boolean; from?: string; to?: string;
}): boolean {
  if (filter.from && date < filter.from) return false;
  if (filter.to && date > filter.to) return false;
  return payoutIsReconciled(refs, filter.reconciledRefs) === filter.showReconciled;
}

/**
 * Group journals into payments: a payment journal, the fee journal posted with it
 * (same wording, same moment) and any "actual fee correction" that names one of them.
 * Journals already in a payout and those still free never share a bundle.
 */
export function buildGatewayBundles(journals: GatewayJournal[]): GatewayBundle[] {
  const sorted = [...journals].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.journal_ref.localeCompare(b.journal_ref));
  const groupOf = new Map<string, string>();
  const groups = new Map<string, GatewayJournal[]>();
  const add = (key: string, j: GatewayJournal) => {
    groupOf.set(j.journal_ref, key);
    groups.set(key, [...(groups.get(key) || []), j]);
  };
  const isFee = (j: GatewayJournal) => j.net_bank < 0 && j.description.includes(FEE_MARK);
  const isCorrection = (j: GatewayJournal) => ORIGINAL.test(j.description);
  const payments = sorted.filter((j) => j.net_bank > 0 && !isCorrection(j));
  for (const p of payments) add(p.journal_ref, p);

  for (const f of sorted.filter((j) => isFee(j) && !isCorrection(j))) {
    const base = f.description.split(FEE_MARK)[0].trim();
    const t = new Date(f.created_at).getTime();
    const owner = payments.find(
      (p) => Math.abs(new Date(p.created_at).getTime() - t) <= 5000 && p.description.replace(TAG, "").trim() === base,
    );
    add(owner ? owner.journal_ref : f.journal_ref, f);
  }
  for (const c of sorted.filter(isCorrection)) {
    const target = c.description.match(ORIGINAL)?.[1]?.toLowerCase();
    const key = target ? groupOf.get(target) : undefined;
    add(key ?? c.journal_ref, c);
  }
  for (const j of sorted) if (!groupOf.has(j.journal_ref)) add(j.journal_ref, j);

  // A card payment that names no gateway (e.g. a bar card sale) went through the gateway
  // the club was using at the time: the nearest named payment before it, else the next one.
  const named = [...groups].map(([key, members]) => ({
    key,
    at: (members.find((m) => m.journal_ref === key) ?? members[0]).created_at,
    provider: members.map((m) => gatewayProviderOf(m.description)).find(Boolean) ?? null,
  })).sort((x, y) => x.at.localeCompare(y.at));
  const providerOfGroup = new Map<string, GatewayProvider | null>();
  let last: GatewayProvider | null = null;
  for (const g of named) { if (g.provider) last = g.provider; providerOfGroup.set(g.key, g.provider ?? last); }
  let next: GatewayProvider | null = null;
  for (const g of [...named].reverse()) { if (g.provider) next = g.provider; if (!providerOfGroup.get(g.key)) providerOfGroup.set(g.key, next); }

  const out: GatewayBundle[] = [];
  for (const [key, members] of groups) {
    const provider = providerOfGroup.get(key) ?? null;
    const lead = members.find((m) => m.journal_ref === key) ?? members[0];
    const byPayout = new Map<string, GatewayJournal[]>();
    for (const m of members) {
      const k = m.payout_id || "";
      byPayout.set(k, [...(byPayout.get(k) || []), m]);
    }
    for (const [payoutId, part] of byPayout) {
      out.push({
        key: payoutId ? `${key}:${payoutId}` : key,
        provider,
        at: lead.created_at,
        refs: part.map((m) => m.journal_ref),
        net: rands(part.reduce((s, m) => s + cents(m.net_bank), 0)),
        label: lead.description.replace(TAG, "").trim(),
        member: part.map((m) => m.member_name).find(Boolean) ?? null,
        payoutId: payoutId || null,
      });
    }
  }
  return out.sort((a, b) => a.at.localeCompare(b.at) || a.key.localeCompare(b.key));
}

/** Payments of this gateway, not yet in a payout, recorded on or before the deposit date. */
export function eligibleBundles(bundles: GatewayBundle[], provider: GatewayProvider, depositDate: string): GatewayBundle[] {
  return bundles.filter((b) => !b.payoutId && b.provider === provider && localDay(b.at) <= depositDate);
}

/**
 * Propose the payments in a deposit: an unbroken run, in date order, whose total
 * equals the deposit plus the payout fee. The run starting at the oldest free
 * payment wins, then the most recent one. Without an exact run, the closest run
 * from the oldest free payment is returned with its difference.
 */
export function proposePayout(input: {
  depositDate: string;
  depositAmount: number;
  provider: GatewayProvider;
  bundles: GatewayBundle[];
  feePerPayout?: number | null;
  /** When the gateway made the payout (from its own report): payments after this moment cannot be in it. */
  cutoffAt?: string | null;
}): PayoutProposal {
  if (input.cutoffAt) {
    const cut = new Date(input.cutoffAt).getTime();
    const before = input.bundles.filter((b) => /payout fee/i.test(b.label) || new Date(b.at).getTime() <= cut);
    const early = proposePayout({ ...input, bundles: before, cutoffAt: null });
    if (early.exact) return early;
  }
  const eligible = eligibleBundles(input.bundles, input.provider, input.depositDate);
  // A payout fee already in the books for this deposit's day is used instead of posting it again.
  const isPayoutFee = (x: GatewayBundle) => /payout fee/i.test(x.label);
  const booked = eligible.filter((x) => isPayoutFee(x) && localDay(x.at) === input.depositDate);
  const bookedFee = -booked.reduce((s, x) => s + cents(x.net), 0);
  const list = eligible.filter((x) => !isPayoutFee(x));
  const deposit = cents(input.depositAmount);
  const configured = Math.max(0, cents(input.feePerPayout ?? 0));
  const prefix = [0];
  for (const x of list) prefix.push(prefix[prefix.length - 1] + cents(x.net));
  /** `own` = payout fee still to be posted; `extra` = fee entries already booked that join the payout. */
  const make = (i: number, e: number, own: number, extra: GatewayBundle[], exact: boolean): PayoutProposal => {
    const total = prefix[e] - prefix[i] + extra.reduce((s, x) => s + cents(x.net), 0);
    return {
      keys: [...list.slice(i, e), ...extra].map((x) => x.key),
      fee: rands(own),
      total: rands(total),
      difference: rands(total - own - deposit),
      exact,
    };
  };
  const options: Array<{ own: number; extra: GatewayBundle[]; target: number }> = [];
  if (bookedFee > 0) options.push({ own: 0, extra: booked, target: deposit + bookedFee });
  if (configured > 0) options.push({ own: configured, extra: [], target: deposit + configured });
  options.push({ own: 0, extra: [], target: deposit });

  for (const o of options) {
    let best: [number, number] | null = null;
    for (let i = 0; i < list.length; i++) {
      for (let e = i + 1; e <= list.length; e++) {
        if (prefix[e] - prefix[i] !== o.target) continue;
        if (i === 0) return make(i, e, o.own, o.extra, true);
        if (!best || e > best[1]) best = [i, e];
      }
    }
    if (best) return make(best[0], best[1], o.own, o.extra, true);
  }

  const first = options[0];
  let bestEnd = 0;
  let bestGap = Infinity;
  for (let e = 1; e <= list.length; e++) {
    const gap = Math.abs(prefix[e] - first.target);
    if (gap < bestGap) { bestGap = gap; bestEnd = e; }
  }
  return make(0, bestEnd, first.own, first.extra, false);
}

/** Totals for the payments the Treasurer has ticked. */
export function payoutTotals(selected: GatewayBundle[], fee: number, depositAmount: number) {
  const total = selected.reduce((s, b) => s + cents(b.net), 0);
  return { total: rands(total), difference: rands(total - cents(fee) - cents(depositAmount)) };
}

/**
 * What the books show in Bank that the gateway has not paid over yet: free
 * payments recorded after the last payment in any confirmed payout. Free
 * payments older than that are returned separately. Null until a payout exists.
 */
export function heldByGateway(bundles: GatewayBundle[], provider: GatewayProvider) {
  const mine = bundles.filter((b) => b.provider === provider);
  const lastPaid = mine.filter((b) => b.payoutId).map((b) => b.at).sort().pop();
  if (!lastPaid) return null;
  const free = mine.filter((b) => !b.payoutId);
  const held = free.filter((b) => b.at > lastPaid);
  const older = free.filter((b) => b.at <= lastPaid);
  const sum = (l: GatewayBundle[]) => rands(l.reduce((s, b) => s + cents(b.net), 0));
  return { held, heldTotal: sum(held), older, olderTotal: sum(older) };
}

/** One payment or fee from the gateway's own report, as stored for the Treasurer. */
export type GatewayReportItem = {
  id: string;
  kind: "payment" | "fee";
  fee_type: string | null;
  amount: number;
  occurred_at: string;
  reference: string | null;
  payer_name: string | null;
  state: "new" | "matched" | "posted" | "ignored";
  matched_source: string | null;
  matched_journal_ref: string | null;
  recorded_amount: number | null;
  posted_journal_ref: string | null;
  note: string | null;
  actor_name: string | null;
};

const isWithdrawalFee = (i: GatewayReportItem) => i.kind === "fee" && i.fee_type === "WITHDRAWAL";

/** What still has to go into the books for a reported fee: the whole fee, or only the part that differs. */
export function feeShortfall(item: GatewayReportItem): number {
  return rands(cents(item.amount) - cents(item.recorded_amount ?? 0));
}

/**
 * The gateway's real payout fee for a bank deposit: the withdrawal fee charged on the
 * deposit day or up to four days before it, the latest one first. `toPost` is the
 * amount the payout must still book; zero when that fee is already in the books
 * (or set aside), so it is never counted twice.
 */
export function withdrawalForDeposit(depositDate: string, items: GatewayReportItem[]): { at: string; amount: number; toPost: number } | null {
  const day = new Date(`${depositDate}T12:00:00`).getTime();
  const near = items
    .filter(isWithdrawalFee)
    .filter((i) => {
      const gap = (day - new Date(`${localDay(i.occurred_at)}T12:00:00`).getTime()) / 86400000;
      return gap >= 0 && gap <= 4;
    })
    .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at))[0];
  if (!near) return null;
  const open = near.state === "new" && near.recorded_amount == null;
  return { at: near.occurred_at, amount: rands(cents(near.amount)), toPost: open ? rands(cents(near.amount)) : 0 };
}

/** Calendar-estimated payout fees that no real gateway fee was matched to and that sit in no payout. */
export function unmatchedFeeEstimates(journals: GatewayJournal[], items: GatewayReportItem[], provider: GatewayProvider): GatewayJournal[] {
  const name = provider.charAt(0).toUpperCase() + provider.slice(1);
  const estimate = new RegExp(`^${name} payout fee — \\d{2} [A-Za-z]{3} \\d{4}$`);
  const claimed = new Set(items.filter((i) => i.kind === "fee" && i.matched_journal_ref).map((i) => String(i.matched_journal_ref)));
  return journals.filter((j) => !j.payout_id && estimate.test(j.description) && !claimed.has(String(j.journal_ref)));
}
