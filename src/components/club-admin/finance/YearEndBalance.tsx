/**
 * Real bank / cash balance at the financial year-end: the note under the Bank and
 * Cash figures and the dialog where the Treasurer types the real balance in.
 * Records only — saving never posts to the ledger.
 */
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { toast } from "sonner";
import { fromExt, rpcExt } from "@/lib/supabase-ext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  carriedBalance, completedYearEnds, missingYearEnd, systemBalanceAt, yearEndChecks,
  type YearEndAccount, type YearEndBalance,
} from "@/lib/finance/year-end-balances";

const nice = (day: string) => format(new Date(`${day}T12:00:00`), "d MMM yyyy");

export function useYearEndBalances(clubId: string) {
  const { data = [] } = useQuery({
    queryKey: ["club-journal-entries", clubId, "year-end-balances"],
    queryFn: async () => {
      const { data, error } = await fromExt("club_year_end_balances")
        .select("account, year_end, actual_balance, note, actor_name, updated_at")
        .eq("club_id", clubId).order("year_end", { ascending: false }).order("account");
      if (error) throw error;
      return (data || []) as YearEndBalance[];
    },
    enabled: !!clubId,
  });
  return data;
}

type NoteProps = {
  account: YearEndAccount;
  entries: any[];
  saved: YearEndBalance[];
  fyEndMonth: number;
  money: (n: number) => string;
  canChange: boolean;
  onEnter: (account: YearEndAccount, yearEnd: string) => void;
};

/** Lines under the Bank / Cash figure: where it starts from, an old difference in red, and the prompt. */
export function YearEndBalanceNote({ account, entries, saved, fyEndMonth, money, canChange, onEnter }: NoteProps) {
  const { basis } = carriedBalance(entries, account, saved);
  const check = basis ? yearEndChecks(entries, account, saved).find((c) => c.yearEnd === basis.yearEnd) : undefined;
  const missing = missingYearEnd(entries, account, saved, fyEndMonth);
  const what = account === "cash" ? "cash counted" : "bank balance";
  return (
    <div className="mt-1 space-y-1" data-testid={`year-end-note-${account}`}>
      {basis && (
        <p className="text-[10px] text-muted-foreground">
          From the real {what} at {nice(basis.yearEnd)}: {money(basis.actual)}
          {canChange && (
            <button type="button" className="ml-1 underline" onClick={() => onEnter(account, basis.yearEnd)}>Change</button>
          )}
        </p>
      )}
      {check && !check.agrees && (
        <p className="text-[10px] font-semibold text-destructive">
          The books showed {money(check.system)} at {nice(check.yearEnd)} — {money(Math.abs(check.difference))} {check.difference > 0 ? "more" : "less"} than the real balance. Still to be reconciled; not carried into this year.
        </p>
      )}
      {missing && (
        canChange ? (
          <Button type="button" size="sm" variant="outline" className="h-auto whitespace-normal px-2 py-1 text-[10px]" onClick={() => onEnter(account, missing)}>
            Enter the real {what} at {nice(missing)}
          </Button>
        ) : (
          <p className="text-[10px] text-muted-foreground">The real {what} at {nice(missing)} has not been entered yet.</p>
        )
      )}
    </div>
  );
}

type DialogProps = {
  clubId: string;
  open: { account: YearEndAccount; yearEnd: string } | null;
  onClose: () => void;
  entries: any[];
  saved: YearEndBalance[];
  fyEndMonth: number;
  money: (n: number) => string;
};

export function YearEndBalanceDialog({ clubId, open, onClose, entries, saved, fyEndMonth, money }: DialogProps) {
  const queryClient = useQueryClient();
  const [yearEnd, setYearEnd] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const account = open?.account ?? "bank_current";
  const existing = saved.find((b) => b.account === account && b.year_end === yearEnd);

  useEffect(() => { if (open) setYearEnd(open.yearEnd); }, [open]);
  useEffect(() => {
    if (!open) return;
    setAmount(existing ? String(Number(existing.actual_balance)) : "");
    setNote(existing?.note || "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, yearEnd, existing?.actual_balance]);

  const choices = Array.from(new Set([...(open ? [open.yearEnd] : []), ...completedYearEnds(fyEndMonth)])).sort().reverse();
  const system = yearEnd ? systemBalanceAt(entries, account, yearEnd) : 0;
  const typed = amount.trim() === "" ? null : Number(amount.replace(",", "."));
  const valid = typed != null && Number.isFinite(typed);
  const diff = valid ? Math.round((system - (typed as number)) * 100) / 100 : 0;
  const what = account === "cash" ? "cash counted" : "bank balance";

  const save = async (balance: number | null) => {
    setBusy(true);
    try {
      const { error } = await rpcExt("admin_set_year_end_balance", {
        _club_id: clubId, _account: account, _year_end: yearEnd, _balance: balance, _note: note.trim() || null,
      });
      if (error) throw error;
      toast.success(balance == null ? "Year-end balance removed" : "Year-end balance saved");
      queryClient.invalidateQueries({ queryKey: ["club-journal-entries", clubId, "year-end-balances"] });
      onClose();
    } catch (e: any) {
      toast.error(e?.message || "Could not save the year-end balance");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Real {what} at year-end</DialogTitle>
          <DialogDescription>
            Type the balance exactly as the {account === "cash" ? "cash count" : "bank statement"} showed it on the last day of the financial year.
            The new year then runs from this figure. Nothing is posted and no transaction changes.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label>Financial year ended</Label>
            <Select value={yearEnd} onValueChange={setYearEnd}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {choices.map((d) => <SelectItem key={d} value={d}>{nice(d)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="year-end-amount">Real balance on that day</Label>
            <Input id="year-end-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" />
            <p className="text-[11px] text-muted-foreground">Use a minus sign for an overdrawn account.</p>
          </div>
          <div className="rounded-md border p-2 text-xs space-y-1">
            <div className="flex justify-between"><span>The books show on that day</span><span className="tabular-nums font-semibold">{money(system)}</span></div>
            {valid && (
              Math.abs(diff) < 0.005 ? (
                <p className="text-green-600 font-semibold">The books agree with the real balance.</p>
              ) : (
                <p className="text-destructive font-semibold">
                  The books are {money(Math.abs(diff))} {diff > 0 ? "more" : "less"} than the real balance. This stays shown in red at the year-end until the old year is corrected; it is not carried into the new year.
                </p>
              )
            )}
          </div>
          <div className="space-y-1">
            <Label htmlFor="year-end-note">Note (optional)</Label>
            <Textarea id="year-end-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Statement 12, closing balance" />
          </div>
          {existing?.actor_name && (
            <p className="text-[11px] text-muted-foreground">
              Last saved by {existing.actor_name}{existing.updated_at ? ` on ${format(new Date(existing.updated_at), "d MMM yyyy HH:mm")}` : ""}.
            </p>
          )}
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          {existing ? <Button type="button" variant="ghost" disabled={busy} onClick={() => save(null)}>Remove</Button> : <span />}
          <div className="flex gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
            <Button type="button" disabled={busy || !valid || !yearEnd} onClick={() => save(typed as number)}>Save balance</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
