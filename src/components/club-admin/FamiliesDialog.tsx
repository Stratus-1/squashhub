import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { fromExt } from "@/lib/supabase-ext";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { suggestFamilies, relationshipForCategory, unlinkedPackageMembers, type FamilyRelationship } from "@/lib/family/family-suggestions";

const REL_LABEL: Record<string, string> = { spouse: "Spouse / partner", child: "Child / dependent", other: "Other family member", primary: "Main member" };
const selectCls = "flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs";

/** Club Admin: link existing members into families, with suggestions the administrator confirms one by one. */
export function FamiliesDialog({ clubId, open, onOpenChange }: { clubId: string; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const [primaryId, setPrimaryId] = useState("");
  const [memberId, setMemberId] = useState("");
  const [relationship, setRelationship] = useState<FamilyRelationship>("spouse");
  const [categoryId, setCategoryId] = useState("");
  const [busy, setBusy] = useState(false);
  const [relOverride, setRelOverride] = useState<Record<string, FamilyRelationship>>({});

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["families-admin", clubId],
    enabled: open && !!clubId,
    queryFn: async () => {
      const loadMembers = async () => {
        const all: any[] = [];
        for (;;) {
          const page = await fromExt("club_members").select("id, name, email, phone, fee_category_id, status, role, club_member_number").eq("club_id", clubId).order("name").order("id").range(all.length, all.length + 499);
          if (page.error) throw page.error;
          if (!page.data?.length) break;
          all.push(...page.data);
        }
        return all;
      };
      const [m, c, g, club, privateFields] = await Promise.all([
        loadMembers(),
        fromExt("member_fee_categories").select("id, name, annual_fee, active, family_role, family_additional_category_id, family_spouse_category_id, family_child_category_id, family_next_child_category_id, family_other_category_id").eq("club_id", clubId).order("sort_order"),
        fromExt("club_family_groups").select("id, primary_member_id, status").eq("club_id", clubId).eq("status", "active"),
        fromExt("clubs").select("family_billing_mode").eq("id", clubId).maybeSingle(),
        (supabase as any).rpc("club_member_private_fields", { _club_id: clubId }),
      ]);
      if (c.error) throw c.error; if (g.error) throw g.error; if (club.error) throw club.error; if (privateFields.error) throw privateFields.error;
      const addresses = new Map((privateFields.data || []).map((r: any) => [r.member_id, r.address]));
      const groupIds = (g.data || []).map((x: any) => x.id);
      const familyRows = groupIds.length
        ? await fromExt("club_family_members").select("id, family_group_id, club_member_id, relationship, status").in("family_group_id", groupIds).neq("status", "removed")
        : { data: [], error: null };
      if (familyRows.error) throw familyRows.error;
      const rows = familyRows.data || [];
      return {
        members: m.filter((x) => (x.status || "active") !== "resigned" && x.role !== "visitor" && x.role !== "staff").map((x) => ({ ...x, address: addresses.get(x.id) || null })),
        categories: (c.data || []) as any[], groups: (g.data || []) as any[], rows: rows as any[],
        mode: (club.data?.family_billing_mode as string) || "primary_pays",
      };
    },
  });

  const members = data?.members ?? [];
  const categories = data?.categories ?? [];
  const memberById = useMemo(() => new Map(members.map((m: any) => [m.id, m])), [members]);
  const catById = useMemo(() => new Map(categories.map((c: any) => [c.id, c])), [categories]);
  const linkedIds = useMemo(() => new Set<string>([
    ...(data?.rows ?? []).map((r: any) => r.club_member_id),
    ...(data?.groups ?? []).map((g: any) => g.primary_member_id),
  ]), [data]);
  const packageMembers = members.filter((m: any) => catById.get(m.fee_category_id)?.family_role === "primary");
  const families = (data?.groups ?? [])
    .map((g: any) => ({ ...g, rows: (data?.rows ?? []).filter((r: any) => r.family_group_id === g.id && r.club_member_id !== g.primary_member_id) }))
    .filter((g: any) => g.rows.length > 0);
  const suggestions = useMemo(() => suggestFamilies(members, categories, linkedIds), [members, categories, linkedIds]);
  const needsLinking = useMemo(() => unlinkedPackageMembers(members, categories, linkedIds), [members, categories, linkedIds]);
  const catName = (id?: string | null) => catById.get(id || "")?.name || "No membership type";

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["families-admin", clubId] });
    qc.invalidateQueries({ queryKey: ["club-families", clubId] });
    qc.invalidateQueries({ queryKey: ["club-members"] });
  };

  const link = async (primary: string, member: string, rel: FamilyRelationship, cat?: string) => {
    const { error } = await (supabase as any).rpc("family_admin_link", {
      _primary_member_id: primary, _member_id: member, _relationship: rel, _category_id: cat || null,
    });
    if (error) throw error;
  };

  const run = async (fn: () => Promise<void>, done: string) => {
    setBusy(true);
    try { await fn(); toast.success(done); refresh(); }
    catch (e: any) { toast.error(e.message || "Could not save"); refresh(); }
    finally { setBusy(false); }
  };

  // The membership type a new link would get, shown before saving.
  const autoCategory = (() => {
    const pkg = catById.get(memberById.get(primaryId)?.fee_category_id || "");
    if (!pkg) return null;
    const id = relationship === "spouse" ? pkg.family_spouse_category_id
      : relationship === "child" ? pkg.family_child_category_id
      : pkg.family_other_category_id;
    return id || pkg.family_additional_category_id || null;
  })();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Families</DialogTitle>
          <DialogDescription>
            Link members who belong to one family. {data?.mode === "each_invoiced"
              ? "Every member keeps his own invoice; the main member can see and pay the family's fees."
              : "The family members' fees are billed to the main member."} Change this under Fees → Family package.
          </DialogDescription>
        </DialogHeader>

        {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : isError ? (
          <div role="alert" className="space-y-2">
            <p>Could not load families. No linking information is available yet.</p>
            <Button variant="outline" size="sm" onClick={() => refetch()}>Try again</Button>
          </div>
        ) : (
          <div className="space-y-5 text-[13px]">
            <section className="space-y-2" aria-label="Link a member">
              <h3 className="font-semibold text-sm">Link a member to a family</h3>
              {packageMembers.length === 0 ? (
                <p className="text-xs text-muted-foreground">No member is on a family package yet. Mark a membership type as a family package under Fees, and put the main member on it.</p>
              ) : (
                <div className="grid gap-2 md:grid-cols-4 items-end">
                  <div className="space-y-1">
                    <Label htmlFor="fam-primary" className="text-xs">Main member</Label>
                    <select id="fam-primary" className={selectCls} value={primaryId} onChange={(e) => setPrimaryId(e.target.value)}>
                      <option value="">Choose…</option>
                      {packageMembers.map((m: any) => <option key={m.id} value={m.id}>{m.name} — {catName(m.fee_category_id)}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="fam-member" className="text-xs">Family member</Label>
                    <select id="fam-member" className={selectCls} value={memberId} onChange={(e) => setMemberId(e.target.value)}>
                      <option value="">Choose…</option>
                      {members.filter((m: any) => m.id !== primaryId && !linkedIds.has(m.id)).map((m: any) => <option key={m.id} value={m.id}>{m.name} — {catName(m.fee_category_id)}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="fam-rel" className="text-xs">Relationship</Label>
                    <select id="fam-rel" className={selectCls} value={relationship} onChange={(e) => setRelationship(e.target.value as FamilyRelationship)}>
                      <option value="spouse">Spouse / partner</option><option value="child">Child / dependent</option><option value="other">Other family member</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="fam-cat" className="text-xs">Membership type</Label>
                    <select id="fam-cat" className={selectCls} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                      <option value="">{autoCategory ? `By relationship: ${catName(autoCategory)}` : "Keep current type"}</option>
                      {categories.filter((c: any) => c.active !== false).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                  <div className="md:col-span-4 flex justify-end">
                    <Button size="sm" disabled={busy || !primaryId || !memberId}
                      onClick={() => run(async () => { await link(primaryId, memberId, relationship, categoryId); setMemberId(""); setCategoryId(""); }, "Linked to the family")}>
                      Link to family
                    </Button>
                  </div>
                </div>
              )}
            </section>

            <section className="space-y-2" aria-label="Family and Dual members needing links">
              <h3 className="font-semibold text-sm">Family / Dual members needing links ({needsLinking.length})</h3>
              <p className="text-xs text-muted-foreground">Every unlinked package member appears here, even with a different surname or more than one possible partner. Choose the correct main member and partner above; nothing is linked automatically.</p>
              {needsLinking.length === 0 && <p className="text-xs text-muted-foreground">All package members are linked.</p>}
              {needsLinking.map((m) => {
                const isPrimary = catById.get(m.fee_category_id || "")?.family_role === "primary";
                return <div key={m.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2">
                  <span className="flex-1 min-w-[180px]">{m.name} <span className="text-muted-foreground">· {catName(m.fee_category_id)}</span></span>
                  <Button size="sm" variant="outline" className="h-7 text-xs" aria-label={`Choose link for ${m.name}`}
                    onClick={() => {
                      setPrimaryId(isPrimary ? m.id : "");
                      setMemberId(isPrimary ? "" : m.id);
                      setCategoryId(isPrimary ? "" : m.fee_category_id || "");
                      const possible = categories.filter((p: any) => p.family_role === "primary").map((p: any) => relationshipForCategory(p, m.fee_category_id)).filter(Boolean);
                      setRelationship(possible[0] || "spouse");
                      document.getElementById(isPrimary ? "fam-member" : "fam-primary")?.focus();
                    }}>Choose link</Button>
                </div>;
              })}
            </section>

            <section className="space-y-2" aria-label="Suggested families">
              <h3 className="font-semibold text-sm">Suggested families <span className="font-normal text-muted-foreground">({suggestions.length})</span></h3>
              <p className="text-xs text-muted-foreground">Members with the same surname who share a phone, email or address, or whose membership type belongs to the main member's package. Nothing is linked until you press Link.</p>
              {suggestions.length === 0 && <p className="text-xs text-muted-foreground">No suggestions.</p>}
              {suggestions.map((s) => {
                const p = memberById.get(s.primaryId);
                const relOf = (id: string, fallback: FamilyRelationship) => relOverride[id] ?? fallback;
                return (
                  <div key={s.primaryId} className="rounded-md border p-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-medium">{p?.name} <span className="text-muted-foreground font-normal">· {catName(p?.fee_category_id)} · main member</span></p>
                      {s.members.length > 1 && (
                        <Button size="sm" variant="outline" className="h-7 text-xs" disabled={busy}
                          onClick={() => run(async () => { for (const m of s.members) await link(s.primaryId, m.id, relOf(m.id, m.relationship)); }, "Family linked")}>
                          Link all
                        </Button>
                      )}
                    </div>
                    {s.members.map((m) => {
                      const mm = memberById.get(m.id);
                      return (
                        <div key={m.id} className="flex flex-wrap items-center gap-2">
                          <span className="flex-1 min-w-[180px]">{mm?.name} <span className="text-muted-foreground">· {catName(mm?.fee_category_id)} · {m.reason}</span></span>
                          <select aria-label={`Relationship of ${mm?.name}`} className={`${selectCls} w-44`} value={relOf(m.id, m.relationship)}
                            onChange={(e) => setRelOverride((r) => ({ ...r, [m.id]: e.target.value as FamilyRelationship }))}>
                            <option value="spouse">Spouse / partner</option><option value="child">Child / dependent</option><option value="other">Other family member</option>
                          </select>
                          <Button size="sm" variant="outline" className="h-7 text-xs" disabled={busy} aria-label={`Link ${mm?.name}`}
                            onClick={() => run(() => link(s.primaryId, m.id, relOf(m.id, m.relationship)), "Linked to the family")}>
                            Link
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </section>

            <section className="space-y-2" aria-label="Linked families">
              <h3 className="font-semibold text-sm">Linked families <span className="font-normal text-muted-foreground">({families.length})</span></h3>
              {families.length === 0 && <p className="text-xs text-muted-foreground">No families linked yet.</p>}
              {families.map((f: any) => {
                const p = memberById.get(f.primary_member_id);
                const pkg = catById.get(p?.fee_category_id || "");
                return (
                  <div key={f.id} className="rounded-md border p-2 space-y-1">
                    <p className="font-medium">{p?.name || "Member"} <span className="text-muted-foreground font-normal">· {catName(p?.fee_category_id)} · main member</span></p>
                    {f.rows.map((r: any) => {
                      const mm = memberById.get(r.club_member_id);
                      const expected = pkg ? relationshipForCategory(pkg, mm?.fee_category_id) : null;
                      return (
                        <div key={r.id} className="flex flex-wrap items-center gap-2">
                          <span className="flex-1 min-w-[180px]">{mm?.name || "Member"} <span className="text-muted-foreground">· {REL_LABEL[r.relationship] || "Family"} · {catName(mm?.fee_category_id)}</span></span>
                          {r.status === "invited" && <Badge variant="outline" className="text-[10px]">Waiting for approval</Badge>}
                          {r.status === "active" && pkg && !expected && <Badge variant="outline" className="text-[10px]">Type is not part of this package</Badge>}
                          <Button size="sm" variant="ghost" className="h-7 text-xs text-destructive" disabled={busy} aria-label={`Remove ${mm?.name} from the family`}
                            onClick={() => { if (window.confirm(`Remove ${mm?.name || "this member"} from ${p?.name || "the"} family? The membership type stays as it is until you change it.`)) run(async () => { const { error } = await (supabase as any).rpc("family_admin_unlink", { _family_member_id: r.id }); if (error) throw error; }, "Removed from the family"); }}>
                            Remove
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
