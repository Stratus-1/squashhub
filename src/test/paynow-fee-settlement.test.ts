import { describe, expect, it } from "vitest";
import { settlePaynowSession } from "../../supabase/functions/_shared/paynow-settlement";

function adminFor(fees: Array<{ id: string; amount: number }>) {
  const updates: Array<Record<string, unknown>> = [];
  const admin = {
    from(table: string) {
      if (table === "member_credit_transactions") {
        return { insert: async () => ({ error: null }) };
      }
      if (table === "club_member_fee_payments") {
        return {
          select: () => ({ in: async () => ({ data: fees }) }),
          update: (payload: Record<string, unknown>) => ({
            eq: async () => {
              updates.push(payload);
              return { error: null };
            },
          }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  };
  return { admin, updates };
}

const session = (amount: number, feeIds: string[]) => ({
  id: "paynow-session-1",
  is_test: false,
  amount,
  purpose: "fee",
  fee_ids: feeIds,
  club_id: "club-1",
  club_member_id: "member-1",
  description: "Renewal Fees 2027",
  paynow_reference: "ref-1",
});

describe("Paynow fee settlement", () => {
  it("marks a fully paid fee as already banked by the Paynow receipt", async () => {
    const { admin, updates } = adminFor([{ id: "fee-1", amount: 2650 }]);

    await settlePaynowSession(admin, session(2650, ["fee-1"]));

    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatchObject({ paid: true, settled_from_wallet: true });
  });

  it("marks a fee completed by a partial Paynow payment as already banked", async () => {
    const { admin, updates } = adminFor([
      { id: "fee-1", amount: 600 },
      { id: "fee-2", amount: 1000 },
    ]);

    await settlePaynowSession(admin, session(600, ["fee-1", "fee-2"]));

    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatchObject({ paid: true, amount: 0, settled_from_wallet: true });
  });

  it("does not mark an unpaid partial fee as paid or already banked", async () => {
    const { admin, updates } = adminFor([{ id: "fee-1", amount: 2650 }]);

    await settlePaynowSession(admin, session(600, ["fee-1"]));

    expect(updates).toHaveLength(1);
    expect(updates[0]).toEqual({ amount: 2050 });
  });
});
