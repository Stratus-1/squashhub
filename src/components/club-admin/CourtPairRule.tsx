import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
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
    <div className="text-[11px] text-muted-foreground space-y-0.5" data-testid={`court-pair-rule-${court.id}`}>
      <label className="flex flex-wrap items-center gap-1">
        Not for two players both younger than
        <input type="number" min={1} max={119} inputMode="numeric" value={value} placeholder="–"
          aria-label={`${court.name}: two players both younger than this age may not book together`}
          onChange={e => setValue(e.target.value)} onBlur={save} onKeyDown={e => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          className="h-6 w-12 rounded-md border border-input bg-background px-1 text-xs text-foreground" />
      </label>
      <p className="text-[10px]">Blank = no rule. A younger player with an older partner can still book.</p>
    </div>
  );
}
