import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ChevronDown, ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { feeAgeIssue, feeAgeRuleText } from "@/lib/fee-age-rules";

type Row = {
  member_id: string;
  member_name: string | null;
  member_number: string | null;
  category_name: string;
  min_age: number | null;
  under_age: number | null;
  age: number | null;
};

/**
 * Committee-only warning: active members whose age does not fit the
 * qualifying age of their fee category (pensioner / scholar rates).
 * Renders nothing when there is nothing to review or the viewer may not see it.
 */
export function FeeAgeCheckPanel({ clubId, onOpenMember }: { clubId: string; onOpenMember?: (memberId: string) => void }) {
  const [open, setOpen] = useState(false);
  const { data: rows = [] } = useQuery({
    queryKey: ["club-fee-age-check", clubId],
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("club_fee_age_check", { p_club_id: clubId });
      if (error) return [] as Row[];
      return (data || []) as Row[];
    },
    enabled: !!clubId,
    staleTime: 60_000,
  });

  const { wrong, unknown } = useMemo(() => {
    const wrong: (Row & { issue: "too_young" | "too_old" })[] = [];
    const unknown: Row[] = [];
    for (const r of rows) {
      const issue = feeAgeIssue(r.age, { minAge: r.min_age, underAge: r.under_age });
      if (issue === "unknown_age") unknown.push(r);
      else if (issue) wrong.push({ ...r, issue });
    }
    return { wrong, unknown };
  }, [rows]);

  if (wrong.length === 0 && unknown.length === 0) return null;

  const line = (r: Row, text: string) => (
    <li key={r.member_id} className="flex flex-wrap items-baseline gap-x-2">
      {onOpenMember ? (
        <button type="button" className="font-medium underline underline-offset-2 text-left" onClick={() => onOpenMember(r.member_id)}>
          {r.member_name || "Member"}
        </button>
      ) : (
        <span className="font-medium">{r.member_name || "Member"}</span>
      )}
      {r.member_number && <span className="text-muted-foreground">#{r.member_number}</span>}
      <span>{text}</span>
    </li>
  );

  return (
    <div className="rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-xs" data-testid="fee-age-check">
      <button type="button" className="flex w-full items-center gap-2 text-left" onClick={() => setOpen(o => !o)} aria-expanded={open}>
        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
        <span className="flex-1 font-medium">
          Fee category age check:{" "}
          {wrong.length > 0 && `${wrong.length} member${wrong.length !== 1 ? "s" : ""} outside the qualifying age`}
          {wrong.length > 0 && unknown.length > 0 && " · "}
          {unknown.length > 0 && `${unknown.length} with no age on record`}
        </span>
        {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
      </button>
      {open && (
        <div className="mt-2 space-y-3">
          {wrong.length > 0 && (
            <div>
              <p className="mb-1 font-medium">Does not qualify for the fee category</p>
              <ul className="space-y-0.5">
                {wrong.map(r => line(r, `is ${r.age}, on "${r.category_name}" (must be ${feeAgeRuleText({ minAge: r.min_age, underAge: r.under_age })})`))}
              </ul>
            </div>
          )}
          {unknown.length > 0 && (
            <div>
              <p className="mb-1 font-medium">Age not on record, cannot be checked</p>
              <ul className="space-y-0.5">
                {unknown.map(r => line(r, `on "${r.category_name}" (must be ${feeAgeRuleText({ minAge: r.min_age, underAge: r.under_age })})`))}
              </ul>
            </div>
          )}
          <p className="text-muted-foreground">Qualifying ages are set per fee category under Fees. Nothing is changed automatically.</p>
        </div>
      )}
    </div>
  );
}
