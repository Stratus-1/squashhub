import { describe, expect, it } from "vitest";
import { filterAccountTransactions, isMoneyAccount, MONEY_ACCOUNTS, reconciliationRefs } from "./account-transactions";
import { presetPeriod } from "@/components/club-admin/finance/PeriodPicker";

type Row = { id: string; account: string; created_at: string; journal_ref: string | null };

const rows: Row[] = [
  { id: "1", account: "bank_current", created_at: "2026-10-19T12:00:00Z", journal_ref: "r-1" },
  { id: "2", account: "bank_current", created_at: "2026-11-02T12:00:00Z", journal_ref: "r-2" },
  { id: "3", account: "membership_income", created_at: "2026-11-02T12:00:00Z", journal_ref: "r-2" },
];

describe("Transactions by Account", () => {
  it("splits a bank account into what the Treasurer has checked and what still waits", () => {
    const checked = new Set(["r-1"]);
    expect(
      filterAccountTransactions(rows, { account: "bank_current", reconciledRefs: checked, showReconciled: true }).map((r) => r.id),
    ).toEqual(["1"]);
    expect(
      filterAccountTransactions(rows, { account: "bank_current", reconciledRefs: checked, showReconciled: false }).map((r) => r.id),
    ).toEqual(["2"]);
  });

  it("shows every entry for an account that is not the club's own money", () => {
    const checked = new Set(["r-1"]);
    expect(
      filterAccountTransactions(rows, { account: "membership_income", reconciledRefs: checked, showReconciled: false }).map((r) => r.id),
    ).toEqual(["3"]);
  });

  it("keeps only the entries inside the chosen period", () => {
    expect(
      filterAccountTransactions(rows, { account: "bank_current", from: "2026-11-01", to: "2026-11-30" }).map((r) => r.id),
    ).toEqual(["2"]);
  });

  it("treats bank, cash and the legacy bank account as the club's own money", () => {
    expect(MONEY_ACCOUNTS).toEqual(["bank", "bank_current", "cash"]);
    expect(isMoneyAccount("bank_current")).toBe(true);
    expect(isMoneyAccount("debtors")).toBe(false);
  });

  it("select all targets only the visible unreconciled journals", () => {
    const visible = filterAccountTransactions(rows, {
      account: "bank_current",
      from: "2026-11-01",
      to: "2026-11-30",
      reconciledRefs: new Set(["r-1"]),
      showReconciled: false,
    });
    expect(visible.map((row) => row.id)).toEqual(["2"]);
    expect(reconciliationRefs(visible)).toEqual(["r-2"]);
  });
});

describe("period presets", () => {
  it("last three months runs from the first of the month two months back to today", () => {
    expect(presetPeriod("last_three_months", 2, new Date(2026, 11, 30))).toEqual({
      preset: "last_three_months",
      from: "2026-10-01",
      to: "2026-12-30",
    });
  });
});
