import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { fromExt } from "@/lib/supabase-ext";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

const SAME = "__same__";
const FIELDS = [
  { key: "family_spouse_category_id", label: "Spouse / partner" },
  { key: "family_child_category_id", label: "Child / dependent" },
  { key: "family_next_child_category_id", label: "Second child onwards" },
  { key: "family_other_category_id", label: "Other family member" },
] as const;
type FieldKey = (typeof FIELDS)[number]["key"];
type Row = Record<FieldKey, string | null>;

/** Per package: which membership type each kind of family member gets, and the club's choice of who pays. */
export function FamilyMemberFees({ clubId, categories, canChange, money }: {
  clubId: string; categories: any[]; canChange: boolean; money: (n: number) => string;
}) {
  const qc = useQueryClient();
  const packages = categories.filter((c) => c.family_role === "primary");
  const { data: savedMode } = useQuery({
    queryKey: ["family-billing-mode", clubId],
    enabled: !!clubId,
    queryFn: async () => {
      const { data, error } = await fromExt("clubs").select("family_billing_mode").eq("id", clubId).maybeSingle();
      if (error) throw error;
      return (data?.family_billing_mode as string) || "primary_pays";
    },
  });
  const [mode, setMode] = useState<string | null>(null);
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (dirty) return;
    setRows(Object.fromEntries(packages.map((p) => [p.id, Object.fromEntries(FIELDS.map((f) => [f.key, p[f.key] ?? null])) as Row])));
  }, [categories, dirty]); // eslint-disable-line react-hooks/exhaustive-deps

  if (packages.length === 0) return null;
  const effMode = mode ?? savedMode ?? "primary_pays";

  const save = async () => {
    setSaving(true);
    try {
      for (const p of packages) {
        const { error } = await fromExt("member_fee_categories").update(rows[p.id] as any).eq("id", p.id);
        if (error) throw error;
      }
      if (effMode !== savedMode) {
        const { error } = await (supabase as any).rpc("family_set_billing_mode", { _club_id: clubId, _mode: effMode });
        if (error) throw error;
      }
      toast.success("Family member fees saved");
      setDirty(false); setMode(null);
      qc.invalidateQueries({ queryKey: ["family-fee-categories", clubId] });
      qc.invalidateQueries({ queryKey: ["family-billing-mode", clubId] });
      qc.invalidateQueries({ queryKey: ["club-families", clubId] });
    } catch (e: any) {
      toast.error(e.message || "Could not save");
    } finally { setSaving(false); }
  };

  return (
    <div className="border-t pt-3 space-y-3" data-testid="family-member-fees">
      <div className="space-y-1 max-w-xl">
        <Label className="text-xs" htmlFor="family-who-pays">Who pays for family members</Label>
        <Select disabled={!canChange} value={effMode} onValueChange={(v) => { setMode(v); setDirty(true); }}>
          <SelectTrigger id="family-who-pays" className="h-9"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="primary_pays">Main member pays for everyone</SelectItem>
            <SelectItem value="each_invoiced">Each member is invoiced, main member may pay for all</SelectItem>
          </SelectContent>
        </Select>
        <p className="text-[11px] text-muted-foreground">
          {effMode === "each_invoiced"
            ? "Every family member gets his own invoice on his own account. The main member can see and pay those fees (fees only), in one payment for the whole family or only his own."
            : "The family members' fees are billed to the main member and show on his account only."}
        </p>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-medium">Membership type for each kind of family member</p>
        <p className="text-[11px] text-muted-foreground">Leave on “Additional Family Member fee” to use the fee chosen above. A member added to a family gets the type for his relationship.</p>
        {packages.map((p) => (
          <div key={p.id} className="rounded-md border p-2 space-y-2">
            <p className="text-xs font-medium">{p.name} — {money(p.annual_fee)}</p>
            <div className="grid gap-2 md:grid-cols-4">
              {FIELDS.map((f) => (
                <div key={f.key} className="space-y-1">
                  <Label className="text-[11px]" htmlFor={`${p.id}-${f.key}`}>{f.label}</Label>
                  <Select disabled={!canChange} value={rows[p.id]?.[f.key] ?? SAME}
                    onValueChange={(v) => { setDirty(true); setRows((r) => ({ ...r, [p.id]: { ...r[p.id], [f.key]: v === SAME ? null : v } })); }}>
                    <SelectTrigger id={`${p.id}-${f.key}`} className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={SAME}>{f.key === "family_next_child_category_id" ? "Same as first child" : "Additional Family Member fee"}</SelectItem>
                      {categories.filter((c) => c.id !== p.id && c.family_role !== "primary").map((c) => (
                        <SelectItem key={c.id} value={c.id}>{c.name} — {money(c.annual_fee)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="flex justify-end">
        <Button size="sm" onClick={save} disabled={!canChange || saving || !dirty}>Save family member fees</Button>
      </div>
    </div>
  );
}
