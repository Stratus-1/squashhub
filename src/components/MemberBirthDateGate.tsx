import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { useMemberContext } from "@/contexts/MemberContext";
import { useClubCurrency } from "@/hooks/use-currency";
import { supabase } from "@/integrations/supabase/client";
import { BirthDateInput } from "@/components/BirthDateInput";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { dobFromSaId } from "@/lib/sa-id-dob";

export function needsBirthDate(info?: { on_record: boolean; can_store: boolean } | null) {
  return !!info && !info.on_record && info.can_store;
}

export function MemberBirthDateGate({ children }: { children: ReactNode }) {
  const { user, signOut } = useAuth();
  const { activeMember, isViewingAs, isLoading } = useMemberContext();
  const { code, symbol } = useClubCurrency();
  const memberId = user && !isViewingAs ? activeMember?.id : null;
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ["member-birth-date", memberId],
    enabled: !!memberId,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("member_birth_date_get", { p_member_id: memberId });
      if (error) throw error;
      return data as { on_record: boolean; can_store: boolean };
    },
  });
  if (!user || isViewingAs) return <>{children}</>;
  if (isLoading || (memberId && query.isPending)) return <p className="p-6 text-sm">Checking your details…</p>;
  if (!memberId) return <>{children}</>;
  // Only when it was never checked: a repeat that fails, on a bad connection, must not take away the page.
  if (query.isError && !query.data) return <div className="p-6 space-y-3"><p>Could not check your date of birth. Please try again.</p><div className="flex gap-2"><Button onClick={() => void query.refetch()}>Try again</Button><Button variant="outline" onClick={() => void signOut()}>Sign out</Button></div></div>;
  if (!needsBirthDate(query.data)) return <>{children}</>;
  return <BirthDateRequired key={memberId} memberId={memberId} name={activeMember?.name} allowId={code === "ZAR" && symbol === "R"} onSaved={async () => {
    await qc.invalidateQueries({ queryKey: ["member-birth-date", memberId] });
    void qc.invalidateQueries({ queryKey: ["club-fee-age-check"] });
    void qc.invalidateQueries({ queryKey: ["club-fee-age-moves"] });
  }} onSignOut={() => void signOut()} />;
}

function BirthDateRequired({ memberId, name, allowId, onSaved, onSignOut }: { memberId: string; name?: string | null; allowId: boolean; onSaved: () => Promise<void>; onSignOut: () => void }) {
  const [date, setDate] = useState("");
  const [prefix, setPrefix] = useState("");
  const [mode, setMode] = useState<"date" | "id">("date");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const value = mode === "id" && /^\d{6}$/.test(prefix) ? dobFromSaId(prefix) : mode === "date" ? date : null;
  const save = async () => {
    if (!value) { setError("Enter a valid date of birth or six-digit ID prefix."); return; }
    setSaving(true); setError("");
    try {
      const result = await (supabase as any).rpc("member_birth_date_set", { p_member_id: memberId, p_dob: value, p_replace: false });
      if (result.error) throw result.error;
      await onSaved();
    } catch (e: any) { setError(e.message || "Could not save your date of birth. Please try again."); }
    finally { setSaving(false); }
  };
  return <section className="mx-auto my-8 max-w-md rounded-lg border bg-card p-5 space-y-4" aria-label="Date of birth required">
    <h1 className="text-lg font-semibold">Please enter your date of birth</h1>
    <p className="text-sm">{name ? `${name}, please` : "Please"} complete this before continuing. Your club uses your age for fees and court rules. Your date of birth stays private; others only see your age.</p>
    {allowId && <div className="flex gap-2"><Button size="sm" variant={mode === "date" ? "default" : "outline"} disabled={saving} onClick={() => setMode("date")}>Date of birth</Button><Button size="sm" variant={mode === "id" ? "default" : "outline"} disabled={saving} onClick={() => setMode("id")}>First 6 digits of SA ID</Button></div>}
    {mode === "date" ? <BirthDateInput value={date} onChange={setDate} disabled={saving} /> : <div className="space-y-2"><label htmlFor="required-id-prefix" className="text-sm">First 6 digits of your SA ID (YYMMDD)</label><Input id="required-id-prefix" inputMode="numeric" maxLength={6} value={prefix} disabled={saving} onChange={e => setPrefix(e.target.value.replace(/\D/g, "").slice(0, 6))} /><p className="text-xs text-muted-foreground">Only your date of birth is saved, not your ID number.</p></div>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex gap-2"><Button disabled={saving || !value} onClick={() => void save()}>{saving ? "Saving…" : "Save and continue"}</Button><Button variant="outline" disabled={saving} onClick={onSignOut}>Sign out</Button></div>
  </section>;
}