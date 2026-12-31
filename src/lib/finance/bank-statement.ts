/**
 * Bank statement parsing + reconciliation helpers.
 *
 * Supports CSV/TSV exports from SA banks (FNB, ABSA, Standard Bank, Nedbank,
 * Capitec) and basic OFX/QIF files. Pure functions only — no Supabase access —
 * so the whole thing is unit-testable.
 */

export type ParsedBankRow = {
  /** ISO yyyy-MM-dd */
  txn_date: string;
  description: string;
  reference: string | null;
  /** signed: positive = money IN, negative = money OUT */
  amount: number;
  /** running balance if the statement supplies one */
  balance: number | null;
  /** stable duplicate-detection key */
  fingerprint: string;
};

export type ColumnMapping = {
  date: number;
  description: number;
  reference: number | null;
  /** single signed amount column */
  amount: number | null;
  /** OR separate debit/credit columns */
  debit: number | null;
  credit: number | null;
  balance: number | null;
};

export type ParsedStatement = {
  headers: string[];
  rows: string[][];
  mapping: ColumnMapping;
  delimiter: string;
};

const DATE_HEADERS = ["date", "transaction date", "txn date", "posting date", "value date", "effective date"];
const DESC_HEADERS = ["description", "narrative", "details", "transaction description", "memo", "payee"];
const REF_HEADERS = ["reference", "ref", "transaction reference", "your reference", "cheque"];
const AMOUNT_HEADERS = ["amount", "transaction amount", "value"];
const DEBIT_HEADERS = ["debit", "debits", "money out", "withdrawal", "paid out"];
const CREDIT_HEADERS = ["credit", "credits", "money in", "deposit", "paid in"];
const BALANCE_HEADERS = ["balance", "running balance", "closing balance", "bal"];

const norm = (s: string) => s.trim().toLowerCase().replace(/["']/g, "").replace(/\s+/g, " ");

function findCol(headers: string[], candidates: string[]): number | null {
  const h = headers.map(norm);
  for (const c of candidates) {
    const exact = h.indexOf(c);
    if (exact >= 0) return exact;
  }
  for (let i = 0; i < h.length; i++) {
    if (candidates.some((c) => h[i].includes(c))) return i;
  }
  return null;
}

/** Split a delimited line respecting double quotes. */
export function splitLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else inQuotes = !inQuotes;
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((v) => v.trim().replace(/^"|"$/g, ""));
}

function detectDelimiter(sample: string): string {
  const counts: Record<string, number> = { ",": 0, ";": 0, "\t": 0, "|": 0 };
  for (const d of Object.keys(counts)) counts[d] = (sample.match(new RegExp(`\\${d === "\t" ? "t" : d}`, "g")) || []).length;
  const tabs = (sample.match(/\t/g) || []).length;
  counts["\t"] = tabs;
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][1] > 0
    ? Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0]
    : ",";
}

/** Parse an amount like "1 234,56", "(120.00)", "R 1,234.56", "-45.00". */
export function parseAmount(raw: string | undefined | null): number | null {
  if (raw == null) return null;
  let s = String(raw).trim();
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) {
    neg = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/[Rr]\s?|ZAR|\s|\u00a0/g, "");
  if (s.startsWith("-")) {
    neg = true;
    s = s.slice(1);
  } else if (s.startsWith("+")) s = s.slice(1);
  // Decide decimal separator: last of , or . wins when both present
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma >= 0 && lastDot >= 0) {
    if (lastComma > lastDot) s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/,/g, "");
  } else if (lastComma >= 0) {
    // comma is decimal only when it has <=2 trailing digits
    s = s.length - lastComma - 1 <= 2 ? s.replace(",", ".") : s.replace(/,/g, "");
  }
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return neg ? -n : n;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

/** Parse common SA/ISO date formats into yyyy-MM-dd. Day-first is assumed for ambiguous d/m/y. */
export function parseDate(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  const mk = (y: number, m: number, d: number) => {
    if (y < 100) y += y > 70 ? 1900 : 2000;
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    return `${y}-${pad(m)}-${pad(d)}`;
  };
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/))) return mk(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{8})$/))) return mk(+m[1].slice(0, 4), +m[1].slice(4, 6), +m[1].slice(6, 8));
  if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/))) {
    let d = +m[1];
    let mo = +m[2];
    if (d <= 12 && mo > 12) [d, mo] = [mo, d];
    return mk(+m[3], mo, d);
  }
  if ((m = s.match(/^(\d{1,2})[\s-]?([A-Za-z]{3,9})[\s-]?(\d{4}|\d{2}(?!\d))/))) {
    const mo = MONTHS[m[2].slice(0, 3).toLowerCase()];
    return mo ? mk(+m[3], mo, +m[1]) : null;
  }
  if ((m = s.match(/^([A-Za-z]{3,})[\s-](\d{1,2}),?[\s-](\d{2,4})/))) {
    const mo = MONTHS[m[1].slice(0, 3).toLowerCase()];
    return mo ? mk(+m[3], mo, +m[2]) : null;
  }
  const d = new Date(s);
  if (!isNaN(d.getTime())) return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return null;
}

/**
 * Split raw file text into a header row + data rows and guess the column mapping.
 * Preamble lines (bank blurb before the real header) are skipped.
 */
export function parseDelimitedStatement(text: string): ParsedStatement {
  const lines = text.split(/\r\n|\r|\n/).filter((l) => l.trim().length > 0);
  const delimiter = detectDelimiter(lines.slice(0, 20).join("\n"));
  // find the header row: the first line whose cells look like a date+amount header set
  let headerIdx = -1;
  for (let i = 0; i < Math.min(lines.length, 25); i++) {
    const cells = splitLine(lines[i], delimiter);
    if (cells.length < 2) continue;
    const hasDate = findCol(cells, DATE_HEADERS) !== null;
    const hasMoney =
      findCol(cells, AMOUNT_HEADERS) !== null ||
      findCol(cells, DEBIT_HEADERS) !== null ||
      findCol(cells, CREDIT_HEADERS) !== null;
    if (hasDate && hasMoney) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx < 0) {
    // No header row (e.g. Capitec/ABSA exports): start at the first line that begins with a date
    // and name the columns from the data itself.
    const first = lines.findIndex((l) => {
      const c = splitLine(l, delimiter);
      return c.length >= 3 && parseDate(c[0]) !== null && c.slice(1).some((x) => parseAmount(x) !== null);
    });
    if (first >= 0) {
      const rows = lines.slice(first).map((l) => splitLine(l, delimiter)).filter((r) => parseDate(r[0]) !== null);
      const width = Math.max(...rows.map((r) => r.length));
      const headers = Array.from({ length: width }, (_, i) => `Column ${i + 1}`);
      const numeric = headers.map((_, i) => i > 0 && rows.every((r) => !r[i] || parseAmount(r[i]) !== null) && rows.some((r) => parseAmount(r[i]) !== null));
      const numCols = numeric.map((n, i) => (n ? i : -1)).filter((i) => i >= 0);
      const desc = headers.findIndex((_, i) => i > 0 && !numeric[i]);
      const mapping: ColumnMapping = {
        date: 0,
        description: desc >= 0 ? desc : 1,
        reference: null,
        amount: numCols.length >= 1 ? numCols[0] : null,
        debit: null,
        credit: null,
        balance: numCols.length >= 2 ? numCols[numCols.length - 1] : null,
      };
      return { headers, rows, mapping, delimiter };
    }
    headerIdx = 0;
  }
  const headers = splitLine(lines[headerIdx], delimiter);
  const rows = lines
    .slice(headerIdx + 1)
    .map((l) => splitLine(l, delimiter))
    .filter((r) => r.some((c) => c !== ""));

  const mapping: ColumnMapping = {
    date: findCol(headers, DATE_HEADERS) ?? 0,
    description: findCol(headers, DESC_HEADERS) ?? 1,
    reference: findCol(headers, REF_HEADERS),
    amount: findCol(headers, AMOUNT_HEADERS),
    debit: findCol(headers, DEBIT_HEADERS),
    credit: findCol(headers, CREDIT_HEADERS),
    balance: findCol(headers, BALANCE_HEADERS),
  };
  if (mapping.amount === null && mapping.debit === null && mapping.credit === null) {
    // fall back: last numeric-looking column that isn't the balance
    for (let i = headers.length - 1; i >= 0; i--) {
      if (i === mapping.balance) continue;
      if (rows.some((r) => parseAmount(r[i]) !== null)) {
        mapping.amount = i;
        break;
      }
    }
  }
  return { headers, rows, mapping, delimiter };
}

export function makeFingerprint(clubIdSalt: string, r: { txn_date: string; description: string; amount: number }, occurrence: number): string {
  const desc = norm(r.description).replace(/[^a-z0-9 ]/g, "").slice(0, 60);
  return `${r.txn_date}|${desc}|${r.amount.toFixed(2)}|${occurrence}`;
}

/** Turn raw rows + mapping into normalised bank rows (invalid rows are dropped). */
export function buildRows(parsed: ParsedStatement, mapping: ColumnMapping = parsed.mapping): ParsedBankRow[] {
  const seen = new Map<string, number>();
  const out: ParsedBankRow[] = [];
  for (const r of parsed.rows) {
    const txn_date = parseDate(r[mapping.date]);
    if (!txn_date) continue;
    let amount: number | null = null;
    if (mapping.amount !== null) amount = parseAmount(r[mapping.amount]);
    if (amount === null || amount === 0) {
      const dr = mapping.debit !== null ? parseAmount(r[mapping.debit]) : null;
      const cr = mapping.credit !== null ? parseAmount(r[mapping.credit]) : null;
      if (dr || cr) amount = (cr ? Math.abs(cr) : 0) - (dr ? Math.abs(dr) : 0);
    }
    if (amount === null || !Number.isFinite(amount)) continue;
    const description = (r[mapping.description] || "").trim();
    const base = { txn_date, description, amount };
    const key = `${txn_date}|${norm(description)}|${amount.toFixed(2)}`;
    const occ = (seen.get(key) ?? -1) + 1;
    seen.set(key, occ);
    out.push({
      ...base,
      reference: mapping.reference !== null ? (r[mapping.reference] || "").trim() || null : null,
      balance: mapping.balance !== null ? parseAmount(r[mapping.balance]) : null,
      fingerprint: makeFingerprint("", base, occ),
    });
  }
  return out.sort((a, b) => a.txn_date.localeCompare(b.txn_date));
}

/** Minimal OFX / QIF support — returns rows directly. */
export function parseOfx(text: string): ParsedBankRow[] {
  const rows: ParsedBankRow[] = [];
  const seen = new Map<string, number>();
  const push = (txn_date: string, description: string, amount: number, reference: string | null) => {
    const key = `${txn_date}|${norm(description)}|${amount.toFixed(2)}`;
    const occ = (seen.get(key) ?? -1) + 1;
    seen.set(key, occ);
    rows.push({
      txn_date,
      description,
      amount,
      reference,
      balance: null,
      fingerprint: makeFingerprint("", { txn_date, description, amount }, occ),
    });
  };

  if (/<STMTTRN>/i.test(text)) {
    const blocks = text.split(/<STMTTRN>/i).slice(1);
    for (const b of blocks) {
      const tag = (name: string) => {
        const m = b.match(new RegExp(`<${name}>([^<\r\n]*)`, "i"));
        return m ? m[1].trim() : "";
      };
      const date = parseDate(tag("DTPOSTED").slice(0, 8));
      const amount = parseAmount(tag("TRNAMT"));
      if (!date || amount === null) continue;
      const desc = tag("NAME") || tag("MEMO") || "Bank transaction";
      push(date, desc, amount, tag("FITID") || null);
    }
    return rows.sort((a, b) => a.txn_date.localeCompare(b.txn_date));
  }

  // QIF
  let cur: { d?: string; a?: number; p?: string; m?: string } = {};
  for (const line of text.split(/\r\n|\r|\n/)) {
    const code = line[0];
    const val = line.slice(1).trim();
    if (code === "D") cur.d = parseDate(val) || undefined;
    else if (code === "T" || code === "U") cur.a = parseAmount(val) ?? undefined;
    else if (code === "P") cur.p = val;
    else if (code === "M") cur.m = val;
    else if (line.trim() === "^") {
      if (cur.d && cur.a !== undefined) push(cur.d, cur.p || cur.m || "Bank transaction", cur.a, null);
      cur = {};
    }
  }
  return rows.sort((a, b) => a.txn_date.localeCompare(b.txn_date));
}

/* ─── Duplicate detection ─── */

export type ExistingTxn = { fingerprint: string; txn_date: string; amount: number; description: string };

export type DuplicateFlag = "none" | "exact" | "likely";

const DAY = 86400000;

export function daysBetween(a: string, b: string): number {
  return Math.abs(new Date(`${a}T00:00:00Z`).getTime() - new Date(`${b}T00:00:00Z`).getTime()) / DAY;
}

/**
 * "exact" = same fingerprint already imported.
 * "likely" = same amount and similar description within a ±7 day window.
 */
export function detectDuplicate(row: ParsedBankRow, existing: ExistingTxn[], windowDays = 7): DuplicateFlag {
  if (existing.some((e) => e.fingerprint === row.fingerprint)) return "exact";
  const d = norm(row.description).slice(0, 20);
  const hit = existing.some(
    (e) =>
      Math.abs(Number(e.amount) - row.amount) < 0.005 &&
      daysBetween(e.txn_date, row.txn_date) <= windowDays &&
      (d.length === 0 || norm(e.description).slice(0, 20) === d),
  );
  return hit ? "likely" : "none";
}

/* ─── Auto-categorisation ─── */

export type AccountGuess = { account: string; confidence: "high" | "low" };

const RULES: Array<{ re: RegExp; account: string; sign?: "in" | "out" }> = [
  {
    re: /bank charge|service fee|admin fee|monthly fee|monthly acc fee|transaction charge|admin charge|archive stmt enq|notific fee|cash dep fee|fee:/i,
    account: "bank_charges",
    sign: "out",
  },
  { re: /squash\s*hub|stratus|online app booking/i, account: "squashhub_subscription", sign: "out" },
  { re: /yoco|stitch|payfast|card fee|merchant fee/i, account: "gateway_fees", sign: "out" },
  { re: /eskom|electric|prepaid meter|city power|municipal|ligte|krag/i, account: "electricity", sign: "out" },
  // Security / guarding suppliers (incl. common SA armed-response brands and Afrikaans "sekuriteit")
  {
    re: /\bsecurity\b|securit(y|ies)|sekuriteit|armed response|guard(ing|s)?\b|patrol|alarm|cctv|adt\b|fidelity ?adt|beagle watch|chubb|stallion|coin ?security|blue ?security|bidvest protea/i,
    account: "security",
    sign: "out",
  },
  { re: /rent|lease|huur/i, account: "rent", sign: "out" },
  { re: /repair|maintenance|plumb|paint|court resurf|garden|herstel|onderhoud/i, account: "maintenance", sign: "out" },
  // Cleaning: services plus consumables (brooms, mops, detergents, cleaning suppliers)
  {
    re: /clean|janitor|housekeep|domestic|sanit|hygiene|broom ?stix|broomstix|\bbroom(s)?\b|\bmop(s)?\b|detergent|washroom|toilet paper|schoonmaak|skoonmaak/i,
    account: "cleaning_services",
    sign: "out",
  },
  { re: /liquor|bottle store|makro|bar stock|beverage|coca ?cola|drinks|drank/i, account: "bar_expense", sign: "out" },
  { re: /squash sa|ssa|nsa|association|federation|league fee/i, account: "national_body_expense", sign: "out" },
  { re: /sub(scription)?|membership|member fee|annual fee|ledegeld|ledegelde/i, account: "membership_income", sign: "in" },
  { re: /tournament|champs|championship|toernooi/i, account: "tournament_income", sign: "in" },
  { re: /wi-?fi|wifi|internet|hotspot|router data/i, account: "wifi_income", sign: "in" },
  { re: /light|court light|ligte/i, account: "light_fees_income", sign: "in" },
  { re: /bar|tab|honesty/i, account: "bar_income", sign: "in" },
];

export function suggestAccount(row: ParsedBankRow, opts?: { memberMatched?: boolean }): AccountGuess {
  const text = `${row.description} ${row.reference || ""}`;
  const isIn = row.amount > 0;
  if (!opts?.memberMatched && isLightsOnlyReceipt(row)) {
    return { account: "debtors", confidence: "high" };
  }
  // Money in from a recognised member defaults to their membership/subs payment —
  // unless the narrative clearly says it is for something specific (bar, lights,
  // wifi, tournament), in which case the keyword rule below wins.
  if (isIn && opts?.memberMatched) {
    const specificIncome = RULES.some(
      (r) => r.sign === "in" && r.account !== "membership_income" && r.re.test(text),
    );
    if (!specificIncome) return { account: "membership_income", confidence: "high" };
  }
  for (const r of RULES) {
    if (!r.re.test(text)) continue;
    if (r.sign === "in" && !isIn) continue;
    if (r.sign === "out" && isIn) continue;
    return { account: r.account, confidence: "high" };
  }
  return { account: isIn ? "fee_income" : "general_expense", confidence: "low" };
}

/**
 * Stable key used to remember how a club allocates a recurring narrative.
 * Strips dates, reference numbers and amounts so "EFT PMT J SMITH 12/08" and
 * "EFT PMT J SMITH 09/09" collapse to the same rule.
 */
export function ruleKey(description: string, reference?: string | null): string {
  const raw = `${description || ""} ${reference || ""}`;
  return norm(raw)
    .replace(/\d+([.,]\d+)?/g, " ")
    .replace(/\b(ref|eft|pmt|payment|transfer|trf|deposit|dep|abs|fnb|nedbank|capitec|standard bank)\b/g, " ")
    .replace(/[^a-z ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .slice(0, 4)
    .join(" ");
}


/** Fuzzy member match on the narrative (surname / initials + surname / member number). */
export function suggestMember(
  row: ParsedBankRow,
  members: Array<{ id: string; name: string; member_number?: string | null }>,
): string | null {
  const text = norm(`${row.description} ${row.reference || ""}`);
  if (!text) return null;
  for (const m of members) {
    const num = (m.member_number || "").trim().toLowerCase();
    if (num.length < 3) continue;
    // A plain (digits-only) number must stand alone, so "2313" is found in "UITS2313"
    // or "ref 2313" but never inside a longer run of digits such as a date or account number.
    const found = /^\d+$/.test(num) ? new RegExp(`(^|\\D)${num}(\\D|$)`).test(text) : text.includes(num);
    if (found) return m.id;
  }
  let best: { id: string; score: number } | null = null;
  for (const m of members) {
    const parts = norm(m.name).split(" ").filter((p) => p.length >= 3);
    if (!parts.length) continue;
    const surname = parts[parts.length - 1];
    if (!text.includes(surname)) continue;
    const score = parts.filter((p) => text.includes(p)).length;
    if (!best || score > best.score) best = { id: m.id, score };
  }
  return best ? best.id : null;
}

/** Statement summary for the import header row. */
export function summarise(rows: ParsedBankRow[]) {
  const money_in = rows.filter((r) => r.amount > 0).reduce((s, r) => s + r.amount, 0);
  const money_out = rows.filter((r) => r.amount < 0).reduce((s, r) => s + r.amount, 0);
  const withBal = rows.filter((r) => r.balance !== null);
  const closing = withBal.length ? withBal[withBal.length - 1].balance : null;
  const firstBal = withBal.length ? withBal[0].balance : null;
  const opening = firstBal !== null && withBal.length ? firstBal - withBal[0].amount : null;
  return {
    count: rows.length,
    period_start: rows.length ? rows[0].txn_date : null,
    period_end: rows.length ? rows[rows.length - 1].txn_date : null,
    money_in,
    money_out,
    opening_balance: opening,
    closing_balance: closing,
  };
}

/* ------------------------------------------------------------------ */
/* Free-text statements (PDF text layer or OCR output)                 */
/* ------------------------------------------------------------------ */

const DATE_TOKEN =
  /(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[A-Za-z]{3}\d{4}\b|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{1,2}[\s-][A-Za-z]{3,9}(?:[\s-](?:\d{4}|\d{2}))?\b|[A-Za-z]{3,9}[\s-]\d{1,2},?(?:[\s-](?:\d{4}|\d{2}))?\b)/;

/** A money token: 1 234,56 / 1,234.56 / (123.45) / -123.45 / R 99.00 / 1 000.00 Cr. */
const MONEY = /(?<![\d,.])\(?-?R?\s?\d{1,3}(?:[ ,.\u00a0]\d{3})*[.,]\d{2}\)?\s?(?:-|CR|Cr|cr|DR|Dr|dr)?/g;

const SKIP_LINE =
  /(opening\s+balance|begin\s*saldo|opening\s*saldo|closing\s+balance|brought\s*forward|carried\s*forward|balance\s*b\/?f|b\/fwd|^\s*total\b|turnover|no\.\s*(credit|debit)\s+transactions|statement\s+period|statement\s+date|page\s+\d+\s+of|vat\s+registration)/i;

type Tok = { value: number; cr: boolean; dr: boolean };
type RawRow = { dateRaw: string; description: string; toks: Tok[] };

/** Money tokens on a line, in reading order, with their Cr/Dr/minus markers. */
function moneyTokens(rest: string): Tok[] {
  const out: Tok[] = [];
  const re = new RegExp(MONEY.source, "g");
  let m: RegExpExecArray | null;
  while ((m = re.exec(rest))) {
    const t = m[0];
    // "10.50%" is a rate, not money.
    if (rest.slice(m.index + t.length).trimStart().startsWith("%")) continue;
    const dr = /(?:dr|-)\s*$/i.test(t);
    const cr = /cr\s*$/i.test(t);
    const clean = t.replace(/(?:-|CR|Cr|cr|DR|Dr|dr)\s*$/, "").trim();
    const n = parseAmount(clean);
    if (n == null || !Number.isFinite(n)) continue;
    out.push({ value: Math.abs(n), cr, dr: dr || n < 0 });
  }
  return out;
}

const signed = (t: Tok) => (t.dr ? -t.value : t.value);

/** "Statement Period : 30 April 2026 to 30 July 2026" → [start, end] ISO dates. */
export function detectStatementPeriod(text: string): { start: string | null; end: string | null } {
  const m = text.match(
    /statement\s+period\s*:?\s*([0-9A-Za-z ,/.\-]{6,24}?)\s+(?:to|-|–|until)\s+([0-9A-Za-z ,/.\-]{6,24})/i,
  );
  if (m) {
    const start = parseDate(m[1].trim());
    const end = parseDate(m[2].trim());
    if (start || end) return { start, end };
  }
  const d = text.match(/statement\s+date\s*:?\s*([0-9A-Za-z ,/.\-]{6,24})/i);
  const end = d ? parseDate(d[1].trim()) : null;
  return { start: null, end };
}

/** "Opening Balance 4,758.51 Cr" / "Beginsaldo … 2 716,16" → signed amount (Dr → negative). */
export function detectOpeningBalance(text: string): number | null {
  // Afrikaans/Dutch statements print the opening balance as a "Beginsaldo" row;
  // its last money token is the balance (any earlier token is a bogus amount column).
  const line = text.split(/\r?\n/).find((l) => /begin\s*saldo|opening\s*saldo/i.test(l));
  if (line) {
    const toks = moneyTokens(line.replace(/^.*?(begin\s*saldo|opening\s*saldo)/i, ""));
    if (toks.length) return signed(toks[toks.length - 1]);
  }
  const m = text.match(/opening\s+balance[^0-9\-(]{0,40}(\(?-?R?\s?[\d ,.\u00a0]+[.,]\d{2}\)?\s?(?:CR|Cr|cr|DR|Dr|dr|-)?)/i);
  if (!m) return null;
  const [tok] = moneyTokens(m[1]);
  return tok ? signed(tok) : null;
}

/** Opening-balance rows ("Beginsaldo", "Opening balance") are never transactions. */
export const isOpeningBalanceLine = (description: string) =>
  /begin\s*saldo|opening\s*(balance|saldo)|balance\s*(brought|b\/?f)/i.test(description);

/* ─── Matching against what the app already recorded ─── */

/** Net bank movement of one ledger journal (e.g. a Yoco receipt net of its fee). */
export type LedgerBankMove = { date: string; amount: number; description: string; gross?: number };

export type LedgerMatch = { kind: "stitch" | "ledger"; reason: string } | null;

/**
 * Stitch payouts are already in the books (each payment is posted when it
 * clears), so any Stitch line on/after the club's first Stitch record is a
 * double entry. Any other line whose amount equals an app-recorded bank movement
 * (net or gross) within the window is a likely duplicate — this catches Yoco
 * card receipts captured at the bar or for top-ups.
 */
export function matchLedger(
  row: Pick<ParsedBankRow, "txn_date" | "amount" | "description">,
  ledger: LedgerBankMove[],
  stitchSince: string | null,
  windowDays = 5,
): LedgerMatch {
  if (row.amount > 0 && /stitch/i.test(row.description) && stitchSince && row.txn_date >= stitchSince) {
    return { kind: "stitch", reason: "Stitch payment — already recorded in SquashHub" };
  }
  const hit = ledger.find(
    (l) =>
      (Math.abs(l.amount - row.amount) < 0.01 || (l.gross != null && Math.abs(l.gross - row.amount) < 0.01)) &&
      l.date <= row.txn_date &&
      daysBetween(l.date, row.txn_date) <= windowDays,
  );
  return hit ? { kind: "ledger", reason: `Already in books: ${hit.description.slice(0, 50)} (${hit.date})` } : null;
}

/**
 * Given the previous running balance, find the (amount, balance) pair on a row
 * that reconciles: prevBalance ± amount === balance. Copes with trailing
 * columns printed after the balance (FNB's accrued bank charges) and with
 * amount columns that carry no sign at all.
 */
function reconcileRow(prevBalance: number, toks: Tok[]): { amount: number; balance: number } | null {
  for (let j = toks.length - 1; j >= 1; j--) {
    const bal = signed(toks[j]);
    for (let i = j - 1; i >= 0; i--) {
      const v = toks[i].value;
      if (Math.abs(prevBalance + v - bal) <= 0.02) return { amount: v, balance: bal };
      if (Math.abs(prevBalance - v - bal) <= 0.02) return { amount: -v, balance: bal };
    }
  }
  return null;
}

/** A row with no movement still prints the unchanged running balance. */
function carriedBalance(prevBalance: number, toks: Tok[]): number | null {
  for (let j = toks.length - 1; j >= 0; j--) {
    if (Math.abs(signed(toks[j]) - prevBalance) <= 0.02) return signed(toks[j]);
  }
  return null;
}

/**
 * When the statement header's opening balance can't be read (common with OCR
 * and with PDF text layers that scramble the summary box), infer it from the
 * transaction rows themselves: try every (amount, balance) interpretation of
 * the first rows and keep the one whose implied opening balance makes the
 * longest chain of following rows reconcile. Without this the parser falls
 * back to positional guessing and can read the running balance column as the
 * transaction amount.
 */
function bootstrapOpeningBalance(rows: { toks: Tok[] }[]): number | null {
  const probe = rows.slice(0, 25);
  if (!probe.length) return null;
  let best: { opening: number; score: number; total: number } | null = null;

  for (let start = 0; start < 1; start++) {
    const toks = probe[start].toks;
    for (let j = toks.length - 1; j >= 1; j--) {
      const bal = signed(toks[j]);
      for (let i = j - 1; i >= 0; i--) {
        for (const amt of [toks[i].value, -toks[i].value]) {
          // Prefer the sign the statement itself printed (Cr / Dr / unmarked
          // debit) so a tie on chain length doesn't flip the first row.
          const markerFits =
            (toks[i].cr && amt > 0) || (toks[i].dr && amt < 0) || (!toks[i].cr && !toks[i].dr && amt < 0);
          const openingAtStart = bal - amt;
          // Walk back is not possible, so only score forward from this row.
          let prev = openingAtStart;
          let score = 0;
          for (let k = start; k < probe.length; k++) {
            const hit = reconcileRow(prev, probe[k].toks);
            if (hit) {
              prev = hit.balance;
              score++;
            } else {
              const carried = carriedBalance(prev, probe[k].toks);
              if (carried !== null) prev = carried;
            }
          }
          const total = score * 2 + (markerFits ? 1 : 0);
          if (!best || total > best.total) best = { opening: openingAtStart, score, total };
        }
      }
    }
    if (best && best.score >= 3) break;
  }

  return best && best.score >= 3 ? best.opening : null;
}

/**

 * Parse a statement that only exists as free text (PDF text layer or OCR).
 *
 * Pass 1 collects candidate transaction lines (date + at least one money
 * amount) and folds wrapped description lines into the previous row.
 * Pass 2 works out which printed column is the running balance and derives
 * each amount — and, crucially, its sign — from the balance movement. That is
 * far more reliable than reading layout, and it copes with statements that
 * print extra columns after the balance (e.g. FNB's accrued bank charges) and
 * with statements that never print a minus sign at all.
 */
export function parseTextStatement(text: string, fallbackYear?: number): ParsedBankRow[] {
  const period = detectStatementPeriod(text);
  const docYear = text.match(/\b(19|20)\d{2}\b/)?.[0];
  const baseYear =
    fallbackYear ??
    (period.start ? Number(period.start.slice(0, 4)) : undefined) ??
    (period.end ? Number(period.end.slice(0, 4)) : undefined) ??
    (docYear ? Number(docYear) : new Date().getFullYear());

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\u00a0/g, " ").replace(/\s{2,}/g, "  ").trim());

  /* ---------------- pass 1: candidate rows ---------------- */
  const raw: RawRow[] = [];
  let lastRowLine = -99;
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    if (!line) continue;
    if (SKIP_LINE.test(line)) continue;
    const dm = line.match(DATE_TOKEN);
    // The date must open the line (the statement's date column) — a date inside
    // a sentence ("On 29 May 2026, the Prime Rate changed…") is not a transaction.
    if (!dm || (dm.index ?? 99) > 1) {
      // Wrapped description: only the line immediately below a transaction row,
      // with real words (page footers/reference codes are all-caps or numeric).
      const last = raw[raw.length - 1];
      if (
        last &&
        li === lastRowLine + 1 &&
        !/\d[.,]\d{2}/.test(line) &&
        line.length <= 60 &&
        /[A-Za-z]{3}/.test(line) &&
        !/[:#]\s*\d/.test(line) && // page footers / reference codes
        !/^\d/.test(line)
      ) {
        last.description = `${last.description} ${line}`.replace(/\s{2,}/g, " ").slice(0, 160).trim();
        lastRowLine = li;
      }
      continue;
    }

    let rest = line.slice((dm.index ?? 0) + dm[1].length);
    // Some statements repeat a second (value / processed) date — drop it.
    const second = rest.match(DATE_TOKEN);
    // Only a token that *starts with a day number* can be a repeated value date —
    // "PAYMENT 1 000.00" must never be mistaken for one.
    if (second && (second.index ?? 99) <= 2 && /^\d/.test(second[1].trim()) && parseDate(second[1].trim())) {
      rest = rest.slice((second.index ?? 0) + second[1].length);
    }

    const toks = moneyTokens(rest);
    if (!toks.length) continue;

    const firstTok = (rest.match(MONEY) || [])[0];
    const cut = firstTok ? rest.indexOf(firstTok) : -1;
    const description =
      rest.slice(0, cut >= 0 ? cut : rest.length).replace(/\s{2,}/g, " ").trim() || "Bank transaction";

    raw.push({ dateRaw: dm[1].trim(), description, toks });
    lastRowLine = li;
  }


  if (!raw.length) return [];

  /* -------- dates: fill in missing years, respecting month roll-over -------- */
  // Statements print "02 May" with the year only in the header, and a period
  // may straddle a year end (Nov → Jan), so walk forward and bump the year
  // whenever the month goes backwards.
  let year = baseYear;
  let lastMonth = period.start ? Number(period.start.slice(5, 7)) : null;
  const dated: { txn_date: string; description: string; toks: Tok[] }[] = [];
  for (const r of raw) {
    let dateRaw = r.dateRaw;
    const yearless =
      /^\d{1,2}[\s-][A-Za-z]{3,9}$/.test(dateRaw) || /^[A-Za-z]{3,9}[\s-]\d{1,2},?$/.test(dateRaw);
    if (yearless) {
      const probe = parseDate(`${dateRaw.replace(/,$/, "")} ${year}`);
      const month = probe ? Number(probe.slice(5, 7)) : null;
      if (month !== null && lastMonth !== null && month < lastMonth - 6) year += 1; // Dec → Jan roll-over
      dateRaw = `${dateRaw.replace(/,$/, "")} ${year}`;
      if (month !== null) lastMonth = month;
    }
    const txn_date = parseDate(dateRaw);
    if (!txn_date) continue;
    if (!yearless) lastMonth = Number(txn_date.slice(5, 7));
    dated.push({ txn_date, description: r.description, toks: r.toks });
  }

  /* ---------------- pass 2: balance column + signs ---------------- */
  const out: ParsedBankRow[] = [];
  const seen = new Map<string, number>();
  let prevBalance: number | null = detectOpeningBalance(text);
  if (prevBalance === null) prevBalance = bootstrapOpeningBalance(dated);

  for (const r of dated) {
    let amount: number | null = null;
    let balance: number | null = null;

    if (prevBalance !== null) {
      const hit = reconcileRow(prevBalance, r.toks);
      if (hit) {
        amount = hit.amount;
        balance = hit.balance;
      } else {
        // A zero-movement row (e.g. a printed interest rate) still carries the balance.
        const carried = carriedBalance(prevBalance, r.toks);
        if (carried !== null) balance = carried;
      }
    }

    if (amount === null) {
      // No usable balance chain — fall back to the printed markers.
      const amtTok = r.toks.length >= 2 ? r.toks[r.toks.length - 2] : r.toks[0];
      if (r.toks.length >= 2) balance = signed(r.toks[r.toks.length - 1]);
      amount = amtTok.cr ? amtTok.value : amtTok.dr ? -amtTok.value : -amtTok.value;
      // Without any marker, an unsigned single column is ambiguous; assume a
      // debit only when the description doesn't say otherwise.
      if (!amtTok.cr && !amtTok.dr && /\b(credit|deposit|received|refund|interest)\b/i.test(r.description)) {
        amount = amtTok.value;
      }
    }


    if (balance !== null) prevBalance = balance;
    if (!Number.isFinite(amount) || amount === 0) continue;

    const base = {
      txn_date: r.txn_date,
      description:
        r.description === "Bank transaction" && amount < 0 ? "Bank charges" : r.description,
      amount: Number(amount.toFixed(2)),
    };
    const key = `${base.txn_date}|${norm(base.description)}|${base.amount.toFixed(2)}`;
    const occ = (seen.get(key) ?? -1) + 1;
    seen.set(key, occ);
    out.push({ ...base, reference: null, balance, fingerprint: makeFingerprint("", base, occ) });
  }

  return out.sort((a, b) => a.txn_date.localeCompare(b.txn_date));
}




/**
 * Money a member paid into the bank for something kept outside SquashHub
 * (e.g. court lights loaded on GoBook): recorded with the member's name for
 * reference only, never on the member's account.
 */
export function nameOnlyDescription(
  description: string,
  member: { name: string; member_number?: string | null } | null | undefined,
): string {
  const base = (description || "Bank transaction").trim();
  if (!member?.name) return base;
  const num = (member.member_number || "").trim();
  return `${base} — ${member.name}${num ? ` (${num})` : ""}`;
}

/** Reference-only lookup: never guess a name or change the member allocation. */
export function bankReceiptDescription(
  row: { description: string; reference?: string | null; amount: number },
  members: Array<{ id: string; name: string; member_number?: string | null }>,
  memberId: string | null,
  nameOnly = false,
): string {
  if (memberId) {
    return nameOnly
      ? nameOnlyDescription(row.description, members.find((m) => m.id === memberId))
      : row.description || "Bank transaction";
  }
  if (row.amount <= 0) return row.description || "Bank transaction";
  const text = `${row.description} ${row.reference || ""}`;
  const matches = members.filter((m) => {
    const number = (m.member_number || "").trim();
    return /^\d+$/.test(number) && new RegExp(`(^|\\D)${number}(\\D|$)`).test(text);
  });
  return nameOnlyDescription(row.description, matches.length === 1 ? matches[0] : null);
}

/** A money-in line that only mentions lights (not subs/fees as well). */
export function isLightsOnlyReceipt(row: { description: string; reference?: string | null; amount: number }): boolean {
  if (!(row.amount > 0)) return false;
  const text = `${row.description} ${row.reference || ""}`;
  return /(lights?|ligte?)/i.test(text) && !/(subs?\b|membership|ledegeld|fees?\b)/i.test(text);
}

/** Clearing a member reapplies the lights default without overriding a chosen account. */
export function accountAfterMemberRemoval(
  row: Parameters<typeof isLightsOnlyReceipt>[0],
  account: string,
  accountChosen: boolean,
): string {
  return !accountChosen && isLightsOnlyReceipt(row) ? "debtors" : account;
}

/** Which account and member a bank line's contra entry carries. */
export function bankContraPosting(input: {
  amount: number;
  memberId: string | null;
  nameOnly?: boolean;
  allocation: { account: string; custom_account_id: string | null };
}): { account: string; custom_account_id: string | null; club_member_id: string | null } {
  if (input.nameOnly) return { ...input.allocation, club_member_id: null };
  if (input.memberId && input.amount > 0) return { account: "debtors", custom_account_id: null, club_member_id: input.memberId };
  return { ...input.allocation, club_member_id: input.memberId };
}
