import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useClubMembers, type ClubMember } from "@/hooks/use-club";
import { useHasPermission } from "@/hooks/use-club-permissions";
import { fromExt } from "@/lib/supabase-ext";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PendingApplicationsPanel } from "./PendingApplicationsPanel";
import { toast } from "sonner";

export function StaffTab({ clubId }: { clubId: string }) {
  const { data: members = [], isLoading, error } = useClubMembers(clubId);
  const canEdit = useHasPermission("members.edit");
  const canApprove = useHasPermission("members.approve");
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const permissionParams = new URLSearchParams(params);
  permissionParams.set("tab", "permissions");
  const [search, setSearch] = useState("");
  const [edit, setEdit] = useState<ClubMember | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const staff = members.filter(m => m.role === "staff" && !(m as any).is_pending_approval)
    .filter(m => [m.name, m.email, m.phone].some(v => v?.toLowerCase().includes(search.trim().toLowerCase())))
    .sort((a,b) => (a.name || "").localeCompare(b.name || ""));
  const openEdit = (m: ClubMember) => {
    setName(m.name || ""); setEmail(m.email || ""); setPhone(m.phone || ""); setEdit(m);
  };
  const save = async () => {
    if (!edit || !name.trim()) return;
    setSaving(true);
    try {
      const { error } = await fromExt("club_members").update({ name: name.trim(), email: email.trim() || null, phone: phone.trim() || null })
        .eq("id", edit.id).eq("club_id", clubId).eq("role", "staff");
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ["club-members", clubId] });
      setEdit(null); toast.success("Staff details saved");
    } catch(e: any) { toast.error(e.message || "Could not save staff details"); }
    finally { setSaving(false); }
  };
  return <div className="space-y-3 mt-4">
    <p className="text-xs text-muted-foreground">Non-members working at the club. Once approved, they can open the door under the club’s location rules and reserve maintenance/cleaning time with work lights. Assign additional duties under Permissions.</p>
    <Button variant="outline" size="sm" asChild><Link to={`/club-admin?${permissionParams}`}>Manage staff permissions</Link></Button>
    <PendingApplicationsPanel clubId={clubId} staffOnly canApprove={canApprove} />
    <div className="space-y-1"><Label htmlFor="staff-search">Search staff</Label><Input id="staff-search" value={search} onChange={e=>setSearch(e.target.value)} /></div>
    {isLoading && <p className="text-xs">Loading staff…</p>}
    {error && <p className="text-xs text-destructive">Could not load staff. Please try again.</p>}
    {!isLoading && !error && staff.length === 0 && <p className="text-xs text-muted-foreground">No staff or service providers found.</p>}
    <div className="grid gap-2 md:grid-cols-2">{staff.map(m=><Card key={m.id} className="p-3 space-y-1">
      <div className="flex items-center gap-2"><span className="font-medium text-sm flex-1">{m.name || "Unnamed staff"}</span><Badge variant="outline">{m.status || "active"}</Badge></div>
      <p className="text-xs text-muted-foreground">Staff & service provider · Not a playing member</p>
      {m.email && <p className="text-xs break-all">{m.email}</p>}
      {m.phone && <p className="text-xs">{m.phone}</p>}
      {canEdit && <Button size="sm" variant="outline" onClick={()=>openEdit(m)}>Edit staff details</Button>}
    </Card>)}</div>
    <Dialog open={!!edit} onOpenChange={o=>{if(!o)setEdit(null);}}><DialogContent className="max-w-sm">
      <DialogHeader><DialogTitle>Edit staff details</DialogTitle></DialogHeader>
      <div className="space-y-2">
        <Label htmlFor="staff-name">Name</Label><Input id="staff-name" value={name} onChange={e=>setName(e.target.value)} />
        <Label htmlFor="staff-email">Email</Label><Input id="staff-email" type="email" value={email} onChange={e=>setEmail(e.target.value)} />
        <Label htmlFor="staff-phone">Phone</Label><Input id="staff-phone" type="tel" value={phone} onChange={e=>setPhone(e.target.value)} />
        <Button onClick={save} disabled={saving || !name.trim()}>{saving ? "Saving…" : "Save staff details"}</Button>
      </div>
    </DialogContent></Dialog>
  </div>;
}