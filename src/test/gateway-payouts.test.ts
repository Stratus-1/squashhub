import { describe, expect, it } from "vitest";
import {
  buildGatewayBundles, eligibleBundles, gatewayOfBankLine, heldByGateway, payoutTotals, proposePayout,
  type GatewayJournal,
} from "@/lib/finance/gateway-payouts";

let n = 0;
const ref = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
/** A Stitch top-up with its fee entry posted at the same moment. */
const topup = (at: string, amount: number, fee: number, payout_id: string | null = null): GatewayJournal[] => [
  { journal_ref: ref(), created_at: at, net_bank: -fee, description: `Wallet top-up of R${amount.toFixed(2)} — gateway fee (2.70% + VAT)`, has_fee: true, payout_id },
  { journal_ref: ref(), created_at: at, net_bank: amount, description: `Wallet top-up of R${amount.toFixed(2)} [Stitch]`, member_name: "Test Member", payout_id },
];

describe("gateway payouts", () => {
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
});
