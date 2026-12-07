import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { fromExt } from "@/lib/supabase-ext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { nextSeasonFeeChanges } from "@/lib/finance/fee-history";

export interface NextSeasonFeeRow {
  id: string;
  name: string;
  typeLabel: string;
  amount: number;
  source: "member_fee_categories" | "league_associations" | "national_body_fees";
}

interface Props {
  clubId: string;
  season: number;
  fees: NextSeasonFeeRow[];
  currencySymbol: string;
  money: (n: number) => string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}

const AMOUNT_COLUMN = { member_fee_categories: "annual_fee", league_associations: "fee_annual", national_body_fees: "fee_annual" } as const;
const keyOf = (f: NextSeasonFeeRow) => `${f.source}:${f.id}`;

/** One screen to type next year's amount beside every existing fee, instead of editing them one by one. */
export function NextSeasonFeesDialog({ clubId, season, fees, currencySymbol, money, open, onOpenChange }: Props) {
  const qc = useQueryClient();
  const [entered, setEntered] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (open) setEntered({}); }, [open]);

  const { changes, invalid } = useMemo(
    () => nextSeasonFeeChanges(fees.map((f) => ({ key: keyOf(f), current: f.amount, entered: entered[keyOf(f)] ?? "" }))),
    [fees, entered],
  );

  const save = async () => {
    if (invalid.length > 0 || changes.length === 0) return;
    setSaving(true);
    const failed: string[] = [];
    for (const c of changes) {
      const fee = fees.find((f) => keyOf(f) === c.key);
      if (!fee) continue;
      const { error } = await fromExt(fee.source)
        .update({ [AMOUNT_COLUMN[fee.source]]: c.amount, rate_season_year: season })
        .eq("id", fee.id)
        .eq("club_id", clubId);
      if (error) failed.push(`${fee.name}: ${error.message}`);
    }
    setSaving(false);
    ["fee-categories", "league-associations", "national-body-fees", "club-member-fee-payments", "club-members", "club-member-fees"]
      .forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    qc.invalidateQueries({ queryKey: ["club-fee-rate-history", clubId] });
    if (failed.length > 0) { toast.error(`Not saved — ${failed.join("; ")}`); return; }
    toast.success(`${season} fees saved (${changes.length} changed)`);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Enter {season} fees</DialogTitle>
          <DialogDescription>
            Type the new amount beside each fee. Leave a fee blank to keep its current amount.
            The {season - 1} amounts stay on record under the {season - 1} fee list.
          </DialogDescription>
        </DialogHeader>

        <div className="divide-y rounded-md border">
          <div className="grid grid-cols-[1fr_auto_7.5rem] gap-3 px-3 py-2 text-[11px] font-semibold uppercase text-muted-foreground">
            <span>Fee</span><span className="text-right">Now</span><span className="text-right">{season} ({currencySymbol})</span>
          </div>
          {fees.length === 0 && <p className="px-3 py-6 text-center text-sm text-muted-foreground">No fees to update yet.</p>}
          {fees.map((f) => {
            const k = keyOf(f);
            const bad = invalid.includes(k);
            return (
              <div key={k} className="grid grid-cols-[1fr_auto_7.5rem] items-center gap-3 px-3 py-1.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{f.name}</p>
                  <p className="text-[11px] text-muted-foreground">{f.typeLabel}</p>
                </div>
                <span className="text-right text-sm tabular-nums text-muted-foreground">{money(f.amount)}</span>
                <Input
                  inputMode="decimal"
                  aria-label={`${season} amount for ${f.name}`}
                  aria-invalid={bad}
                  className={`h-8 text-right tabular-nums ${bad ? "border-destructive" : ""}`}
                  placeholder={String(f.amount)}
                  value={entered[k] ?? ""}
                  onChange={(e) => setEntered((p) => ({ ...p, [k]: e.target.value }))}
                />
              </div>
            );
          })}
        </div>

        <p className="text-xs text-muted-foreground">
          The new amounts are used for billing as soon as you save, so do this once the club has finished charging {season - 1} fees.
          Fees already charged to members are not changed.
        </p>
        {invalid.length > 0 && <p className="text-xs text-destructive">Amounts must be numbers of zero or more.</p>}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving || invalid.length > 0 || changes.length === 0}>
            {saving ? "Saving…" : changes.length > 0 ? `Save ${changes.length} new ${changes.length === 1 ? "fee" : "fees"}` : `Save ${season} fees`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
