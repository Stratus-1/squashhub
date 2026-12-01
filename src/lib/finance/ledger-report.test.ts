import { describe, expect, it } from "vitest";
import { buildAccountLedgers, ledgerReport } from "./ledger-report";
import { reportCsv, reportPdf, reportWorkbook } from "./report-export";

const accounts = [
  { key: "bank_current", label: "Bank / Current", category: "Asset", normal: "Dr" as const },
  { key: "membership_income", label: "Membership Income", category: "Income", normal: "Cr" as const },
  { key: "general_expense", label: "General Expenses", category: "Expense", normal: "Dr" as const },
  { key: "custom:c1", label: "Court Repairs", category: "Expense", normal: "Dr" as const },
];
const e = (date: string, account: string, debit: number, credit: number, description: string, custom_account_id: string | null = null) =>
  ({ created_at: `${date}T10:00:00`, account, debit, credit, description, custom_account_id, club_member_id: null });
const entries = [
  e("2026-10-20", "bank_current", 1000, 0, "October fees"), e("2026-10-20", "membership_income", 0, 1000, "October fees"),
  e("2026-11-05", "bank_current", 500, 0, "November fees"), e("2026-11-05", "membership_income", 0, 500, "November fees"),
  e("2026-11-10", "bank_current", 0, 200, "Court paint"), e("2026-11-10", "general_expense", 200, 0, "Court paint", "c1"),
  e("2026-12-01", "bank_current", 0, 50, "Bank charge"), e("2026-12-01", "general_expense", 50, 0, "Bank charge"),
];
const dayOf = (iso: string) => iso.slice(0, 10);

describe("account ledger report", () => {
  it("carries the balance before the From date as the opening balance and runs it through the period", () => {
    const [bank] = buildAccountLedgers({ entries, accounts, accountKey: "bank_current", from: "2026-11-01", to: "2026-11-30", dayOf });
    expect(bank.opening).toBe(1000);
    expect(bank.lines.map(l => l.balance)).toEqual([1500, 1300]);
    expect([bank.debit, bank.credit, bank.closing]).toEqual([500, 200, 1300]);
  });

  it("shows income balances on the credit side", () => {
    const [income] = buildAccountLedgers({ entries, accounts, accountKey: "membership_income", dayOf });
    expect(income.closing).toBe(1500);
  });

  it("lists only a club-made account's own lines when it is chosen", () => {
    const [repairs] = buildAccountLedgers({ entries, accounts, accountKey: "custom:c1", dayOf });
    expect(repairs.lines.map(l => l.description)).toEqual(["Court paint"]);
    expect(repairs.closing).toBe(200);
  });

  it("keeps the whole ledger in balance and names club-made accounts on their lines", () => {
    const ledgers = buildAccountLedgers({ entries, accounts, accountKey: "all", from: "2026-11-01", to: "2026-11-30", dayOf });
    expect(ledgers.map(l => l.label)).toEqual(["Bank / Current", "General Expenses", "Membership Income"]);
    expect(ledgers.reduce((s, l) => s + l.debit, 0)).toBe(ledgers.reduce((s, l) => s + l.credit, 0));
    expect(ledgers[1].lines[0].description).toBe("Court paint [Court Repairs]");
  });

  it("downloads the same lines as CSV, Excel and PDF", () => {
    const ledgers = buildAccountLedgers({ entries, accounts, accountKey: "bank_current", from: "2026-11-01", to: "2026-11-30", dayOf });
    const report = ledgerReport({ ledgers, single: true, from: "2026-11-01", to: "2026-11-30", clubName: "Uitsig", currencyCode: "ZAR" });
    const rows = reportCsv(report).split("\r\n");
    expect(rows.slice(0, 3)).toEqual(["Uitsig", "Account Report - Bank / Current", "For the period 1 Nov 2026 to 30 Nov 2026"]);
    expect(rows).toContain("Opening balance,1 Nov 2026,,,,1000.00");
    expect(rows).toContain("Court paint,10 Nov 2026,,,200.00,1300.00");
    expect(rows.at(-1)).toBe("Closing balance · 2 entries,30 Nov 2026,,500.00,200.00,1300.00");
    expect(reportWorkbook(report).SheetNames).toEqual(["Account Report - Bank - Current"]);
    expect(reportPdf(report, n => `R ${n.toFixed(2)}`).getNumberOfPages()).toBe(1);
  });
});
