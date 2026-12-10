import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useClubCurrency } from "@/hooks/use-currency";
import {
  freeLightsReason, useFreeLightsClub, useFreeLightsMember, useFreeLightsUsage,
  useSaveFreeLightsLimit, useFreeLightsCanManage, useSaveFreeLightsClub, useSaveFreeLightsMember, useFreeLightsView, useFreeLightsSuperAdmin,
} from "@/hooks/use-free-lights";

export const FREE_LIGHTS_PERMISSION_HINT = 'Only people with the "Free court lights" permission can change this. The Chairman gives it under Permissions.';

export const FREE_LIGHTS_DORMANT_NOTE = "Not in use at this club yet: SquashHub does not charge a light fee here. Only a Super Admin sees this; what you set starts working once the club has a light fee.";

const fail = (e: unknown) => toast.error(e instanceof Error ? e.message : "Could not save free court lights");

/** Pointer on the office bearers screen: free lights are decided under Fees only. */
export function FreeLightsFeesNote({ clubId }: { clubId: string }) {
  const view = useFreeLightsView(clubId);
  if (!view.show) return null;
  return (
    <div className="rounded-md border border-border p-2">
      <p className="text-sm font-medium">Free court lights for committee members</p>
      <p className="text-xs text-muted-foreground">
        Set under Fees: give committee members the Club Committee membership type and switch on its "Free lights". One member can also be set on his own member record.
      </p>
      {view.dormant && <p className="text-xs text-muted-foreground">{FREE_LIGHTS_DORMANT_NOTE}</p>}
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
        Who plays for free is chosen only under Fees (the "Free lights" column), with single exceptions on a member's own record. The light fee is still
        recorded for every game and then carried by the club, so you can see how often it is used.
      </p>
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
  const limitSave = useSaveFreeLightsLimit(memberId);
  const { format } = useClubCurrency();
  const [editingLimit, setEditingLimit] = useState(false);
  const [limitInput, setLimitInput] = useState("");
  const saveLimit = async () => {
    const value = limitInput.trim() === "" ? null : Number(limitInput.replace(",", "."));
    if (value !== null && (!Number.isFinite(value) || value < 0)) { toast.error("Enter zero or a positive amount, or leave blank for unlimited."); return; }
    try { await limitSave.mutateAsync(value); setEditingLimit(false); toast.success("Yearly free-light limit saved"); } catch (e) { fail(e); }
  };
  if (isLoading || error || !data || !(data.applies || superAdmin)) return null;
  const set = (v: boolean | null) => save.mutateAsync(v).then(() => toast.success("Free court lights saved")).catch(fail);
  return (
    <section className="space-y-2 border-b border-border py-3" aria-label="Court lighting for free">
      <div className="flex items-start gap-2">
        <Checkbox id={`free-lights-${memberId}`} checked={data.override ?? (data.by_category || data.by_office)} disabled={!data.can_edit || save.isPending}
          onCheckedChange={(c) => set(c === true)} />
        <div>
          <Label htmlFor={`free-lights-${memberId}`} className="text-sm font-semibold">Court lighting for free</Label>
          <p className="text-xs text-muted-foreground">{freeLightsReason(data)}</p>
          {!data.can_edit && <p className="text-xs text-muted-foreground">{FREE_LIGHTS_PERMISSION_HINT}</p>}
          {!data.applies && <p className="text-xs text-muted-foreground">{FREE_LIGHTS_DORMANT_NOTE}</p>}
        </div>
      </div>
      {(data.override ?? data.by_category) && (
        <div className="space-y-2">
          <Label htmlFor={`free-light-limit-${memberId}`}>Yearly free-light limit</Label>
          {editingLimit ? <>
            <Input id={`free-light-limit-${memberId}`} inputMode="decimal" value={limitInput} onChange={(e) => setLimitInput(e.target.value)} placeholder="Unlimited" disabled={limitSave.isPending} />
            <div className="flex gap-2"><Button type="button" size="sm" disabled={limitSave.isPending} onClick={saveLimit}>Save limit</Button><Button type="button" variant="outline" size="sm" disabled={limitSave.isPending} onClick={() => setEditingLimit(false)}>Cancel</Button></div>
          </> : <div className="flex items-center gap-2"><span className="text-sm">{data.yearly_limit == null ? "Unlimited" : format(Number(data.yearly_limit))}</span>{data.can_edit && <Button type="button" size="sm" variant="outline" onClick={() => { setLimitInput(data.yearly_limit == null ? "" : String(data.yearly_limit)); setEditingLimit(true); }}>Edit limit</Button>}</div>}
          <p className="text-xs text-muted-foreground">Leave blank for unlimited. Resets on 1 January. Used this year: {format(Number(data.used ?? 0))}{data.remaining != null ? `; remaining: ${format(Number(data.remaining))}` : ""}.</p>
          <p className="text-xs text-muted-foreground">Once used up, normal light charges and booking-balance rules apply. A limit does not add money to the member account.</p>
        </div>
      )}
      {data.can_edit && data.override !== null && (
        <Button type="button" size="sm" variant="outline" disabled={save.isPending} onClick={() => set(null)}>Follow the club rule again</Button>
      )}
    </section>
  );
}

/** Member-visible, read-only entitlement; uses the same server usage as settlement. */
export function MemberFreeLightsNotice({ memberId }: { memberId: string }) {
  const { data, isLoading, error } = useFreeLightsMember(memberId);
  const { format } = useClubCurrency();
  if (isLoading) return <p className="mt-2 text-xs text-muted-foreground">Loading free-light allowance…</p>;
  if (error) return <p className="mt-2 text-xs text-muted-foreground">Could not load your free-light allowance.</p>;
  if (!data?.applies || !(data.override ?? data.by_category)) return null;
  return <section aria-label="Your free lights" className="mt-3 rounded-md border border-border p-3 text-sm space-y-1">
    <p className="font-semibold">{data.yearly_limit == null ? "You have unlimited free court lights." : `You have free court lights up to ${format(Number(data.yearly_limit))} in ${data.year}.`}</p>
    <p>Used this year: {format(Number(data.used ?? 0))}{data.remaining != null ? ` · Remaining: ${format(Number(data.remaining))}` : ""}</p>
    <p className="text-xs text-muted-foreground">{data.effective ? "You can book with a zero or negative account balance while your free lights apply. Other booking rules still apply." : "Your free-light allowance is used up. Normal light charges and booking-balance rules now apply."}</p>
    {data.yearly_limit != null && <p className="text-xs text-muted-foreground">Resets on 1 January. Any usage above the remaining allowance is charged normally.</p>}
  </section>;
}
