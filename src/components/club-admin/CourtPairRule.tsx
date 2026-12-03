import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { fromExt } from "@/lib/supabase-ext";
import { useFeeCategories } from "@/hooks/use-club";

/**
 * Per-court booking rule: fee categories that may not book this court together
 * (e.g. two juniors). Enforced when the booking is saved.
 */
export function CourtPairRule({ clubId, court }: { clubId: string; court: { id: number; name: string; blocked_pair_fee_category_ids?: string[] | null } }) {
  const qc = useQueryClient();
  const { data: categories = [] } = useFeeCategories(clubId);
  const choices = (categories as any[]).filter(c => c.active !== false && !c.visitor_pass_kind);
  const blocked = court.blocked_pair_fee_category_ids || [];
  const names = choices.filter(c => blocked.includes(c.id)).map(c => c.name);

  const toggle = async (id: string) => {
    const next = blocked.includes(id) ? blocked.filter(x => x !== id) : [...blocked, id];
    const { error } = await fromExt("courts").update({ blocked_pair_fee_category_ids: next }).eq("id", court.id);
    if (error) { toast.error(error.message); return; }
    toast.success(`${court.name} booking rule saved`);
    qc.invalidateQueries({ queryKey: ["club-courts"] });
  };

  if (choices.length === 0) return null;
  return (
    <details className="text-[11px]" data-testid={`court-pair-rule-${court.id}`}>
      <summary className="cursor-pointer text-muted-foreground">
        {names.length ? `Not for two ${names.join(" / ")} players together` : "Booking rule: none"}
      </summary>
      <div className="pt-1 space-y-1">
        <p className="text-[10px] text-muted-foreground">
          Tick the fee categories that may not book this court together. One of them with any other member can still book.
        </p>
        {choices.map(c => (
          <label key={c.id} className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={blocked.includes(c.id)} onChange={() => toggle(c.id)} />
            {c.name}
          </label>
        ))}
      </div>
    </details>
  );
}
