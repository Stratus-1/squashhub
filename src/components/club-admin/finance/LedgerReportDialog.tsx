import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { buildAccountLedgers, ledgerPeriodText, ledgerReport, type LedgerAccountMeta, type LedgerLine } from "@/lib/finance/ledger-report";
import { ReportDownloadMenu } from "./ReportDownloadMenu";
import { PeriodPicker, ALL_DATES, type Period } from "./PeriodPicker";

export interface LedgerReportRequest { account: string; period?: Period }

interface Props {
  request: LedgerReportRequest | null;
  onClose: () => void;
  entries: LedgerLine[];
  accounts: LedgerAccountMeta[];
  memberName: (id: string) => string;
  money: (n: number) => string;
  clubName?: string;
  currencyCode: string;
  fyEndMonth: number;
  loading?: boolean;
}

const CATEGORIES = ["Income", "Expense", "Asset", "Liability"];

/** Quick ledger report: the whole general ledger or one account, between two dates, with downloads. */
export function LedgerReportDialog({ request, onClose, entries, accounts, memberName, money, clubName, currencyCode, fyEndMonth, loading }: Props) {
  const [account, setAccount] = useState("all");
  const [period, setPeriod] = useState<Period>(ALL_DATES);
  useEffect(() => {
    if (request) { setAccount(request.account); setPeriod(request.period ?? ALL_DATES); }
  }, [request]);

  const single = account !== "all";
  const ledgers = useMemo(
    () => request ? buildAccountLedgers({ entries, accounts, accountKey: account, from: period.from, to: period.to, memberName }) : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [request, entries, accounts, account, period.from, period.to],
  );
  const build = () => ledgerReport({ ledgers, single, from: period.from, to: period.to, clubName, currencyCode });
  const one = single ? ledgers[0] : undefined;
  const totalDebit = ledgers.reduce((s, l) => s + l.debit, 0), totalCredit = ledgers.reduce((s, l) => s + l.credit, 0);
  const lineCount = ledgers.reduce((s, l) => s + l.lines.length, 0);
  const sorted = (cat: string) => accounts.filter(a => a.category === cat).sort((a, b) => a.label.localeCompare(b.label));
  const stat = (label: string, value: string) => (
    <div className="rounded-md border p-2"><p className="text-[10px] text-muted-foreground">{label}</p><p className="text-sm font-semibold tabular-nums">{value}</p></div>
  );

  return (
    <Dialog open={!!request} onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{single ? "Account report" : "General ledger report"}</DialogTitle>
          <DialogDescription>Choose an account and dates, then download as PDF, Excel or CSV.</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Select value={account} onValueChange={setAccount}>
              <SelectTrigger className="w-[260px] h-8 text-xs" aria-label="Account"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All accounts (whole general ledger)</SelectItem>
                {CATEGORIES.map(cat => sorted(cat).length > 0 && (
                  <SelectGroup key={cat}>
                    <SelectLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">{cat}</SelectLabel>
                    {sorted(cat).map(a => <SelectItem key={a.key} value={a.key}>{a.label}</SelectItem>)}
                  </SelectGroup>
                ))}
              </SelectContent>
            </Select>
            <div className="ml-auto"><ReportDownloadMenu build={build} money={money} disabled={loading || lineCount === 0 && !ledgers.some(l => l.opening !== 0)} /></div>
          </div>
          <PeriodPicker value={period} onChange={setPeriod} fyEndMonth={fyEndMonth} />
          <p className="text-[11px] text-muted-foreground">{ledgerPeriodText(period.from, period.to)} · {lineCount} {lineCount === 1 ? "entry" : "entries"}</p>

          {loading ? <p className="text-sm text-muted-foreground">Loading entries…</p> : one ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {stat("Opening balance", money(one.opening))}
                {stat("Debits", money(one.debit))}
                {stat("Credits", money(one.credit))}
                {stat("Closing balance", money(one.closing))}
              </div>
              <div className="overflow-x-auto border rounded-lg">
                <div className="min-w-[520px]">
                  <div className="grid grid-cols-[84px_1fr_84px_84px_92px] gap-1 px-3 py-2 bg-muted/60 border-b text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <span>Date</span><span>Description</span><span className="text-right">Debit</span><span className="text-right">Credit</span><span className="text-right">Balance</span>
                  </div>
                  <div className="divide-y max-h-[320px] overflow-y-auto">
                    {one.lines.length === 0 && <p className="px-3 py-3 text-xs text-muted-foreground">No entries on this account in this period.</p>}
                    {one.lines.map((l, i) => (
                      <div key={i} className="grid grid-cols-[84px_1fr_84px_84px_92px] gap-1 px-3 py-1.5 text-xs items-center">
                        <span className="text-muted-foreground">{format(new Date(`${l.date}T12:00:00`), "dd MMM yy")}</span>
                        <span className="min-w-0"><span className="block truncate">{l.description || "-"}</span>{l.member && <span className="block truncate text-[10px] text-muted-foreground">{l.member}</span>}</span>
                        <span className="text-right tabular-nums">{l.debit ? money(l.debit) : ""}</span>
                        <span className="text-right tabular-nums">{l.credit ? money(l.credit) : ""}</span>
                        <span className="text-right tabular-nums font-medium">{money(l.balance)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                {stat("Total debits", money(totalDebit))}
                {stat("Total credits", money(totalCredit))}
              </div>
              <div className="overflow-x-auto border rounded-lg">
                <div className="min-w-[520px]">
                  <div className="grid grid-cols-[1fr_92px_84px_84px_92px] gap-1 px-3 py-2 bg-muted/60 border-b text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <span>Account</span><span className="text-right">Opening</span><span className="text-right">Debit</span><span className="text-right">Credit</span><span className="text-right">Closing</span>
                  </div>
                  <div className="divide-y max-h-[320px] overflow-y-auto">
                    {ledgers.length === 0 && <p className="px-3 py-3 text-xs text-muted-foreground">No entries in this period.</p>}
                    {ledgers.map(l => (
                      <button type="button" key={l.key} onClick={() => setAccount(l.key)} title={`Open the ${l.label} report`}
                        className="grid w-full grid-cols-[1fr_92px_84px_84px_92px] gap-1 px-3 py-1.5 text-xs items-center text-left hover:bg-muted/50">
                        <span className="truncate font-medium text-primary underline-offset-2 hover:underline">{l.label}</span>
                        <span className="text-right tabular-nums">{money(l.opening)}</span>
                        <span className="text-right tabular-nums">{money(l.debit)}</span>
                        <span className="text-right tabular-nums">{money(l.credit)}</span>
                        <span className="text-right tabular-nums font-medium">{money(l.closing)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <p className="text-[10px] text-muted-foreground">Tap an account to see its entries. The download lists every entry of every account.</p>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
