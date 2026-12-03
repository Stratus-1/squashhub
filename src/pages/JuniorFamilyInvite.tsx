/**
 * /junior-family/:token — private family link from a junior association.
 * The parent checks each child's details, chooses the club and gives consent without logging in;
 * afterwards they may add the registered players to their own login (FamilyLoginCard).
 * Database RPCs `junior_family_invite_view` / `_register` / `_missing_club` are the authority.
 */
import { useEffect, useState } from "react";
import { BirthDateInput } from "@/components/BirthDateInput";
import { useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, Loader2, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SEO } from "@/components/SEO";
import { FamilyLoginCard } from "@/components/juniors/FamilyLoginCard";
import { childProblem, familyProblem, type FamilyDetails, type ChildDraft } from "@/lib/juniors/family-invite";

const db = supabase as any;
type Child = {
  id: string; name: string; gender: "male" | "female" | null; date_of_birth: string | null; stated_age_group: string | null;
  status: "pending" | "club_missing" | "registered"; club_name: string | null; missing_club_name: string | null;
  existing_club_id?: string | null; existing_club_name?: string | null;
  login_state?: "none" | "parent" | "own_pending" | "own"; own_login_email?: string | null;
};
type View = {
  found: boolean; expired?: boolean; org_name?: string; parent_name?: string | null; parent_phone?: string | null;
  parent_email?: string | null; login_linked?: boolean; login_mine?: boolean; children?: Child[]; clubs?: { id: string; name: string }[];
};
const NOT_LISTED = "__not_listed__";
const selectCls = "flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm";

function ChildCard({ token, child, clubs, family, orgName }: {
  token: string; child: Child; clubs: { id: string; name: string }[]; family: FamilyDetails; orgName: string;
}) {
  const qc = useQueryClient();
  const [d, setD] = useState<ChildDraft>({ name: child.name, gender: child.gender ?? "", dob: child.date_of_birth ?? "", clubId: child.existing_club_id ?? "" });
  const [missing, setMissing] = useState({ name: "", town: "" });
  const notListed = d.clubId === NOT_LISTED;
  const refresh = () => qc.invalidateQueries({ queryKey: ["junior-family", token] });

  const register = useMutation({
    mutationFn: async () => {
      const { error } = await db.rpc("junior_family_invite_register", {
        p_token: token, p_child: child.id, p_club_id: d.clubId, p_name: d.name.trim(), p_gender: d.gender, p_dob: d.dob,
        p_parent_name: family.parentName.trim(), p_parent_phone: family.parentPhone.trim(), p_parent_email: family.parentEmail.trim(),
        p_address: family.address.trim(), p_consent: family.consent, p_signed_name: family.parentName.trim(),
      });
      if (error) throw error;
    },
    onSuccess: refresh,
  });
  const sendMissing = useMutation({
    mutationFn: async () => {
      const { error } = await db.rpc("junior_family_invite_missing_club", {
        p_token: token, p_child: child.id, p_club_name: missing.name.trim(), p_town: missing.town.trim(),
      });
      if (error) throw error;
    },
    onSuccess: refresh,
  });

  if (child.status === "registered") return (
    <div className="flex items-start gap-2 rounded-md border p-3 text-sm">
      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
      <span><span className="font-medium">{child.name}</span> is registered at {child.club_name || "the club"}.</span>
    </div>
  );

  const problem = childProblem(d) || familyProblem(family, d.dob);
  const err = (register.error || sendMissing.error) as any;
  return (
    <div className="space-y-3 rounded-md border p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">{child.name}</p>
      </div>
      {child.status === "club_missing" && (
        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          You asked {orgName} to add {child.missing_club_name}. Once it is on the list, choose it here to finish.
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor={`n-${child.id}`} className="text-xs">Player's first name and surname</Label>
          <Input id={`n-${child.id}`} value={d.name} disabled={!!child.existing_club_id} onChange={(e) => setD({ ...d, name: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`g-${child.id}`} className="text-xs">Boy or girl</Label>
          <select id={`g-${child.id}`} className={selectCls} value={d.gender} onChange={(e) => setD({ ...d, gender: e.target.value as ChildDraft["gender"] })}>
            <option value="">Choose…</option><option value="male">Boy</option><option value="female">Girl</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`b-${child.id}`} className="text-xs">Date of birth</Label>
          <BirthDateInput id={`b-${child.id}`} value={d.dob} onChange={(v) => setD({ ...d, dob: v })} />
        </div>
        <p className="text-xs text-muted-foreground sm:col-span-2">The age group the player enters is worked out from the date of birth, so please make sure it is correct.</p>
        {child.existing_club_id ? (
          <p className="text-xs text-muted-foreground sm:col-span-2">
            Club or school: <span className="font-medium text-foreground">{child.existing_club_name}</span>. The player is already on this club's list, so the details you confirm here are added to that record.
          </p>
        ) : (
        <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor={`c-${child.id}`} className="text-xs">Club or school the player belongs to</Label>
            <select id={`c-${child.id}`} className={selectCls} value={d.clubId} onChange={(e) => setD({ ...d, clubId: e.target.value })}>
              <option value="">Choose…</option>
              {clubs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              {child.status === "pending" && <option value={NOT_LISTED}>My club or school is not on the list</option>}
            </select>
          </div>
        )}
      </div>
      {notListed ? (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`mn-${child.id}`} className="text-xs">Club or school name</Label>
              <Input id={`mn-${child.id}`} value={missing.name} onChange={(e) => setMissing({ ...missing, name: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`mt-${child.id}`} className="text-xs">Town</Label>
              <Input id={`mt-${child.id}`} value={missing.town} onChange={(e) => setMissing({ ...missing, town: e.target.value })} />
            </div>
          </div>
          <Button className="w-full" variant="outline" disabled={missing.name.trim().length < 3 || sendMissing.isPending} onClick={() => sendMissing.mutate()}>
            {sendMissing.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Ask {orgName} to add it
          </Button>
        </div>
      ) : (
        <>
          {problem && d.clubId && <p className="text-xs text-muted-foreground">{problem}</p>}
          <Button className="w-full" disabled={!!problem || register.isPending} onClick={() => register.mutate()}>
            {register.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{child.existing_club_id ? "Confirm" : "Register"} {d.name.trim().split(" ")[0] || "player"}
          </Button>
        </>
      )}
      {err && <p className="rounded border border-destructive/50 bg-destructive/10 p-2 text-xs">{err.message || "Something went wrong. Please try again."}</p>}
    </div>
  );
}

export default function JuniorFamilyInvite() {
  const { token = "" } = useParams<{ token: string }>();
  const valid = /^[0-9a-f]{48}$/.test(token);
  const [family, setFamily] = useState<FamilyDetails>({ parentName: "", parentPhone: "", parentEmail: "", address: "", consent: false });
  const [filled, setFilled] = useState(false);

  const view = useQuery({
    queryKey: ["junior-family", token], enabled: valid, retry: false,
    queryFn: async () => {
      const { data, error } = await db.rpc("junior_family_invite_view", { p_token: token });
      if (error) throw error;
      return (data ?? { found: false }) as View;
    },
  });
  const v = view.data;
  useEffect(() => {
    if (!v?.found || v.expired || filled) return;
    setFamily((f) => ({ ...f, parentName: v.parent_name ?? "", parentPhone: v.parent_phone ?? "", parentEmail: v.parent_email ?? "" }));
    setFilled(true);
  }, [v, filled]);

  const body = (() => {
    if (!valid || view.isError || (v && !v.found)) return <p>This link is not valid. Please ask the junior association for a new one.</p>;
    if (view.isLoading || !v) return <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading…</p>;
    if (v.expired) return <p>This link has expired. Please ask the junior association to send a new one.</p>;
    const children = v.children ?? [];
    const open = children.some((c) => c.status !== "registered");
    return (
      <div className="space-y-4">
        <p>
          {v.org_name} has your {children.length === 1 ? "child" : "children"} on its junior list. Please complete everything below for each player and give your consent to finish the registration.
        </p>
        {open && (
          <ol className="list-decimal space-y-1 rounded-md border bg-muted/40 p-3 pl-7 text-xs text-muted-foreground">
            <li>Fill in your own details as parent or guardian.</li>
            <li>Complete each player: name, boy or girl, date of birth and club or school.</li>
            <li>Then create your <span className="font-medium text-foreground">parent login</span> with your own email to see all your children in one place.</li>
            <li>A child who has their <span className="font-medium text-foreground">own email address</span> can get their own login; you add it after step 3.</li>
          </ol>
        )}
        {open && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="pn" className="text-xs">Parent or guardian's first name and surname</Label>
              <Input id="pn" value={family.parentName} autoComplete="name" onChange={(e) => setFamily({ ...family, parentName: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pp" className="text-xs">Cell number</Label>
              <Input id="pp" value={family.parentPhone} inputMode="tel" autoComplete="tel" onChange={(e) => setFamily({ ...family, parentPhone: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pe" className="text-xs">Email</Label>
              <Input id="pe" type="email" value={family.parentEmail} autoComplete="email" onChange={(e) => setFamily({ ...family, parentEmail: e.target.value })} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="pa" className="text-xs">Home address</Label>
              <Input id="pa" value={family.address} autoComplete="street-address" onChange={(e) => setFamily({ ...family, address: e.target.value })} />
            </div>
            <div className="flex items-start gap-2 sm:col-span-2">
              <Checkbox id="pc" className="mt-0.5" checked={family.consent} onCheckedChange={(c) => setFamily({ ...family, consent: c === true })} />
              <Label htmlFor="pc" className="text-xs font-normal leading-snug">
                I am the parent or guardian and I give consent. {v.org_name} and the club may keep the player's details (including the private date of birth) to register and organise junior squash. Only the age group is shown to others.
              </Label>
            </div>
          </div>
        )}
        <div className="space-y-3">
          {children.map((c) => <ChildCard key={c.id} token={token} child={c} clubs={v.clubs ?? []} family={family} orgName={v.org_name || "the association"} />)}
        </div>
        <FamilyLoginCard token={token} children={children} loginLinked={!!v.login_linked} loginMine={!!v.login_mine}
          parentName={family.parentName || v.parent_name || ""} parentPhone={family.parentPhone || v.parent_phone || ""}
          parentEmail={v.parent_email ?? ""} onChanged={() => view.refetch()} />
        {!open && <p className="text-xs text-muted-foreground">Thank you. The registration is done and you can close this page.</p>}
      </div>
    );
  })();

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <SEO title="Junior registration" description="Confirm your child's club and finish the junior squash registration." path="/junior-family" noIndex />
      <Card className="w-full max-w-lg">
        <CardHeader className="space-y-1">
          <CardTitle className="flex items-center gap-2 text-base"><Users className="h-4 w-4 text-primary" />Junior squash registration</CardTitle>
          <p className="text-xs text-muted-foreground">SquashHub · {v?.org_name || "Junior squash"}</p>
        </CardHeader>
        <CardContent className="text-sm">{body}</CardContent>
      </Card>
    </div>
  );
}
