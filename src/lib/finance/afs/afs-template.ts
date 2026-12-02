/**
 * Annual Financial Statements — the editable template.
 * A club's saved template only holds what the club changed (wording, hidden
 * sections, order, its own extra sections); everything else is the standard
 * template below, so improvements to the standard reach every club.
 */
import type { AfsFormat } from "./afs-figures";

export type AfsSectionKind = "cover" | "index" | "general" | "reviewer" | "text" | "sfp" | "sci" | "changes" | "cashflow" | "notes" | "income_detail" | "tax_note";
export interface AfsSectionDef { id: string; title: string; compactTitle?: string; kind: AfsSectionKind; formats: AfsFormat[]; body?: string; custom?: boolean; hidden?: boolean }
export interface AfsSectionsConfig {
  order?: string[];
  overrides?: Record<string, { title?: string; body?: string; hidden?: boolean }>;
  custom?: Array<{ id: string; title: string; body: string }>;
}
export type AfsTaxStatus = "exempt" | "not_exempt";
export interface AfsSettings {
  format?: AfsFormat;
  country?: string;
  nature?: string;
  address?: string;
  committee?: string[];
  reviewer_name?: string;
  reviewer_address?: string;
  /** Note 5: every club confirms whether it is exempt from income tax. */
  tax_status?: AfsTaxStatus | null;
  tax_note?: string;
}

const BOTH: AfsFormat[] = ["compact", "detailed"];
const DETAILED: AfsFormat[] = ["detailed"];

export const TAX_NOTE_DEFAULTS: Record<AfsTaxStatus, string> = {
  exempt: "The club is approved by the Commissioner for the South African Revenue Service as a recreational club and qualifies for the income tax exemption in terms of section 10(1)(cO) of the Income Tax Act. No provision for income tax is made on exempt receipts and accruals.",
  not_exempt: "The club is not approved by the Commissioner for the South African Revenue Service as a recreational club in terms of section 10(1)(cO) of the Income Tax Act and is liable for income tax on its taxable income.",
};
export const TAX_NOTE_UNCONFIRMED = "[To be confirmed by the committee: whether the club is exempt from income tax.]";
export function taxNoteText(s: AfsSettings): string {
  if (!s.tax_status) return TAX_NOTE_UNCONFIRMED;
  return s.tax_note?.trim() || TAX_NOTE_DEFAULTS[s.tax_status];
}

export const STANDARD_SECTIONS: AfsSectionDef[] = [
  { id: "cover", title: "Cover", kind: "cover", formats: BOTH },
  { id: "index", title: "Index", kind: "index", formats: DETAILED },
  { id: "general", title: "General Information", kind: "general", formats: BOTH },
  { id: "reviewer", title: "Independent Reviewer's Report", kind: "reviewer", formats: DETAILED },
  {
    id: "responsibilities", title: "Committee's Responsibilities and Approval", kind: "text", formats: BOTH,
    body: [
      "The committee is required to maintain adequate accounting records and is responsible for the content and integrity of the annual financial statements and related financial information included in this report. It is their responsibility to ensure that the annual financial statements fairly present the financial position of the club at the end of the financial year and the results of its operations for the year. The annual financial statements are based upon appropriate accounting policies consistently applied and supported by reasonable and prudent judgements and estimates.",
      "The committee acknowledges that it is ultimately responsible for the system of internal financial control established by the club and places considerable importance on maintaining a strong control environment. The standards include the proper delegation of responsibilities within a clearly defined framework, effective accounting procedures and adequate segregation of duties to ensure an acceptable level of risk.",
      "The committee is of the opinion, based on the information and explanations given by committee members, that the system of internal control provides reasonable assurance that the financial records may be relied on for the preparation of the annual financial statements. However, any system of internal financial control can provide only reasonable, and not absolute, assurance against material misstatement or loss.",
      "The going-concern basis has been adopted in preparing the annual financial statements. Based on forecasts and available cash resources the committee has no reason to believe that the club will not be a going concern in the foreseeable future.",
      "{{#detailed}}The independent reviewers are responsible for independently reviewing and reporting on the club's annual financial statements. Their report is presented with these statements.{{/detailed}}{{#compact}}These annual financial statements were prepared by the committee from the club's accounting records. They have not been audited or independently reviewed.{{/compact}}",
      "The annual financial statements were approved by the committee on {{approval_date}} and were signed on its behalf by:",
      "{{signature}}",
    ].join("\n\n"),
  },
  {
    id: "committee_report", title: "Committee's Report", kind: "text", formats: BOTH,
    body: [
      "The committee members present their report for the year ended {{year_end}}.",
      "1. Review of activities",
      "The principal activity of the club is to provide {{nature_lower}} facilities to the members of the club and there were no major changes herein during the year.",
      "The operating results and financial position of the club are fully set out in the attached financial statements and do not in our opinion require any further comment.",
      "2. Accounting records and financial controls",
      "The club uses the SquashHub club management system to record its transactions. Member fees, bookings, bar and shop sales and online payments are posted to the club's general ledger as they occur, and every entry is dated, attributed to the person who made it and kept in an audit trail, with changes and reversals remaining visible.",
      "Authority to enter, approve or reverse financial transactions is restricted to the Treasurer and those members to whom the committee has expressly granted finance permissions. Other committee members, including the Chairman, have view-only access to the financial records. Bank statements are imported and reconciled to the ledger on a regular basis.",
      "3. Going concern",
      "The annual financial statements have been prepared on the basis of accounting policies applicable to a going concern. This basis presumes that funds will be available to finance future operations and that the realisation of assets and settlement of liabilities will occur in the ordinary course of business.",
      "4. Events after reporting date",
      "The committee is not aware of any matter or circumstance arising since the end of the financial year to the date of this report that could have a material effect on the financial position of the club.",
      "{{#detailed}}5. Independent reviewers\n\n{{reviewer_name}} were the independent reviewers for the year under review.{{/detailed}}",
    ].join("\n\n"),
  },
  { id: "sfp", title: "Statement of Financial Position", compactTitle: "Balance Sheet", kind: "sfp", formats: BOTH },
  { id: "sci", title: "Statement of Comprehensive Income", kind: "sci", formats: DETAILED },
  { id: "changes", title: "Statement of Changes in Club Funds", kind: "changes", formats: DETAILED },
  { id: "cashflow", title: "Statement of Cash Flows", kind: "cashflow", formats: DETAILED },
  {
    id: "policies", title: "Accounting Policies", kind: "text", formats: DETAILED,
    body: [
      "1. Summary of significant accounting policies",
      "These financial statements have been prepared in accordance with the accounting policies set out below. These policies have been consistently applied to all the years presented, unless otherwise stated. The basis of accounting and the presentation and disclosure contained in the financial statements are not intended to, and do not, comply with the requirements of International Financial Reporting Standards.",
      "These financial statements have been prepared under the historical cost convention and are presented in {{currency_name}}.",
      "1.1 Revenue recognition",
      "Revenue comprises the fair value of the consideration received or receivable for the sale of goods and services in the ordinary course of the club's activities. Membership and other fees are recognised when they are charged to members. Sales of goods are recognised on the day the transaction takes place. Donations, sponsorships and other income are recognised when received.",
      "1.2 Income tax",
      "{{tax_note}}",
      "1.3 Trade and other receivables",
      "Trade receivables are recognised initially at the transaction price. A provision for impairment is established when there is objective evidence that the club will not be able to collect all amounts due.",
      "1.4 Cash and cash equivalents",
      "Cash and cash equivalents include cash on hand and deposits held with banks.",
      "1.5 Trade payables",
      "Trade payables are recognised initially at the transaction price. Amounts received from members in advance are included in trade and other payables.",
    ].join("\n\n"),
  },
  { id: "notes", title: "Notes to the Annual Financial Statements", kind: "notes", formats: DETAILED },
  { id: "income_detail", title: "Detailed Income Statement", compactTitle: "Income Statement", kind: "income_detail", formats: BOTH },
  { id: "tax_note", title: "Income Tax", kind: "tax_note", formats: ["compact"] },
];

const DEFAULT_ORDER: Record<AfsFormat, string[]> = {
  detailed: STANDARD_SECTIONS.map(s => s.id),
  compact: ["cover", "general", "responsibilities", "committee_report", "income_detail", "sfp", "tax_note"],
};

/** Every section the club's template holds (standard + its own), in order, with the club's edits applied. */
export function templateSections(config: AfsSectionsConfig | null | undefined, format: AfsFormat): AfsSectionDef[] {
  const overrides = config?.overrides ?? {};
  const all: AfsSectionDef[] = [
    ...STANDARD_SECTIONS,
    ...(config?.custom ?? []).map(c => ({ id: c.id, title: c.title, body: c.body, kind: "text" as const, formats: BOTH, custom: true })),
  ].map(s => ({ ...s, title: overrides[s.id]?.title?.trim() || s.title, body: overrides[s.id]?.body ?? s.body, hidden: !!overrides[s.id]?.hidden }));
  const order = [...(config?.order?.length ? config.order : DEFAULT_ORDER[format])];
  for (const s of all) if (!order.includes(s.id)) order.push(s.id);
  return order.map(id => all.find(s => s.id === id)).filter((s): s is AfsSectionDef => !!s);
}
/** Sections that print for a format. The cover always prints. */
export function printedSections(config: AfsSectionsConfig | null | undefined, format: AfsFormat): AfsSectionDef[] {
  return templateSections(config, format).filter(s => s.formats.includes(format) && (!s.hidden || s.kind === "cover"));
}
export function sectionTitle(s: AfsSectionDef, format: AfsFormat, config?: AfsSectionsConfig | null): string {
  return format === "compact" && s.compactTitle && !config?.overrides?.[s.id]?.title?.trim() ? s.compactTitle : s.title;
}

/** Fills {{placeholders}} and keeps only the {{#compact}} / {{#detailed}} block that applies. */
export function fillText(body: string, format: AfsFormat, values: Record<string, string>): string {
  const other = format === "compact" ? "detailed" : "compact";
  return body
    .replace(new RegExp(`{{#${other}}}[\\s\\S]*?{{/${other}}}`, "g"), "")
    .replace(new RegExp(`{{[#/]${format}}}`, "g"), "")
    .replace(/{{(\w+)}}/g, (m, k) => (k in values ? values[k] : m))
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
