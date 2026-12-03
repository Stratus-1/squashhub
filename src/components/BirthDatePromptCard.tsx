import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Cake, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Info = { on_record: boolean; age: number | null; date_of_birth: string | null; can_store: boolean };

const laterKey = (memberId: string) => `sh.dob-prompt.later.${memberId}`;

/**
 * Asks a signed-in member for a missing date of birth on their home page. It sits in the
 * page (never a popup), can be put off with "Later" and returns at the next sign-in.
 */
export function BirthDatePromptCard({ clubMemberId }: { clubMemberId?: string | null }) {
  const qc = useQueryClient();
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [later, setLater] = useState(() => !!clubMemberId && sessionStorage.getItem(laterKey(clubMemberId)) === "1");

  const { data: info } = useQuery({
    queryKey: ["member-birth-date", clubMemberId],
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("member_birth_date_get", { p_member_id: clubMemberId });
      if (error) throw error;
      return data as Info;
    },
    enabled: !!clubMemberId && !later,
    retry: false,
  });

  // Only when nothing is known: no saved date, none readable from the ID number, and a place to save it.
  if (!clubMemberId || later || !info || info.on_record || info.age != null || !info.can_store) return null;

  const today = new Date().toISOString().slice(0, 10);
  const save = async () => {
    if (!value || value > today) { toast.error("Enter a valid date of birth"); return; }
    setSaving(true);
    const { error } = await (supabase as any).rpc("member_birth_date_set", { p_member_id: clubMemberId, p_dob: value, p_replace: false });
    setSaving(false);
    if (error) { toast.error(error.message || "Could not save your date of birth"); return; }
    toast.success("Date of birth saved");
    qc.invalidateQueries({ queryKey: ["member-birth-date", clubMemberId] });
    qc.invalidateQueries({ queryKey: ["club-fee-age-check"] });
    qc.invalidateQueries({ queryKey: ["club-fee-age-moves"] });
  };

  return (
    <div className="mt-3 rounded-md border border-primary/40 bg-primary/5 p-3" data-testid="birth-date-prompt">
      <div className="flex items-start gap-2">
        <Cake className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">Please add your date of birth</p>
          <p className="text-xs text-muted-foreground">Your club needs it for age-based fees and court rules. It stays private: others only see your age.</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Input type="date" aria-label="Date of birth" className="h-8 w-44" value={value} max={today} onChange={e => setValue(e.target.value)} />
            <Button size="sm" className="h-8" onClick={save} disabled={saving || !value}>{saving ? "Saving…" : "Save"}</Button>
            <Button size="sm" variant="ghost" className="h-8" onClick={() => { sessionStorage.setItem(laterKey(clubMemberId), "1"); setLater(true); }}>Later</Button>
          </div>
        </div>
        <button type="button" aria-label="Close" className="text-muted-foreground hover:text-foreground"
          onClick={() => { sessionStorage.setItem(laterKey(clubMemberId), "1"); setLater(true); }}>
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
