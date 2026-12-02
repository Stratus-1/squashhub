import { describe, expect, it } from "vitest";
import { afsAccountResolver, afsYearEnd, afsYearOptions, afsYearStart, computeAfsFigures, type AfsLedgerLine, type AfsPriorYear } from "./afs-figures";
import { afsAmount, afsBlockers, buildAfsDocument } from "./afs-document";
import { printedSections, templateSections } from "./afs-template";

const STD = {
  bank_current: { label: "Current Account", category: "Asset" }, debtors: { label: "Accounts Receivable", category: "Asset" },
  creditors: { label: "Accounts Payable", category: "Liability" }, opening_balance_equity: { label: "Opening Balance Equity", category: "Liability" },
  membership_income: { label: "Fee Income — Membership", category: "Income" }, fee_income: { label: "Fee Income — General", category: "Income" },
  maintenance: { label: "Maintenance", category: "Expense" }, bar_cost_of_sales: { label: "Cost of sales — Bar", category: "Expense" },
  salary_wages: { label: "Salary & Wages", category: "Expense" }, general_expense: { label: "General Expenses", category: "Expense" },
};
const CUSTOM = [{ id: "int", name: "Interest received", category: "Income", base_account: "fee_income" }, { id: "tax", name: "Income tax", category: "Expense", base_account: "general_expense" }];
const resolve = afsAccountResolver(STD, CUSTOM);
const je = (date: string, dr: string, cr: string, amount: number, extra: Partial<AfsLedgerLine> = {}, crExtra: Partial<AfsLedgerLine> = {}): AfsLedgerLine[] => [
  { account: dr, debit: amount, credit: 0, created_at: `${date}T10:00:00+02:00`, ...extra },
  { account: cr, debit: 0, credit: amount, created_at: `${date}T10:00:00+02:00`, ...crExtra },
];
// Nelspruit's reviewed 2026 statements, as the prior year typed in by the club.
const NSC_2026: AfsPriorYear = {
  closing: { receivables: 29216, cash: 58934, payables: 47377, funds: 40773, revenue: 382581, cost_of_sales: 55453, other_income: 10114, finance_income: 2484, operating_costs: 269202, tax: 2461 },
  opening: { receivables: 7971, cash: 19644, payables: 54905, funds: -27290 },
  detail: { receivables: [{ label: "Trade debtors", amount: 27816 }, { label: "Staff Loan", amount: 1400 }] },
};
// FY2027 ledger: opening balances on 1 March 2026, then a year of activity.
const LEDGER: AfsLedgerLine[] = [
  ...je("2026-03-01", "bank_current", "opening_balance_equity", 58934),
  ...je("2026-03-01", "debtors", "opening_balance_equity", 29216),
  ...je("2026-03-01", "opening_balance_equity", "creditors", 47377),
  ...je("2026-04-10", "debtors", "membership_income", 100000),
  ...je("2026-05-10", "bank_current", "debtors", 90000),
  ...je("2026-06-10", "maintenance", "bank_current", 30000),
  ...je("2026-07-10", "bar_cost_of_sales", "bank_current", 5000, { description: "Salary — Thabo" }),
  ...je("2026-08-10", "bank_current", "fee_income", 1200, {}, { custom_account_id: "int" }),
  ...je("2026-09-10", "general_expense", "bank_current", 700, { custom_account_id: "tax" }),
  ...je("2027-03-05", "maintenance", "bank_current", 9999), // next year: never counted
];

describe("annual financial statements figures", () => {
  it("derives year dates from the club's year-end month", () => {
    expect(afsYearEnd(2, 2027)).toBe("2027-02-28");
    expect(afsYearEnd(2, 2028)).toBe("2028-02-29");
    expect(afsYearStart("2027-02-28")).toBe("2026-03-01");
    expect(afsYearStart("2026-12-31")).toBe("2026-01-01");
    expect(afsYearOptions(2, "2026-03-01T00:00:00Z", new Date("2026-12-02T12:00:00"))).toEqual(["2027-02-28"]);
  });

  it("pulls every statement line from the ledger and balances", () => {
    const f = computeAfsFigures({ lines: LEDGER, resolve, yearEnd: "2027-02-28", manualPrior: NSC_2026 });
    expect(f.balanced).toBe(true);
    expect(f.unassigned).toEqual([]);
    expect(f.lines.cash.current).toBe(58934 + 90000 - 30000 - 5000 + 1200 - 700);
    expect(f.lines.receivables.current).toBe(29216 + 10000);
    expect(f.lines.payables.current).toBe(47377);
    expect(f.lines.revenue.current).toBe(100000);
    expect(f.lines.finance_income.current).toBe(1200); // "Interest received" goes to finance income
    expect(f.lines.tax.current).toBe(700);
    // Payroll journals are Salaries & Wages, not cost of sales.
    expect(f.lines.cost_of_sales.current).toBe(0);
    expect(f.lines.operating_costs.accounts.map(a => [a.label, a.current])).toEqual([["Maintenance", 30000], ["Salaries & Wages", 5000]]);
    expect(f.surplus).toBe(100000 + 1200 - 35000 - 700);
    // Funds are assets less liabilities, and move only by the surplus.
    expect(f.lines.funds.current).toBe(f.lines.cash.current + f.lines.receivables.current - 47377);
    expect(f.opening.funds).toBe(40773);
    expect(f.otherFundsMovement).toBe(0);
  });

  it("uses the typed-in prior year as the comparative and reproduces its cash flow", () => {
    const f = computeAfsFigures({ lines: LEDGER, resolve, yearEnd: "2027-02-28", manualPrior: NSC_2026 });
    expect(f.comparative).toBe("manual");
    expect(f.priorSurplus).toBe(68063);
    expect(f.priorOtherFundsMovement).toBe(0);
    expect(f.lines.receivables.accounts.find(a => a.label === "Staff Loan")).toMatchObject({ current: 0, prior: 1400 });
    const doc = buildAfsDocument({ clubName: "Club", format: "detailed", figures: f, settings: {}, currencyCode: "ZAR", currencySymbol: "R", draft: true });
    const cash = doc.pages.find(p => p.kind === "cashflow")!.blocks[0] as any;
    const row = (label: string) => cash.rows.find((r: any) => r.label.startsWith(label)).values;
    expect(row("Operating cash flow before")[1]).toBe(68040);
    expect(row("(Increase) / decrease in trade and other receivables")[1]).toBe(-21245);
    expect(row("Increase / (decrease) in trade and other payables")[1]).toBe(-7528);
    expect(row("Net cash flows from / (used in) operations")[1]).toBe(39267);
    expect(row("Net increase")[1]).toBe(39290);
    expect(row("Cash and cash equivalents at beginning")[1]).toBe(19644);
    // Current year: the movement in cash explains opening to closing cash.
    expect(row("Cash and cash equivalents at beginning")[0] + row("Net increase")[0]).toBe(row("Cash and cash equivalents at end")[0]);
  });

  it("takes comparatives from the ledger when it covers the prior year, and none when it does not", () => {
    const next = computeAfsFigures({ lines: LEDGER, resolve, yearEnd: "2028-02-29" });
    expect(next.comparative).toBe("ledger");
    expect(next.lines.revenue.prior).toBe(100000);
    expect(next.lines.operating_costs.current).toBe(9999);
    expect(next.opening.cash).toBe(next.lines.cash.prior);
    const first = computeAfsFigures({ lines: LEDGER, resolve, yearEnd: "2027-02-28" });
    expect(first.comparative).toBe("none");
    expect(first.lines.revenue.prior).toBeNull();
    expect(first.otherFundsMovement).toBe(58934 + 29216 - 47377); // opening balances brought in
  });

  it("lets the club move an account only to a line of the same kind", () => {
    const moved = computeAfsFigures({ lines: LEDGER, resolve, yearEnd: "2027-02-28", mapping: { maintenance: "cost_of_sales", membership_income: "payables" } });
    expect(moved.lines.cost_of_sales.current).toBe(30000);
    expect(moved.lines.revenue.current).toBe(100000); // income cannot become a liability
  });

  it("flags unknown accounts and an unbalanced ledger", () => {
    const f = computeAfsFigures({ lines: [...LEDGER, { account: "mystery", debit: 50, credit: 0, created_at: "2026-06-01T10:00:00+02:00" }], resolve, yearEnd: "2027-02-28" });
    expect(f.unassigned).toEqual(["mystery"]);
    const lopsided = computeAfsFigures({ lines: [...LEDGER, { account: "maintenance", debit: 50, credit: 0, created_at: "2026-06-01T10:00:00+02:00" }], resolve, yearEnd: "2027-02-28" });
    expect(lopsided.balanced).toBe(false);
  });
});

describe("annual financial statements document", () => {
  const f = computeAfsFigures({ lines: LEDGER, resolve, yearEnd: "2027-02-28", manualPrior: NSC_2026 });
  const base = { clubName: "Club", figures: f, currencyCode: "ZAR", currencySymbol: "R", draft: true };

  it("Compact has no reviewer anywhere; Detailed follows the full layout", () => {
    const compact = buildAfsDocument({ ...base, format: "compact", settings: { reviewer_name: "Stabilis" } });
    expect(compact.pages.map(p => p.kind)).toEqual(["cover", "general", "text", "text", "income_detail", "sfp", "tax_note"]);
    expect(compact.pages.find(p => p.kind === "sfp")!.title).toBe("Balance Sheet");
    expect(JSON.stringify(compact)).not.toMatch(/reviewer|Stabilis/i);
    expect(JSON.stringify(compact)).toContain("Unaudited – prepared by the committee");
    const detailed = buildAfsDocument({ ...base, format: "detailed", settings: { reviewer_name: "Stabilis" } });
    expect(detailed.pages.map(p => p.kind)).toEqual(["cover", "index", "general", "reviewer", "text", "text", "sfp", "sci", "changes", "cashflow", "text", "notes", "income_detail"]);
    expect(JSON.stringify(detailed)).toContain("Stabilis were the independent reviewers");
  });

  it("carries the income tax confirmation (note 5) in both formats and blocks approval until confirmed", () => {
    for (const format of ["compact", "detailed"] as const) {
      expect(JSON.stringify(buildAfsDocument({ ...base, format, settings: {} }))).toContain("To be confirmed by the committee");
      expect(JSON.stringify(buildAfsDocument({ ...base, format, settings: { tax_status: "exempt" } }))).toContain("section 10(1)(cO)");
      expect(JSON.stringify(buildAfsDocument({ ...base, format, settings: { tax_status: "not_exempt" } }))).toContain("liable for income tax");
    }
    const notes = buildAfsDocument({ ...base, format: "detailed", settings: { tax_status: "exempt" } }).pages.find(p => p.kind === "notes")!.blocks[0] as any;
    expect(notes.rows.some((r: any) => r.label === "5. Income tax")).toBe(true);
    expect(afsBlockers(f, {}, "2027-06-01")).toEqual(["Confirm under Club details whether the club is exempt from income tax (note 5)."]);
    expect(afsBlockers(f, { tax_status: "not_exempt" }, "2027-06-01")).toEqual([]);
    expect(afsBlockers(f, { tax_status: "exempt" }, "2026-12-02")[0]).toMatch(/only ends on 28 February 2027/);
  });

  it("applies the club's wording, hidden sections and own sections", () => {
    const sections = { overrides: { committee_report: { body: "Our own report for {{year_end}}." }, cashflow: { hidden: true }, cover: { hidden: true } }, custom: [{ id: "c1", title: "Thanks", body: "Thank you to our sponsors." }] };
    const doc = buildAfsDocument({ ...base, format: "detailed", settings: {}, sections });
    expect(doc.pages.some(p => p.kind === "cashflow")).toBe(false);
    expect(doc.pages[0].kind).toBe("cover");
    expect(doc.pages.find(p => p.id === "committee_report")!.blocks).toEqual([{ type: "para", text: "Our own report for 28 February 2027." }]);
    expect(doc.pages.at(-1)!.title).toBe("Thanks");
    expect(templateSections(sections, "detailed").length).toBe(printedSections(null, "detailed").length + 2);
  });

  it("formats amounts the accounting way", () => {
    expect([afsAmount(40773), afsAmount(-27290), afsAmount(0), afsAmount(null)]).toEqual(["40,773", "(27,290)", "-", ""]);
  });
});
