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
    <label className="flex items-center justify-between gap-2 text-[11px]" data-testid={`court-pair-rule-${court.id}`}>
      <span className="font-medium text-foreground">{court.name}</span>
      <span className="flex items-center gap-1 text-muted-foreground">
        younger than
        <input type="number" min={1} max={119} inputMode="numeric" value={value} placeholder="–"
          aria-label={`${court.name}: two players both younger than this age may not book together`}
          onChange={e => setValue(e.target.value)} onBlur={save} onKeyDown={e => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          className="h-6 w-12 rounded-md border border-input bg-background px-1 text-xs text-foreground" />
      </span>
    </label>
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
    <div className="space-y-1 border-t pt-2" data-testid="court-pair-rules">
      <p className="text-[11px] leading-tight">
        Court not for two young players together
        <span className="block text-[10px] text-muted-foreground">
          Per court: two players who are both younger than the age may not book it together. Blank = no rule. A younger player with an older partner can still book.
        </span>
      </p>
      {courts.map(c => <CourtPairRule key={c.id} court={c} />)}
    </div>
  );
}
