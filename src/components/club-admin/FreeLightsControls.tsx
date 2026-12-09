import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { useClubCurrency } from "@/hooks/use-currency";
import {
  freeLightsReason, useFreeLightsClub, useFreeLightsMember, useFreeLightsUsage,
  useFreeLightsCanManage, useSaveFreeLightsClub, useSaveFreeLightsMember, useFreeLightsView, useFreeLightsSuperAdmin,
} from "@/hooks/use-free-lights";

export const FREE_LIGHTS_PERMISSION_HINT = 'Only people with the "Free court lights" permission can change this. The Chairman gives it under Permissions.';

export const FREE_LIGHTS_DORMANT_NOTE = "Not in use at this club yet: SquashHub does not charge a light fee here. Only a Super Admin sees this; what you set starts working once the club has a light fee.";

const fail = (e: unknown) => toast.error(e instanceof Error ? e.message : "Could not save free court lights");

/** Tick on the office bearers screen. Hidden where SquashHub does not charge light fees. */
export function FreeLightsOfficeTick({ clubId }: { clubId: string }) {
  const { data } = useFreeLightsClub(clubId);
  const save = useSaveFreeLightsClub(clubId);
  const canManage = useFreeLightsCanManage(clubId).data === true;
  const view = useFreeLightsView(clubId);
  if (!data || !view.show) return null;
  return (
    <div className="flex items-start gap-2 rounded-md border border-border p-2">
      <Checkbox id="free-lights-office" checked={data.office_bearers} disabled={!canManage || save.isPending}
        onCheckedChange={(c) => save.mutateAsync({ office_bearers: c === true }).then(() => toast.success(c === true ? "Office bearers play with free lights" : "Office bearers pay light fees")).catch(fail)} />
      <div>
        <Label htmlFor="free-lights-office" className="text-sm">Office bearers: free court lights</Label>
        <p className="text-xs text-muted-foreground">Current office bearers play without paying light fees. The club carries the fee and each use is recorded.</p>
        {!canManage && <p className="text-xs text-muted-foreground">{FREE_LIGHTS_PERMISSION_HINT}</p>}
        {view.dormant && <p className="text-xs text-muted-foreground">{FREE_LIGHTS_DORMANT_NOTE}</p>}
      </div>
    </div>
  );
}

/** Club choices shown with the light fee: shared games, office bearers and how much was used. */
export function FreeLightsSettings({ clubId }: { clubId: string }) {
  const { data } = useFreeLightsClub(clubId);
  const save = useSaveFreeLightsClub(clubId);
  const { format } = useClubCurrency();
  const year = new Date().getFullYear();
  const [showUse, setShowUse] = useState(false);
  const canManage = useFreeLightsCanManage(clubId).data === true;
  const usage = useFreeLightsUsage(clubId, `${year}-01-01`, `${year}-12-31`, showUse && canManage && !!data?.applies);
  const view = useFreeLightsView(clubId);
  if (!data || !view.show) return null;
  const pick = (mode: "own_share" | "whole_game") =>
    save.mutateAsync({ shared_mode: mode }).then(() => toast.success("Saved. Applies to games played from now on.")).catch(fail);
  return (
    <section className="space-y-2 rounded-lg border border-border p-3" aria-label="Free court lights">
      <h4 className="text-sm font-semibold">Free court lights</h4>
      <p className="text-xs text-muted-foreground">
        Choose who plays for free under Fees (the "Free lights" column) and on each member's record. The light fee is still
        recorded for every game and then carried by the club, so you can see how often it is used.
      </p>
      <FreeLightsOfficeTick clubId={clubId} />
      <fieldset className="space-y-1" disabled={!canManage || save.isPending}>
        <legend className="text-xs font-medium">When a free member shares a game with a paying member</legend>
        {([
          ["own_share", "Each player on his own share", "The club carries only what the free member would have paid."],
          ["whole_game", "Whole game free", "If either player qualifies, the club carries the full light fee."],
        ] as const).map(([value, label, help]) => (
          <label key={value} className="flex items-start gap-2 text-sm cursor-pointer">
            <input type="radio" name={`free-lights-shared-${clubId}`} className="mt-1" checked={data.shared_mode === value} onChange={() => pick(value)} />
            <span>{label}<span className="block text-xs text-muted-foreground">{help}</span></span>
          </label>
        ))}
      </fieldset>
      {canManage && (
        <Button type="button" size="sm" variant="outline" onClick={() => setShowUse((v) => !v)}>
          {showUse ? "Hide" : "Show"} free lights used in {year}
        </Button>
      )}
      {showUse && (
        usage.isLoading ? <p className="text-xs text-muted-foreground">Loading…</p>
        : usage.error ? <p className="text-xs text-destructive">Could not load free lights used.</p>
        : (usage.data ?? []).length === 0 ? <p className="text-xs text-muted-foreground">No free lights used yet this year.</p>
        : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead><tr className="text-left text-muted-foreground"><th className="py-1 pr-2">Member</th><th className="py-1 pr-2 text-right">Games</th><th className="py-1 pr-2 text-right">Minutes</th><th className="py-1 text-right">Carried by club</th></tr></thead>
              <tbody>
                {(usage.data ?? []).map((r) => (
                  <tr key={r.club_member_id} className="border-t border-border">
                    <td className="py-1 pr-2">{r.member_name}</td>
                    <td className="py-1 pr-2 text-right tabular-nums">{r.sessions}</td>
                    <td className="py-1 pr-2 text-right tabular-nums">{Math.round(r.minutes)}</td>
                    <td className="py-1 text-right tabular-nums">{format(r.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}
    </section>
  );
}

/** "Court lighting for free" on a member's record, with the admin override either way. */
export function MemberFreeLightsControl({ memberId }: { memberId: string }) {
  const { data, isLoading, error } = useFreeLightsMember(memberId);
  const save = useSaveFreeLightsMember(memberId);
  const superAdmin = useFreeLightsSuperAdmin();
  if (isLoading || error || !data || !(data.applies || superAdmin)) return null;
  const set = (v: boolean | null) => save.mutateAsync(v).then(() => toast.success("Free court lights saved")).catch(fail);
  return (
    <section className="space-y-2 border-b border-border py-3" aria-label="Court lighting for free">
      <div className="flex items-start gap-2">
        <Checkbox id={`free-lights-${memberId}`} checked={data.applies ? data.effective : (data.override ?? (data.by_category || data.by_office))} disabled={!data.can_edit || save.isPending}
          onCheckedChange={(c) => set(c === true)} />
        <div>
          <Label htmlFor={`free-lights-${memberId}`} className="text-sm font-semibold">Court lighting for free</Label>
          <p className="text-xs text-muted-foreground">{freeLightsReason(data)}</p>
          {!data.can_edit && <p className="text-xs text-muted-foreground">{FREE_LIGHTS_PERMISSION_HINT}</p>}
          {!data.applies && <p className="text-xs text-muted-foreground">{FREE_LIGHTS_DORMANT_NOTE}</p>}
        </div>
      </div>
      {data.can_edit && data.override !== null && (
        <Button type="button" size="sm" variant="outline" disabled={save.isPending} onClick={() => set(null)}>Follow the club rule again</Button>
      )}
    </section>
  );
}
