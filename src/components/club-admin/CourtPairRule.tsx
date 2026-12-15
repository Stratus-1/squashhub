import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { fromExt } from "@/lib/supabase-ext";

/**
 * Per-court booking rule: two players who are both younger than the chosen age
 * (e.g. two juniors) may not book this court together. Enforced when the booking is saved.
 */
export function CourtPairRule({ court }: { clubId?: string; court: { id: number; name: string; blocked_pair_under_age?: number | null } }) {
  const qc = useQueryClient();
  const saved = court.blocked_pair_under_age ?? null;
  const [value, setValue] = useState(saved != null ? String(saved) : "");
  useEffect(() => { setValue(saved != null ? String(saved) : ""); }, [saved]);

  const save = async () => {
    const n = value.trim() === "" ? null : Math.round(Number(value));
    if (n !== null && (!Number.isFinite(n) || n < 1 || n > 119)) { toast.error("Enter an age between 1 and 119, or leave it blank"); return; }
    if (n === saved) return;
    const { error } = await fromExt("courts").update({ blocked_pair_under_age: n }).eq("id", court.id);
    if (error) { toast.error(error.message); return; }
    toast.success(`${court.name} booking rule saved`);
    qc.invalidateQueries({ queryKey: ["club-courts"] });
  };

  return (
    <tr className="border-t" data-testid={`court-pair-rule-${court.id}`}>
      <td className="whitespace-nowrap px-2 py-1 text-xs font-medium">{court.name}</td>
      <td className="px-2 py-1">
        <input type="number" min={1} max={119} inputMode="numeric" value={value} placeholder="No rule"
          aria-label={`${court.name}: two players both younger than this age may not book together`}
          onChange={e => setValue(e.target.value)} onBlur={save} onKeyDown={e => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          className="h-7 w-24 rounded-md border border-input bg-background px-1.5 text-xs text-foreground disabled:opacity-100" />
      </td>
    </tr>
  );
}

/** Booking rules: the per-court age rule for every bookable court of the club. */
export function CourtPairRulesList({ clubId }: { clubId: string }) {
  const { data: courts = [] } = useQuery({
    queryKey: ["club-courts", clubId],
    queryFn: async () => {
      const { data, error } = await fromExt("courts").select("*").eq("club_id", clubId).eq("is_external", false).order("name");
      if (error) throw error;
      return data as { id: number; name: string; blocked_pair_under_age?: number | null }[];
    },
    enabled: !!clubId,
  });
  if (!courts.length) return null;
  return (
    <div className="space-y-1" data-testid="court-pair-rules">
      <h4 className="text-center text-base font-extrabold uppercase tracking-wide">COURT-SPECIFIC RULES</h4>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full border-collapse text-xs" data-testid="court-pair-rules-table">
          <thead className="bg-muted/50">
            <tr>
              <th className="px-2 py-1.5 text-left align-bottom text-[11px] font-semibold leading-tight text-muted-foreground">Court</th>
              <th className="px-2 py-1.5 text-left align-bottom text-[11px] font-semibold leading-tight text-muted-foreground">No booking when both players are younger than</th>
            </tr>
          </thead>
          <tbody>{courts.map(c => <CourtPairRule key={c.id} court={c} />)}</tbody>
        </table>
      </div>
      <p className="text-[10px] text-muted-foreground">
        This rule uses age, not membership type. Blank = no rule. A younger player with an older partner can still book, whoever makes the booking.
      </p>
    </div>
  );
}
