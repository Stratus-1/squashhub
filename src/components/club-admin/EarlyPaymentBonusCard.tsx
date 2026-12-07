import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useClubCurrency } from "@/hooks/use-currency";
import {
  earlyBonusAmount, useEarlyBonusCatchUp, useEarlyBonusList, useEarlyBonusSettings, useSaveEarlyBonus,
} from "@/hooks/use-early-payment-bonus";

const fail = (e: unknown) => toast.error(e instanceof Error ? e.message : "Could not save the early payment bonus");
const day = (iso: string) => new Date(iso).toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric" });

/** Fees: optional bonus on the member account when the annual fee is paid in full by a chosen date. */
export function EarlyPaymentBonusCard({ clubId }: { clubId: string }) {
  const { data, isLoading, error } = useEarlyBonusSettings(clubId);
  const save = useSaveEarlyBonus(clubId);
  const catchUp = useEarlyBonusCatchUp(clubId);
  const { format } = useClubCurrency();
  const [enabled, setEnabled] = useState(false);
  const [percent, setPercent] = useState("10");
  const [payBy, setPayBy] = useState("");
  const [season, setSeason] = useState("");
  const [showList, setShowList] = useState(false);
  useEffect(() => {
    if (!data) return;
    setEnabled(data.enabled);
    setPercent(String(data.percent));
    setPayBy(data.pay_by ?? "");
    setSeason(data.season_year ? String(data.season_year) : "");
  }, [data]);
  const list = useEarlyBonusList(clubId, data?.season_year ?? null, showList);
  if (isLoading || error || !data) return null;
  const canEdit = data.can_edit;
  const pct = Number(percent);
  const dirty = enabled !== data.enabled || pct !== data.percent || (payBy || null) !== data.pay_by
    || (season ? Number(season) : null) !== data.season_year;
  const onSave = () => {
    if (!(pct > 0 && pct <= 50)) return void toast.error("Choose a bonus percentage between 0 and 50");
    if (enabled && !payBy) return void toast.error("Choose the pay-by date first");
    save.mutateAsync({ enabled, percent: pct, pay_by: payBy || null, season_year: season ? Number(season) : null })
      .then(() => toast.success(enabled ? "Early payment bonus is on" : "Early payment bonus is off")).catch(fail);
  };
  return (
    <Card className="p-4 space-y-3" aria-label="Early payment bonus">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h4 className="text-sm font-semibold">Early payment bonus</h4>
          <p className="text-xs text-muted-foreground">
            Members who pay their annual membership fee in full by the date get a percentage of it back as credit on their
            member account. The club carries it as an expense; no money leaves the bank. League and national levies do not count.
          </p>
        </div>
        <Switch aria-label="Early payment bonus" checked={enabled} disabled={!canEdit || save.isPending} onCheckedChange={setEnabled} />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="space-y-1">
          <Label htmlFor="epb-percent" className="text-xs">Bonus (%)</Label>
          <Input id="epb-percent" type="number" min={0.5} max={50} step={0.5} value={percent} disabled={!canEdit} onChange={(e) => setPercent(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="epb-payby" className="text-xs">Pay in full by</Label>
          <Input id="epb-payby" type="date" value={payBy} disabled={!canEdit}
            onChange={(e) => { setPayBy(e.target.value); if (e.target.value) setSeason(e.target.value.slice(0, 4)); }} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="epb-season" className="text-xs">For fee year</Label>
          <Input id="epb-season" type="number" min={2020} max={2100} value={season} disabled={!canEdit} onChange={(e) => setSeason(e.target.value)} />
        </div>
      </div>
      {pct > 0 && (
        <p className="text-xs text-muted-foreground">
          Example: a fee of {format(1000)} paid in time gives {format(earlyBonusAmount(1000, pct))} on the member account.
        </p>
      )}
      {!canEdit && <p className="text-xs text-muted-foreground">Only the Treasurer or a finance administrator can change this.</p>}
      <div className="flex flex-wrap items-center gap-2">
        {canEdit && <Button type="button" size="sm" disabled={!dirty || save.isPending} onClick={onSave}>Save</Button>}
        <Button type="button" size="sm" variant="outline" onClick={() => setShowList((v) => !v)}>
          {showList ? "Hide" : "Show"} bonuses given{data.season_year ? ` for ${data.season_year}` : ""} ({data.given}, {format(data.total)})
        </Button>
        {canEdit && data.enabled && !dirty && data.waiting > 0 && (
          <Button type="button" size="sm" variant="outline" disabled={catchUp.isPending}
            onClick={() => catchUp.mutateAsync().then((n) => toast.success(`Bonus given to ${n} member${n === 1 ? "" : "s"}`)).catch(fail)}>
            Give bonus to {data.waiting} member{data.waiting === 1 ? "" : "s"} who already paid in time
          </Button>
        )}
      </div>
      {showList && (
        list.isLoading ? <p className="text-xs text-muted-foreground">Loading…</p>
        : list.error ? <p className="text-xs text-destructive">Could not load the bonuses.</p>
        : (list.data ?? []).length === 0 ? <p className="text-xs text-muted-foreground">No early payment bonus given yet.</p>
        : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead><tr className="text-left text-muted-foreground"><th className="py-1 pr-2">Member</th><th className="py-1 pr-2">Fee</th><th className="py-1 pr-2 text-right">Fee amount</th><th className="py-1 pr-2 text-right">Bonus</th><th className="py-1">Given</th></tr></thead>
              <tbody>
                {(list.data ?? []).map((r) => (
                  <tr key={r.id} className="border-t border-border">
                    <td className="py-1 pr-2">{r.member_name}</td>
                    <td className="py-1 pr-2">{r.fee_label}</td>
                    <td className="py-1 pr-2 text-right tabular-nums">{format(r.fee_amount)}</td>
                    <td className="py-1 pr-2 text-right tabular-nums">{format(r.amount)}</td>
                    <td className="py-1">{day(r.granted_at)}{r.reversed_at ? ` · taken back ${day(r.reversed_at)}` : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}
    </Card>
  );
}
