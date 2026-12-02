/**
 * Annual Financial Statements — one document model for the on-screen preview,
 * the PDF and the frozen published version, so the three can never disagree.
 */
import { LINE_LABELS, afsPriorYearEnd, type AfsFigures, type AfsFormat, type AfsLineKey } from "./afs-figures";
import { fillText, printedSections, sectionTitle, taxNoteText, type AfsSectionsConfig, type AfsSettings } from "./afs-template";

export type AfsRowKind = "line" | "head" | "detail" | "subtotal" | "total" | "text";
export interface AfsRow { label: string; note?: string; values?: (number | null)[]; kind?: AfsRowKind }
export type AfsBlock =
  | { type: "cover"; club: string; lines: string[] }
  | { type: "index"; intro: string; entries: Array<{ id: string; title: string; supplementary?: boolean }> }
  | { type: "para"; text: string }
  | { type: "heading"; text: string }
  | { type: "kv"; rows: Array<[string, string]> }
  | { type: "table"; columns: string[]; rows: AfsRow[]; noteColumn?: boolean }
  | { type: "signature"; name: string; role: string }
  | { type: "reviewer" };
export interface AfsPage { id: string; title: string; kind: string; blocks: AfsBlock[] }
export interface AfsDocument { club: string; logoUrl?: string | null; subtitle: string; format: AfsFormat; yearEnd: string; draft: boolean; pages: AfsPage[] }

export const longDate = (ymd: string) => new Date(`${ymd.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const year = (ymd: string) => ymd.slice(0, 4);
const CURRENCY_NAMES: Record<string, string> = { ZAR: "South African Rand", USD: "United States Dollars", BWP: "Botswana Pula", NAD: "Namibian Dollars", GBP: "Pounds Sterling", EUR: "Euro" };

export interface AfsDocumentInput {
  clubName: string;
  format: AfsFormat;
  figures: AfsFigures;
  settings: AfsSettings;
  sections?: AfsSectionsConfig | null;
  currencyCode: string;
  currencySymbol: string;
  chairmanName?: string;
  logoUrl?: string | null;
  /** yyyy-MM-dd; blank while still a draft. */
  approvalDate?: string;
  draft: boolean;
}

export function buildAfsDocument(input: AfsDocumentInput): AfsDocument {
  const { clubName, format, figures: f, settings, sections, currencyCode, currencySymbol, chairmanName, approvalDate, draft, logoUrl } = input;
  const compact = format === "compact";
  const L = f.lines;
  const cols = [year(f.yearEnd), year(f.priorYearEnd)];
  const figHead = `Figures in ${currencySymbol || currencyCode}`;
  const v = (k: AfsLineKey): (number | null)[] => [L[k].current, L[k].prior];
  const neg = (p: (number | null)[]) => p.map(x => (x === null ? null : -x));
  const calc = (fn: (get: (k: AfsLineKey) => number) => number): (number | null)[] => [fn(k => L[k].current), f.comparative === "none" ? null : fn(k => L[k].prior ?? 0)];
  const has = (k: AfsLineKey) => L[k].current !== 0 || (L[k].prior ?? 0) !== 0;
  const detail = (k: AfsLineKey): AfsRow[] => L[k].accounts.map(a => ({ label: a.label, values: [a.current, a.prior], kind: "detail" as const }));

  const totalAssets = calc(g => g("receivables") + g("inventory") + g("cash"));
  const totalFundsLiab = calc(g => g("funds") + g("payables"));
  const gross = calc(g => g("revenue") - g("cost_of_sales"));
  const operating = calc(g => g("revenue") - g("cost_of_sales") + g("other_income") - g("operating_costs"));
  const beforeTax = calc(g => g("revenue") - g("cost_of_sales") + g("other_income") - g("operating_costs") + g("finance_income"));
  const surplus: (number | null)[] = [f.surplus, f.priorSurplus];
  const word = (n: number | null) => ((n ?? 0) < 0 ? "Deficit" : "Surplus");

  const noteNo: Partial<Record<AfsLineKey, string>> = compact ? {} : { receivables: "2", cash: "3", payables: "4", tax: "5", inventory: "6" };
  const taxText = taxNoteText(settings);
  const committee = (settings.committee ?? []).filter(Boolean);
  const values: Record<string, string> = {
    club_name: clubName,
    year_end: longDate(f.yearEnd),
    prior_year_end: longDate(f.priorYearEnd),
    approval_date: approvalDate ? longDate(approvalDate) : "[date of approval]",
    chairman_name: chairmanName || "[Chairman]",
    reviewer_name: settings.reviewer_name?.trim() || "[Independent reviewer]",
    nature: settings.nature?.trim() || "Squash Club",
    nature_lower: (settings.nature?.trim() || "Squash Club").replace(/\s*club$/i, "").toLowerCase() || "sporting",
    currency_name: CURRENCY_NAMES[currencyCode] ?? currencyCode,
    tax_note: taxText,
    signature: "{{signature}}",
  };

  const textBlocks = (body: string): AfsBlock[] => fillText(body, format, values).split(/\n{2,}/).map((p): AfsBlock => {
    const t = p.trim();
    if (t === "{{signature}}") return { type: "signature", name: chairmanName || "", role: "Chairman" };
    return /^\d+(\.\d+)*\.?\s+\S/.test(t) && t.length < 80 && !/[.:]$/.test(t) ? { type: "heading", text: t } : { type: "para", text: t };
  });

  const sfp = (): AfsBlock[] => {
    const line = (k: AfsLineKey): AfsRow[] => (has(k) || k === "cash" ? [{ label: LINE_LABELS[k], note: noteNo[k], values: v(k) }, ...(compact ? detail(k) : [])] : []);
    return [{ type: "table", noteColumn: !compact, columns: [figHead, ...cols], rows: [
      { label: "Assets", kind: "head" }, { label: "Current Assets", kind: "head" },
      ...line("receivables"), ...line("inventory"), ...line("cash"),
      { label: "Total Assets", values: totalAssets, kind: "total" },
      { label: "Funds and Liabilities", kind: "head" }, { label: "Funds", kind: "head" },
      { label: "Accumulated funds / (deficit)", values: v("funds") },
      { label: "Current Liabilities", kind: "head" },
      ...(has("payables") ? line("payables") : [{ label: LINE_LABELS.payables, note: noteNo.payables, values: v("payables") }]),
      { label: "Total Funds and Liabilities", values: totalFundsLiab, kind: "total" },
    ] }];
  };

  const sci = (): AfsBlock[] => [{ type: "table", noteColumn: true, columns: [figHead, ...cols], rows: [
    { label: "Revenue", values: v("revenue") },
    { label: "Cost of sales", values: neg(v("cost_of_sales")) },
    { label: "Gross profit", values: gross, kind: "subtotal" },
    { label: "Other income", values: v("other_income") },
    { label: "Operating costs", values: neg(v("operating_costs")) },
    { label: "Operating Surplus / (Deficit)", values: operating, kind: "subtotal" },
    { label: "Finance income", values: v("finance_income") },
    { label: "Surplus / (Deficit) before tax", values: beforeTax, kind: "subtotal" },
    { label: "Tax expense", note: noteNo.tax, values: neg(v("tax")) },
    { label: "Surplus / (Deficit) for the year", values: surplus, kind: "total" },
  ] }];

  const changes = (): AfsBlock[] => {
    const rows: AfsRow[] = [];
    if (f.priorOpening && f.priorSurplus !== null) {
      rows.push({ label: `Balance at ${longDate(afsPriorYearEnd(f.priorYearEnd))}`, values: [f.priorOpening.funds], kind: "subtotal" });
      rows.push({ label: `${word(f.priorSurplus)} for the year`, values: [f.priorSurplus] });
      if (f.priorOtherFundsMovement) rows.push({ label: "Other movements in funds", values: [f.priorOtherFundsMovement] });
    }
    rows.push({ label: `Balance at ${longDate(f.priorYearEnd)}`, values: [f.opening.funds], kind: "subtotal" });
    rows.push({ label: `${word(f.surplus)} for the year`, values: [f.surplus] });
    if (f.otherFundsMovement) rows.push({ label: f.comparative === "none" ? "Opening balances brought into the ledger" : "Other movements in funds", values: [f.otherFundsMovement] });
    rows.push({ label: `Balance at ${longDate(f.yearEnd)}`, values: [L.funds.current], kind: "total" });
    return [{ type: "table", columns: [figHead, "Accumulated funds"], rows }];
  };

  const cashflow = (): AfsBlock[] => {
    const p = f.priorOpening && f.priorSurplus !== null ? f.priorOpening : null;
    const two = (cur: number, pri: () => number): (number | null)[] => [cur, p ? pri() : null];
    const pr = (k: AfsLineKey) => L[k].prior ?? 0;
    const dRec = two(-(L.receivables.current - f.opening.receivables), () => -(pr("receivables") - p!.receivables));
    const dInv = two(-(L.inventory.current - f.opening.inventory), () => -(pr("inventory") - p!.inventory));
    const dPay = two(L.payables.current - f.opening.payables, () => pr("payables") - p!.payables);
    const op = two(f.surplus + L.tax.current - L.finance_income.current, () => f.priorSurplus! + pr("tax") - pr("finance_income"));
    const add = (...xs: (number | null)[][]) => [0, 1].map(i => (xs.some(x => x[i] === null) ? null : xs.reduce((s, x) => s + (x[i] as number), 0)));
    const ops = add(op, dRec, dInv, dPay);
    const fin = two(L.finance_income.current, () => pr("finance_income"));
    const tax = two(-L.tax.current, () => -pr("tax"));
    const other = two(f.otherFundsMovement, () => f.priorOtherFundsMovement ?? 0);
    const net = add(ops, fin, tax, other);
    const showInv = dInv.some(x => x) || has("inventory");
    return [{ type: "table", noteColumn: true, columns: [figHead, ...cols], rows: [
      { label: "Cash flows from / (used in) operating activities", kind: "head" },
      { label: "Surplus / (Deficit) for the year", values: two(f.surplus, () => f.priorSurplus!) },
      { label: "Adjustments for:", kind: "text" },
      { label: "Income tax", values: two(L.tax.current, () => pr("tax")), kind: "detail" },
      { label: "Finance income", values: two(-L.finance_income.current, () => -pr("finance_income")), kind: "detail" },
      { label: "Operating cash flow before working capital changes", values: op, kind: "subtotal" },
      { label: "Working capital changes", kind: "text" },
      { label: "(Increase) / decrease in trade and other receivables", values: dRec, kind: "detail" },
      ...(showInv ? [{ label: "(Increase) / decrease in inventories", values: dInv, kind: "detail" as const }] : []),
      { label: "Increase / (decrease) in trade and other payables", values: dPay, kind: "detail" },
      { label: "Net cash flows from / (used in) operations", values: ops, kind: "subtotal" },
      { label: "Finance income", values: fin },
      { label: "Tax paid", values: tax },
      ...(other.some(x => x) ? [{ label: f.comparative === "none" ? "Opening balances brought into the ledger" : "Other movements in funds", values: other }] : []),
      { label: "Net increase / (decrease) in cash and cash equivalents", values: net, kind: "subtotal" },
      { label: "Cash and cash equivalents at beginning of the year", values: two(f.opening.cash, () => p!.cash) },
      { label: "Cash and cash equivalents at end of the year", note: noteNo.cash, values: v("cash"), kind: "total" },
    ] }];
  };

  const notes = (): AfsBlock[] => {
    const note = (no: string, k: AfsLineKey): AfsRow[] => [{ label: `${no}. ${LINE_LABELS[k]}`, kind: "head" }, ...detail(k), { label: "", values: v(k), kind: "subtotal" }];
    return [{ type: "table", columns: [figHead, ...cols], rows: [
      ...note("2", "receivables"), ...note("3", "cash"), ...note("4", "payables"),
      { label: "5. Income tax", kind: "head" }, { label: taxText, kind: "text" },
      ...detail("tax"), { label: "Income tax for the year", values: v("tax"), kind: "subtotal" },
      ...(has("inventory") ? note("6", "inventory") : []),
    ] }];
  };

  const incomeDetail = (): AfsBlock[] => {
    const part = (title: string, k: AfsLineKey): AfsRow[] => (has(k) ? [{ label: title, kind: "head" }, ...detail(k), { label: "", values: v(k), kind: "subtotal" }] : []);
    const incomeAfterCos = calc(g => g("revenue") - g("cost_of_sales") + g("other_income") + g("finance_income"));
    return [
      ...(compact ? [] : [{ type: "para" as const, text: `The supplementary information presented does not form part of the annual financial statements and is un${settings.reviewer_name ? "reviewed" : "audited"}.` }]),
      { type: "table", columns: [figHead, ...cols], rows: [
        ...part("Gross Revenue", "revenue"), ...part("Cost of Sales", "cost_of_sales"),
        { label: "Gross Profit", values: gross, kind: "subtotal" },
        ...(has("other_income") || has("finance_income") ? [{ label: "Other Income", kind: "head" as const }, ...detail("finance_income"), ...detail("other_income"), { label: "", values: incomeAfterCos, kind: "subtotal" as const }] : []),
        ...part("Expenditure", "operating_costs"),
        { label: "Surplus / (Deficit) before tax", values: beforeTax, kind: "subtotal" },
        { label: "Taxation", values: neg(v("tax")) },
        { label: "Surplus / (Deficit) for the year", values: surplus, kind: "total" },
      ] },
    ];
  };

  const printed = printedSections(sections, format);
  const pages: AfsPage[] = printed.map((s): AfsPage => {
    const title = sectionTitle(s, format, sections);
    const blocks: AfsBlock[] = (() => {
      switch (s.kind) {
        case "cover": return [{ type: "cover", club: clubName, lines: ["Annual Financial Statements", `for the year ended ${longDate(f.yearEnd)}`, compact ? "Unaudited – prepared by the committee" : "Reviewed Financial Statements"] }];
        case "index": return [{ type: "index", intro: "The reports and statements set out below comprise the annual financial statements presented to the members:", entries: printed.filter(p => p.kind !== "cover" && p.kind !== "index").map(p => ({ id: p.id, title: sectionTitle(p, format, sections), supplementary: p.kind === "income_detail" })) }];
        case "general": return [{ type: "kv", rows: [
          ["Country of Incorporation and Domicile", settings.country?.trim() || "South Africa"],
          ["Nature of Business and Principal Activities", settings.nature?.trim() || "Squash Club"],
          ["Committee Members", committee.join("\n") || "[Committee members]"],
          ["Business Address", settings.address?.trim() || "[Business address]"],
          ...(compact ? [] : [["Independent Reviewers", [settings.reviewer_name, settings.reviewer_address].filter(x => x?.trim()).join("\n") || "[Independent reviewer]"] as [string, string]]),
        ] }];
        case "reviewer": return [{ type: "reviewer" }];
        case "sfp": return sfp();
        case "sci": return sci();
        case "changes": return changes();
        case "cashflow": return cashflow();
        case "notes": return notes();
        case "income_detail": return incomeDetail();
        case "tax_note": return [{ type: "para", text: taxText }];
        default: return textBlocks(s.body ?? "");
      }
    })();
    return { id: s.id, title, kind: s.kind, blocks };
  });

  return { club: clubName, logoUrl: logoUrl || null, subtitle: `Annual Financial Statements for the year ended ${longDate(f.yearEnd)}`, format, yearEnd: f.yearEnd, draft, pages };
}

/** What still stops the statements being approved; empty = ready. */
export function afsBlockers(f: AfsFigures, settings: AfsSettings, today: string): string[] {
  const out: string[] = [];
  if (f.yearEnd >= today) out.push(`The financial year only ends on ${longDate(f.yearEnd)}.`);
  if (!f.balanced) out.push("The ledger does not balance for this year — check the Trial Balance.");
  if (f.unassigned.length) out.push(`${f.unassigned.length} ledger account(s) are not placed on a statement line.`);
  if (!settings.tax_status) out.push("Confirm under Club details whether the club is exempt from income tax (note 5).");
  return out;
}
/** Accounting display: thousands separated, negatives in brackets, nil as a dash. */
export function afsAmount(n: number | null | undefined): string {
  if (n === null || n === undefined) return "";
  if (Math.round(n) === 0) return "-";
  const s = Math.abs(Math.round(n)).toLocaleString("en-US");
  return n < 0 ? `(${s})` : s;
}
