import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { UserPlus, Check, X, Users } from "lucide-react";
import { useState } from "react";
import { applicationStatus, type ApplicationStatus } from "@/lib/membership-application";
import { ensureJoiningClubFee, type JoiningFeeCategory } from "@/lib/joining-fee";
import { useFeeCategories } from "@/hooks/use-club";

interface Props {
  clubId: string;
  staffOnly?: boolean;
  canApprove?: boolean;
}

interface PendingApplicant {
  id: string;
  role?: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  gender: string | null;
  applied_at: string | null;
  fee_category_id: string | null;
  status: ApplicationStatus;
  /** Set when a member on a Family Package asked to add this person. */
  family: { addedBy: string | null; relationship: string | null } | null;
  /** Joined through a tournament open entry link (pending club confirmation). */
  join_source?: string | null;
  join_kind?: string | null;
}

/** "added by Jannie Goosen, spouse" — who asked and how they're related. */
export function familyNote(f: { addedBy: string | null; relationship: string | null }): string {
  const parts = [f.addedBy ? `added by ${f.addedBy}` : "added by a family member"];
  if (f.relationship) parts.push(f.relationship.toLowerCase());
  return parts.join(", ");
}

const STATUS_LABEL: Record<ApplicationStatus, string> = {
  incomplete: "Incomplete — details/category not finished",
  awaiting_payment: "Awaiting payment",
  awaiting_approval: "Ready for approval",
};

/**
 * Membership applications that came in from the public landing page / QR code.
 * Pending applicants have no member-scoped access to club data until they are
 * activated (automatically on payment, or here by an admin).
 *
 * Approving requires a fee category: if the applicant hasn't picked one, the
 * admin is asked to choose it here. Setting the category raises the pro-rata
 * club joining fee (same as the member picking it in the signup wizard).
 */
export function PendingApplicationsPanel({ clubId, staffOnly = false, canApprove = true }: Props) {
  const qc = useQueryClient();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [categoryFor, setCategoryFor] = useState<PendingApplicant | null>(null);
  const [categoryId, setCategoryId] = useState("");
  const { data: feeCategories = [] } = useFeeCategories(clubId);

  const { data: pending = [], isPending, error, refetch } = useQuery({
    queryKey: ["pending-applications", clubId, staffOnly],
    queryFn: async () => {
      const { data, error } = await (supabase.from as any)("club_members")
        .select("id, name, email, phone, gender, applied_at, fee_category_id, role, billing_exempt, join_source, join_kind")
        .eq("club_id", clubId)
        .eq("is_pending_approval", true)
        .order("applied_at", { ascending: true })
        .order("id", { ascending: true });
      if (error) throw error;
      const rows = ((data || []) as any[]).filter(r => staffOnly ? r.role === "staff" : r.role !== "staff");
      const ids = rows.map((r) => r.id);
      const unpaid = new Map<string, number>();
      if (ids.length) {
        const { data: fees } = await (supabase.from as any)("club_member_fee_payments")
          .select("club_member_id, paid")
          .in("club_member_id", ids)
          .in("fee_type", ["club", "registration"]);
        for (const f of (fees || []) as any[]) {
          if (f.paid) continue;
          unpaid.set(f.club_member_id, (unpaid.get(f.club_member_id) || 0) + 1);
        }
      }
      // Family package requests: who added them and how they're related.
      const family = new Map<string, { addedBy: string | null; relationship: string | null }>();
      if (ids.length) {
        const { data: famRows } = await (supabase.from as any)("club_family_members")
          .select("club_member_id, relationship, family_group_id, status")
          .in("club_member_id", ids)
          .neq("status", "removed");
        const fam = (famRows || []) as any[];
        const groupIds = [...new Set(fam.map((f) => f.family_group_id))];
        const primaryByGroup = new Map<string, string>();
        const nameById = new Map<string, string>();
        if (groupIds.length) {
          const { data: groups } = await (supabase.from as any)("club_family_groups")
            .select("id, primary_member_id")
            .in("id", groupIds);
          for (const g of (groups || []) as any[]) primaryByGroup.set(g.id, g.primary_member_id);
          const primaryIds = [...new Set(primaryByGroup.values())];
          if (primaryIds.length) {
            const { data: prim } = await (supabase.from as any)("club_members")
              .select("id, name")
              .in("id", primaryIds);
            for (const m of (prim || []) as any[]) nameById.set(m.id, m.name);
          }
        }
        for (const f of fam) {
          const pid = primaryByGroup.get(f.family_group_id);
          family.set(f.club_member_id, {
            addedBy: pid ? nameById.get(pid) || null : null,
            relationship: f.relationship || null,
          });
        }
      }
      return rows.map((r) => ({
        ...r,
        family: family.get(r.id) || null,
        status: applicationStatus(r, { unpaidJoiningFees: unpaid.get(r.id) || 0 }),
      })) as PendingApplicant[];
    },
    enabled: !!clubId,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });

  const raiseJoiningFee = async (memberId: string, catId: string | null) => {
    if (!catId) return;
    const cat = (feeCategories as any[]).find((c) => c.id === catId) as JoiningFeeCategory | undefined;
    if (!cat) return;
    const { raised, amount } = await ensureJoiningClubFee(memberId, cat);
    if (raised) toast.success(`Joining fee of R${amount.toFixed(2)} added to the member's account`);
  };

  const review = async (member: PendingApplicant, approve: boolean) => {
    if (!canApprove) return;
    setBusyId(member.id);
    try {
      if (approve && member.role !== "staff") {
        // The member normally raised this fee in the signup wizard; this is the
        // idempotent safety net so approval never leaves a member unbilled.
        // Existing members who weren't on the list (joined via a tournament link) never pay joining fees.
        if (member.join_kind !== "existing_unlisted") await raiseJoiningFee(member.id, member.fee_category_id);
      }
      const { error } = await (supabase.rpc as any)(member.role === "staff" ? "review_staff_application" : "review_membership_application", {
        _member_id: member.id,
        _approve: approve,
      });
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success(
        approve
          ? `${member.name || "Applicant"} approved`
          : `${member.name || "Applicant"}'s application declined`,
      );
      qc.invalidateQueries({ queryKey: ["pending-applications", clubId] });
      qc.invalidateQueries({ queryKey: ["club-members", clubId] });
      qc.invalidateQueries({ queryKey: ["club-members"] });
      qc.invalidateQueries({ queryKey: ["club-member-fee-payments"] });
    } finally {
      setBusyId(null);
    }
  };

  const onApprove = (p: PendingApplicant) => {
    if (!canApprove) return;
    if (p.role !== "staff" && !p.fee_category_id) {
      setCategoryId("");
      setCategoryFor(p);
      return;
    }
    review(p, true);
  };

  const approveWithCategory = async () => {
    const p = categoryFor;
    if (!canApprove || !p || !categoryId) return;
    setBusyId(p.id);
    try {
      const { data: savedCategory, error } = await supabase.rpc("set_membership_application_category", {
        _member_id: p.id,
        _category_id: categoryId,
      });
      if (error) {
        toast.error(error.message);
        return;
      }
      if (savedCategory !== categoryId) {
        toast.error("The membership category could not be saved. Please try again.");
        return;
      }
      setCategoryFor(null);
      await review({ ...p, fee_category_id: categoryId }, true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not approve the application. Please try again.");
    } finally {
      setBusyId(null);
    }
  };

  if (isPending) return <p className="text-xs text-muted-foreground">Loading pending applications…</p>;
  if (error) return <Card className="p-3 space-y-2" role="alert">
    <p className="text-xs text-destructive">Could not load pending applications. Please try again.</p>
    <Button size="sm" variant="outline" onClick={() => refetch()}>Retry applications</Button>
  </Card>;
  if (!pending.length) return <p className="text-xs text-muted-foreground">No pending {staffOnly ? "staff" : "membership"} applications.</p>;

  const selectableCategories = (feeCategories as any[]).filter((c) => c.active !== false);

  return (
    <Card className="p-3 border-amber-500/50 bg-amber-500/5 space-y-2">
      <div className="flex items-center gap-2">
        <UserPlus className="w-4 h-4 text-amber-600" />
        <h3 className="text-[13px] font-semibold">{staffOnly ? "Staff applications" : "Membership applications"}</h3>
        <Badge variant="outline" className="text-[10px] border-amber-500/60 text-amber-700 dark:text-amber-400">
          {pending.length} pending
        </Badge>
      </div>
      <p className="text-[11px] text-muted-foreground">
        {pending.some((p) => p.family)
          ? "People marked Family addition were added by a member on a Family Package; the others signed up themselves."
          : "These people signed up themselves."}{" "}
        {staffOnly ? "Staff must be approved before door access; work permissions are assigned separately. No membership fee applies." : "Choose a membership category where needed. Ordinary membership approval does not require full payment."}
      </p>
      {!canApprove && <p className="text-[11px] text-muted-foreground">View only — a club admin or someone with membership approval permission must approve these applications.</p>}
      <div className="space-y-1.5">
        {pending.map((p) => (
          <div
            key={p.id}
            className="flex flex-wrap items-center gap-2 rounded-md border bg-background px-2 py-1.5"
          >
            <span className="text-[12px] font-medium truncate flex-1 min-w-[120px]">{p.name || "—"}</span>
            {p.family && (
              <span className="flex items-center gap-1 basis-full sm:basis-auto">
                <Badge variant="secondary" className="text-[10px] gap-1">
                  <Users className="w-3 h-3" /> Family addition
                </Badge>
                <span className="text-[10px] text-muted-foreground">
                  {familyNote(p.family)}
                </span>
              </span>
            )}
            {p.join_source === "club_signup" && p.join_kind === "existing_unlisted" && (
              <Badge variant="secondary" className="text-[10px]">Existing member (not listed) · no joining fee</Badge>
            )}
            {p.join_source === "tournament_link" && (
              <Badge variant="secondary" className="text-[10px]">
                {p.join_kind === "existing_unlisted" ? "Joined via tournament · existing member (not listed) · no joining fee"
                  : p.join_kind === "external_partner" ? "Entered as a tournament partner"
                  : "Joined via tournament · new member"}
              </Badge>
            )}
            <span className="text-[10px] text-muted-foreground truncate">{p.email || ""}</span>
            <span className="text-[10px] text-muted-foreground truncate">{p.phone || ""}</span>
            <Badge variant={p.status === "awaiting_approval" ? "default" : "outline"} className="text-[10px]">
              {STATUS_LABEL[p.status]}
            </Badge>
            {canApprove && <div className="flex gap-1 ml-auto">
              <Button
                size="sm"
                className="h-6 text-[11px] gap-1"
                disabled={busyId === p.id}
                title={p.status === "incomplete" ? "Approve by choosing their membership category" : undefined}
                onClick={() => onApprove(p)}
              >
                <Check className="w-3 h-3" /> Approve
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-6 text-[11px] gap-1 text-destructive border-destructive/40"
                disabled={busyId === p.id}
                onClick={() => review(p, false)}
              >
                <X className="w-3 h-3" /> Decline
              </Button>
            </div>}
          </div>
        ))}
      </div>

      <Dialog open={!!categoryFor} onOpenChange={(open) => { if (!open) setCategoryFor(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-[14px]">Choose a membership category</DialogTitle>
          </DialogHeader>
          <p className="text-[12px] text-muted-foreground">
            {categoryFor?.name || "This applicant"} hasn't picked a membership category. Choose one to approve
            them. Joining and renewal fees follow the club's rules; full payment is not required for ordinary membership approval.
          </p>
          <Select value={categoryId} onValueChange={setCategoryId}>
            <SelectTrigger className="h-8 text-[12px]">
              <SelectValue placeholder="Select category" />
            </SelectTrigger>
            <SelectContent>
              {selectableCategories.map((c) => (
                <SelectItem key={c.id} value={c.id} className="text-[12px]">
                  {c.name}{c.annual_fee > 0 ? ` — R${Number(c.annual_fee).toFixed(0)}/yr` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" className="h-7 text-[12px]" onClick={() => setCategoryFor(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              className="h-7 text-[12px]"
              disabled={!categoryId || busyId === categoryFor?.id}
              onClick={approveWithCategory}
            >
              Approve
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
