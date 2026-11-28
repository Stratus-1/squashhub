import { useState, type ReactNode } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, Save } from "lucide-react";

type ContactContext = { external: boolean; needs_email: boolean; needs_phone: boolean };

/** Missing contacts only: never expose or replace the club's existing contacts. */
export function InviteContactDetails({ token, enabled, name, tournament, verify, verifyLabel, onSaved, children }: {
  token: string; enabled: boolean; name?: string | null; tournament?: string | null;
  verify: string; verifyLabel: string; onSaved: (phone: string) => Promise<void>; children: ReactNode;
}) {
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [check, setCheck] = useState(verify);
  const context = useQuery({
    queryKey: ["invite-contact-context", token], enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("tournament_invite_contact_context", { p_token: token });
      if (error) throw error;
      return data as unknown as ContactContext;
    },
  });
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("tournament_invite_save_contact", {
        p_token: token, p_verify: check.trim() || null,
        p_email: email.trim() || null, p_phone: phone.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      await onSaved(phone);
      await context.refetch();
    },
  });
  if (!enabled) return <>{children}</>;
  if (context.isPending) return <Loader2 className="w-5 h-5 animate-spin text-primary mx-auto" aria-label="Loading contact details" />;
  if (context.isError) return <div className="space-y-3"><p>Couldn't check your contact details.</p><Button onClick={() => context.refetch()}>Try again</Button></div>;
  if (!context.data?.external || (!context.data.needs_email && !context.data.needs_phone)) return <>{children}</>;
  return <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
    <div><h1 className="text-lg font-bold">{tournament}</h1><p className="text-sm font-semibold">{name}</p></div>
    <h2 className="text-base font-semibold">Your contact details</h2>
    {verifyLabel && <div className="space-y-1.5"><Label htmlFor="contact-verify">{verifyLabel}</Label><Input id="contact-verify" autoComplete="off" value={check} onChange={(event) => setCheck(event.target.value)} required /></div>}
    {context.data.needs_email && <div className="space-y-1.5"><Label htmlFor="entrant-email">Email address</Label><Input id="entrant-email" type="email" autoComplete="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} required /></div>}
    {context.data.needs_phone && <div className="space-y-1.5"><Label htmlFor="entrant-cell">Cellphone number</Label><Input id="entrant-cell" type="tel" autoComplete="tel" maxLength={24} value={phone} onChange={(event) => setPhone(event.target.value)} required /></div>}
    {save.isError && <p role="alert" className="text-sm text-destructive">{save.error.message}</p>}
    <Button type="submit" className="w-full" disabled={save.isPending}>{save.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}Save and continue</Button>
  </form>;
}