import { describe, expect, it } from "vitest";
import {
  buildGatewayBundles, eligibleBundles, feeShortfall, gatewayOfBankLine, heldByGateway, payoutTotals, proposePayout,
  unmatchedFeeEstimates, withdrawalForDeposit, payoutIsReconciled, payoutInView,
  type GatewayJournal, type GatewayReportItem,
} from "@/lib/finance/gateway-payouts";

let n = 0;
const ref = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
/** A Stitch top-up with its fee entry posted at the same moment. */
const topup = (at: string, amount: number, fee: number, payout_id: string | null = null): GatewayJournal[] => [
  { journal_ref: ref(), created_at: at, net_bank: -fee, description: `Wallet top-up of R${amount.toFixed(2)} — gateway fee (2.70% + VAT)`, has_fee: true, payout_id },
  { journal_ref: ref(), created_at: at, net_bank: amount, description: `Wallet top-up of R${amount.toFixed(2)} [Stitch]`, member_name: "Test Member", payout_id },
];

describe("gateway payouts", () => {
  it("moves checked payouts out of Not reconciled, retaining partial and ungrouped payouts", () => {
    const checked = new Set(["payment", "fee"]);
    expect(payoutIsReconciled(["payment", "fee"], checked)).toBe(true);
    expect(payoutInView("2026-12-30", ["payment", "fee"], { reconciledRefs: checked, showReconciled: false })).toBe(false);
    expect(payoutInView("2026-12-30", ["payment", "fee"], { reconciledRefs: checked, showReconciled: true })).toBe(true);
    expect(payoutInView("2026-12-30", ["payment", "other-fee"], { reconciledRefs: checked, showReconciled: false })).toBe(true);
    expect(payoutInView("2026-12-30", [], { reconciledRefs: checked, showReconciled: false })).toBe(true);
    expect(payoutIsReconciled([], checked)).toBe(false);
  });

  it("filters payout groups by their bank-deposit date including both boundaries", () => {
    const filter = { reconciledRefs: new Set(["p"]), showReconciled: true, from: "2026-12-29", to: "2026-12-30" };
    expect(payoutInView("2026-12-29", ["p"], filter)).toBe(true);
    expect(payoutInView("2026-12-30", ["p"], filter)).toBe(true);
    expect(payoutInView("2026-12-28", ["p"], filter)).toBe(false);
    expect(payoutInView("2026-12-31", ["p"], filter)).toBe(false);
  });
  it("keeps a payment, its fee and its fee correction together as one line", () => {
    const [fee, pay] = topup("2026-10-03T12:28:06Z", 400, 13.56);
    const correction: GatewayJournal = {
      journal_ref: ref(), created_at: "2026-10-03T12:28:06Z", net_bank: 0.22,
      description: `Stitch actual fee correction: original journal ${fee.journal_ref}; estimated R13.56, report R13.34`,
    };
    const bundles = buildGatewayBundles([correction, fee, pay]);
    expect(bundles).toHaveLength(1);
    expect(bundles[0]).toMatchObject({ provider: "stitch", net: 386.66, member: "Test Member" });
    expect(bundles[0].refs).toHaveLength(3);
  });

  it("puts a card payment that names no gateway with the gateway in use at the time", () => {
    const bar: GatewayJournal = { journal_ref: ref(), created_at: "2026-10-07T07:52:00Z", net_bank: 192.25, description: "Bar card payment — Raymond (7 items)", has_fee: true };
    const bundles = buildGatewayBundles([bar, ...topup("2026-10-07T06:00:00Z", 100, 3.11)]);
    expect(bundles.find((b) => b.refs.includes(bar.journal_ref))?.provider).toBe("stitch");
    expect(eligibleBundles(bundles, "stitch", "2026-10-09")).toHaveLength(2);
    expect(buildGatewayBundles([bar])[0].provider).toBeNull();
  });

  it("proposes the run of payments that equals the deposit plus the payout fee", () => {
    const bundles = buildGatewayBundles([
      ...topup("2026-10-27T18:30:00Z", 500, 15.53),
      ...topup("2026-10-28T09:00:00Z", 1225, 38.04),
      ...topup("2026-10-29T09:00:00Z", 100, 3.11),
    ]);
    const deposit = 500 - 15.53 + 1225 - 38.04 - 2.3;
    const p = proposePayout({ depositDate: "2026-10-30", depositAmount: deposit, provider: "stitch", bundles, feePerPayout: 2.3 });
    expect(p).toMatchObject({ exact: true, fee: 2.3, difference: 0 });
    expect(p.keys).toHaveLength(2);
  });

  it("uses a payout fee already booked for the deposit's day instead of charging it twice", () => {
    const booked: GatewayJournal = { journal_ref: ref(), created_at: "2026-10-30T08:00:00Z", net_bank: -2.3, description: "Stitch payout fee — STITCH*VEJQ68EW1AADN", has_fee: true };
    const bundles = buildGatewayBundles([...topup("2026-10-27T18:30:00Z", 500, 15.53), booked, ...topup("2026-10-30T09:00:00Z", 100, 3.11)]);
    const p = proposePayout({ depositDate: "2026-10-30", depositAmount: 482.17, provider: "stitch", bundles, feePerPayout: 2.3 });
    expect(p).toMatchObject({ exact: true, fee: 0, total: 482.17, difference: 0 });
    expect(p.keys).toHaveLength(2);
  });

  it("accepts a deposit with no payout fee", () => {
    const bundles = buildGatewayBundles(topup("2026-10-27T18:30:00Z", 500, 15.53));
    const p = proposePayout({ depositDate: "2026-10-30", depositAmount: 484.47, provider: "stitch", bundles, feePerPayout: 2.3 });
    expect(p).toMatchObject({ exact: true, fee: 0, difference: 0 });
  });

  it("shows the closest run and its difference when nothing balances", () => {
    const bundles = buildGatewayBundles([...topup("2026-10-27T18:30:00Z", 500, 15.53), ...topup("2026-10-28T09:00:00Z", 300, 9.32)]);
    const p = proposePayout({ depositDate: "2026-10-30", depositAmount: 480, provider: "stitch", bundles, feePerPayout: 2.3 });
    expect(p.exact).toBe(false);
    expect(p.keys).toHaveLength(1);
    expect(p.difference).toBe(2.17);
  });

  it("never proposes a payment that is already in a payout or recorded after the deposit", () => {
    const bundles = buildGatewayBundles([
      ...topup("2026-10-20T09:00:00Z", 500, 15.53, "payout-1"),
      ...topup("2026-10-27T18:30:00Z", 500, 15.53),
      ...topup("2026-11-02T09:00:00Z", 500, 15.53),
    ]);
    const p = proposePayout({ depositDate: "2026-10-30", depositAmount: 482.17, provider: "stitch", bundles, feePerPayout: 2.3 });
    expect(p.exact).toBe(true);
    expect(p.keys).toEqual([bundles[1].key]);
  });

  it("works out the difference for the payments ticked by hand", () => {
    const bundles = buildGatewayBundles([...topup("2026-10-27T18:30:00Z", 500, 15.53), ...topup("2026-10-28T09:00:00Z", 300, 9.32)]);
    expect(payoutTotals(bundles, 2.3, 772.85)).toEqual({ total: 775.15, difference: 0 });
    expect(payoutTotals([bundles[0]], 2.3, 772.85).difference).toBe(-290.68);
  });

  it("counts as still held only payments after the last one paid out", () => {
    const bundles = buildGatewayBundles([
      ...topup("2026-10-19T09:00:00Z", 100, 3.11),
      ...topup("2026-10-20T09:00:00Z", 500, 15.53, "payout-1"),
      ...topup("2026-10-27T18:30:00Z", 500, 15.53),
    ]);
    expect(heldByGateway(bundles, "stitch")).toMatchObject({ heldTotal: 484.47, olderTotal: 96.89 });
    expect(heldByGateway(buildGatewayBundles(topup("2026-10-27T18:30:00Z", 500, 15.53)), "stitch")).toBeNull();
  });

  it("treats only Stitch money received as a gateway deposit", () => {
    expect(gatewayOfBankLine({ amount: 2320.55, description: "STITCH*VEJQ68EW1AADN" })).toBe("stitch");
    expect(gatewayOfBankLine({ amount: -50, description: "STITCH refund" })).toBeNull();
    expect(gatewayOfBankLine({ amount: 900, description: "PAYFAST 12345" })).toBeNull();
  });

  const reported = (over: Partial<GatewayReportItem>): GatewayReportItem => ({
    id: ref(), kind: "fee", fee_type: "WITHDRAWAL", amount: 2.3, occurred_at: "2026-12-30T06:35:06Z", reference: null, payer_name: null,
    state: "new", matched_source: null, matched_journal_ref: null, recorded_amount: null, posted_journal_ref: null, note: null, actor_name: null, ...over,
  });

  it("uses the payout fee Stitch really charged for the deposit, once", () => {
    expect(withdrawalForDeposit("2026-12-30", [reported({})])).toMatchObject({ amount: 2.3, toPost: 2.3 });
    // Already in the books (matched to an estimate, or posted): the payout must not book it again.
    expect(withdrawalForDeposit("2026-12-30", [reported({ state: "matched", recorded_amount: 2.3 })])?.toPost).toBe(0);
    expect(withdrawalForDeposit("2026-12-30", [reported({ state: "posted" })])?.toPost).toBe(0);
    // A fee five days before the deposit, or after it, belongs to another payout.
    expect(withdrawalForDeposit("2027-01-04", [reported({})])).toBeNull();
    expect(withdrawalForDeposit("2026-12-29", [reported({})])).toBeNull();
    expect(withdrawalForDeposit("2026-12-30", [reported({ fee_type: "PAYMENT_LINKS" })])).toBeNull();
  });

  it("leaves out payments received after Stitch made the payout", () => {
    const bundles = buildGatewayBundles([
      ...topup("2026-12-29T10:17:09Z", 2650, 82.28),
      ...topup("2026-12-30T09:48:34Z", 2650, 82.28),
    ]);
    const blind = proposePayout({ depositDate: "2026-12-30", depositAmount: 2567.72, provider: "stitch", bundles });
    const timed = proposePayout({ depositDate: "2026-12-30", depositAmount: 2567.72, provider: "stitch", bundles, cutoffAt: "2026-12-30T06:35:06Z" });
    expect(timed.exact).toBe(true);
    expect(timed.keys).toEqual([bundles[0].key]);
    expect(blind.exact).toBe(true);
  });

  it("posts only the part of a fee the books are short", () => {
    expect(feeShortfall(reported({ amount: 41.14 }))).toBe(41.14);
    expect(feeShortfall(reported({ amount: 41.14, recorded_amount: 40 }))).toBe(1.14);
    expect(feeShortfall(reported({ amount: 41.14, recorded_amount: 44.92 }))).toBe(-3.78);
  });

  it("lists only estimated payout fees with no real Stitch fee behind them", () => {
    const est = (d: string, payout_id: string | null = null): GatewayJournal =>
      ({ journal_ref: ref(), created_at: "2027-01-01T06:00:00Z", net_bank: -2.3, description: `Stitch payout fee — ${d}`, payout_id });
    const a = est("01 Jan 2027"), b = est("08 Jan 2027"), c = est("15 Jan 2027", "p1");
    const actual: GatewayJournal = { journal_ref: ref(), created_at: "2026-12-30T06:35:06Z", net_bank: -2.3, description: "Stitch payout fee — 30 Dec 2026 (actual, from Stitch)" };
    const left = unmatchedFeeEstimates([a, b, c, actual, ...topup("2027-01-02T09:00:00Z", 100, 3.11)], [reported({ state: "matched", matched_journal_ref: a.journal_ref })], "stitch");
    expect(left.map((j) => j.journal_ref)).toEqual([b.journal_ref]);
  });
});
