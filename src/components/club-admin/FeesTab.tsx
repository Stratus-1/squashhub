import { useFinancialAccess } from "@/hooks/use-financial-access";
import { suggestFeeAgeRule } from "@/lib/fee-age-rules";
import { chairmanMayEditFeeCategories } from "@/lib/chairman-permissions";
import { useState, useMemo } from "react";
import { useClubRecurringSettings, recurringGatewayFor, clubRecurringAvailable } from "@/lib/recurring-payments";
import { useNationalBodyFees, useMyClub, useFeeCategories, useLeagueAssociations, NationalBodyFee, MemberFeeCategory, LeagueAssociation } from "@/hooks/use-club";
import { fromExt } from "@/lib/supabase-ext";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { Plus, Trash2, Edit2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useQueryClient, useQuery } from "@tanstack/react-query";
import { FeesPayableSchedule } from "./FeesPayableSchedule";
import { AffiliationBillingCard } from "./AffiliationBillingCard";
import { FamilyPackageCard } from "./FamilyPackageCard";
import { EarlyPaymentBonusCard } from "./EarlyPaymentBonusCard";

import { useClubCurrency } from "@/hooks/use-currency";
import { useFreeLightsCanManage, useFreeLightsView } from "@/hooks/use-free-lights";
import { FREE_LIGHTS_DORMANT_NOTE } from "./FreeLightsControls";
import { CommitteeTypeCheck } from "./CommitteeTypeCheck";
import { SetupSteps, SetupStepNav, type SetupStep } from "./setup/SetupSteps";
import { NextSeasonFeesDialog } from "./NextSeasonFeesDialog";
import { defaultRateSeason, nextFeeSeason, feeChangesInSeason, feeHistorySeasons, feeKindLabel, feesAsAtSeason, type FeeHistoryRow } from "@/lib/finance/fee-history";
import { History, Lock } from "lucide-react";


import { longDate, payByLabel, paymentDueDate } from "@/lib/invoices/invoice-date";
const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const SHORT_MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

type FeeType = "membership" | "league" | "league_affiliation" | "national" | "registration" | "other";

interface UnifiedFee {
  id: string;
  name: string;
  type: FeeType;
  typeLabel: string;
  amount: number;
  monthlyFee?: number | null;
  feeClass: "club_income" | "pass_through";
  proRate: boolean;
  active: boolean;
  dueMonth: number; // 1-12
  dueDay: number; // 1-31
  /** Membership types only: last day to pay a once-off fee. Empty = payable on the renewal date. */
  payDueMonth?: number | null;
  payDueDay?: number | null;
  showOnLanding?: boolean;
  billingPeriod: "annual" | "monthly";
  debitOrderEligible: boolean;
  debitOrderRail: "debicheck" | "eft" | "either";
  visitorPassKind?: "day" | "three_day" | "month";
  source: "member_fee_categories" | "league_associations" | "national_body_fees";
  raw: MemberFeeCategory | LeagueAssociation | NationalBodyFee;
}


export function FeesTab({ clubId, tenantType = "club" }: { clubId: string; tenantType?: string }) {
  const { canChange, isChairman } = useFinancialAccess(clubId);
  const canEditFees = chairmanMayEditFeeCategories(isChairman, canChange);
  const isAssociation = tenantType === "association";
  const { data: nationalFees = [] } = useNationalBodyFees(clubId);
  const { data: feeCategories = [] } = useFeeCategories(clubId);
  const { data: associations = [] } = useLeagueAssociations(clubId);
  const { data: clubData } = useMyClub();
  const qc = useQueryClient();
  const club = clubData?.club;
  const { format: money, symbol: currencySymbol } = useClubCurrency();
  // Gateway must be read for the club being edited (not the viewer's own club),
  // so the Recurring column only shows where recurring payments are allowed.
  const { data: gatewayRow } = useQuery({
    queryKey: ["club-gateway", clubId],
    enabled: !!clubId,
    queryFn: async () => {
      const { data } = await fromExt("clubs").select("payment_gateway, payment_gateways").eq("id", clubId).maybeSingle();
      return data as { payment_gateway?: string | null; payment_gateways?: string[] | null } | null;
    },
  });
  const { data: recurringSettings } = useClubRecurringSettings(clubId);
  const recurringGateway = recurringGatewayFor(gatewayRow ?? (club?.id === clubId ? (club as any) : null));
  // Recurring column/option appears only when a recurring-capable gateway is on AND the club allows recurring.
  const recurringEnabled = clubRecurringAvailable(recurringGateway, recurringSettings);
  const [reminderDays, setReminderDays] = useState(club?.fee_reminder_days_before ?? 14);
  // "Free lights" column only where SquashHub switches the lights and charges a light fee.
  const freeLightsView = useFreeLightsView(isAssociation ? null : clubId);
  // A Super Admin sees the column everywhere, marked "not in use yet" where no light fee is charged.
  const freeLightsApply = freeLightsView.show;
  const canManageFreeLights = useFreeLightsCanManage(isAssociation ? null : clubId).data === true;
  const handleToggleFreeLights = async (fee: UnifiedFee) => {
    const next = !(fee.raw as any).free_court_lights;
    const { error } = await (supabase.rpc as any)("free_lights_set_category", { _category: fee.id, _free: next });
    if (error) { toast.error(error.message); return; }
    qc.invalidateQueries({ queryKey: ["fee-categories"] });
    qc.invalidateQueries({ queryKey: ["free-lights-member"] });
    toast.success(next ? `${fee.name}: court lights are free` : `${fee.name}: light fees are charged`);
  };
  const [editFee, setEditFee] = useState<UnifiedFee | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [nextFeesOpen, setNextFeesOpen] = useState(false);
  const [tenantName, setTenantName] = useState<string>("");
  const [step, setStep] = useState("receivable");
  const thisYear = new Date().getFullYear();
  const [payableSeason, setPayableSeason] = useState(thisYear + 1);
  const [feeSeasonChoice, setFeeSeasonChoice] = useState<number | null>(null);

  // Year-by-year record of the fees the club charges (written by the database on every amount change).
  const { data: feeHistory = [] } = useQuery({
    queryKey: ["club-fee-rate-history", clubId],
    enabled: !!clubId,
    queryFn: async () => {
      const { data, error } = await fromExt("club_fee_rate_history" as any)
        .select("fee_source, fee_id, fee_name, fee_kind, amount, previous_amount, season_year, change_kind, changed_by_name, changed_at")
        .eq("club_id", clubId)
        .order("changed_at");
      if (error) return [] as FeeHistoryRow[];
      return (data || []) as unknown as FeeHistoryRow[];
    },
  });
  const historySeasons = feeHistorySeasons(feeHistory, thisYear);
  const liveSeason = Math.max(historySeasons[0], thisYear);
  const feeSeasonOptions = Array.from(new Set([liveSeason, ...historySeasons])).sort((a, b) => b - a);
  const feeSeason = feeSeasonChoice ?? liveSeason;
  const nextSeason = nextFeeSeason(liveSeason, thisYear);
  const viewingPastFees = feeSeason !== liveSeason;
  const pastFees = viewingPastFees ? feesAsAtSeason(feeHistory, feeSeason) : [];
  const seasonChanges = feeChangesInSeason(feeHistory, feeSeason);


  // Fetch tenant (association) name to auto-fill league_affiliation fees
  useMemo(() => {
    if (!isAssociation) return;
    fromExt("clubs").select("name").eq("id", clubId).maybeSingle().then(({ data }: any) => {
      if (data?.name) setTenantName(data.name);
    });
  }, [clubId, isAssociation]);

  // Build unified fee list
  // League fee line: players in teams vs invoiced, per season (read-only).
  const { data: leagueFeeCounts = [] } = useQuery({
    queryKey: ["club-league-fee-counts", clubId],
    enabled: !!clubId && tenantType === "club",
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("club_league_fee_counts", { _club_id: clubId });
      if (error) return [];
      return (data || []) as { association_id: string; season: number; in_teams: number; invoiced: number; unsent: number }[];
    },
  });
  const fees = useMemo<UnifiedFee[]>(() => {
    const list: UnifiedFee[] = [];
    feeCategories.forEach(c => list.push({
      id: c.id, name: c.name, type: "membership", typeLabel: "Membership",
      amount: c.annual_fee, monthlyFee: (c as any).monthly_fee ?? null, feeClass: c.fee_class, proRate: (c as any).pro_rate ?? true,
      active: (c as any).active ?? true, dueMonth: (c as any).due_month ?? 1, dueDay: (c as any).due_day ?? 1,
      payDueMonth: (c as any).payment_due_month ?? null, payDueDay: (c as any).payment_due_day ?? null,
      showOnLanding: (c as any).show_on_landing ?? false,
      billingPeriod: ((c as any).billing_period ?? "annual") as any,
      debitOrderEligible: (c as any).debit_order_eligible ?? false,
      debitOrderRail: ((c as any).debit_order_rail ?? "either") as any,
      visitorPassKind: (c as any).visitor_pass_kind ?? undefined,
      source: "member_fee_categories", raw: c,
    }));

    associations.forEach(a => {
      const baseName = a.name || a.abbreviation || "League";
      list.push({
        id: a.id, name: baseName + (a.abbreviation && a.name ? ` (${a.abbreviation})` : ""), type: "league", typeLabel: "League",
        amount: a.fee_annual ?? 0, feeClass: a.fee_class, proRate: (a as any).pro_rate ?? false,
        active: (a as any).active ?? true, dueMonth: a.fee_due_month ?? 1, dueDay: (a as any).due_day ?? 1,
        billingPeriod: "annual",
        debitOrderEligible: (a as any).debit_order_eligible ?? false,
        debitOrderRail: ((a as any).debit_order_rail ?? "either") as any,
        source: "league_associations", raw: a,
      });
    });
    nationalFees.forEach(f => {
      const ft = (f as any).fee_type;
      let type: FeeType = "national";
      let typeLabel = "National Body";
      if (ft === "other") { type = "other"; typeLabel = "Other"; }
      else if (ft === "registration") { type = "registration"; typeLabel = "Registration"; }
      else if (ft === "league_affiliation") { type = "league_affiliation"; typeLabel = "League Affiliation"; }
      const baseName = f.body_name || f.abbreviation || "National";
      list.push({
        id: f.id, name: baseName + (f.abbreviation && f.body_name ? ` (${f.abbreviation})` : ""),
        type, typeLabel,
        amount: f.fee_annual ?? 0, feeClass: f.fee_class, proRate: (f as any).pro_rate ?? false,
        active: (f as any).active ?? true, dueMonth: f.fee_due_month ?? 1, dueDay: (f as any).due_day ?? 1,
        showOnLanding: f.show_on_landing ?? false,
        billingPeriod: ((f as any).billing_period ?? "annual") as any,
        debitOrderEligible: (f as any).debit_order_eligible ?? false,
        debitOrderRail: ((f as any).debit_order_rail ?? "either") as any,
        source: "national_body_fees", raw: f,
      });
    });
    return list;
  }, [feeCategories, associations, nationalFees]);

  const handleReminderDays = async (value: number) => {
    setReminderDays(value);
    const { error } = await fromExt("clubs").update({ fee_reminder_days_before: value }).eq("id", clubId);
    if (error) toast.error(error.message);
    else qc.invalidateQueries({ queryKey: ["my-club"] });
  };

  const handleToggleActive = async (fee: UnifiedFee) => {
    const newActive = !fee.active;
    const { error } = await fromExt(fee.source as any).update({ active: newActive }).eq("id", fee.id);
    if (error) { toast.error(error.message); return; }

    // Sync member fee payment records: inactive = mark paid, active = mark unpaid
    const feeTypes = fee.source === "member_fee_categories"
      ? ["club", "membership"]
      : fee.source === "league_associations"
        ? ["association"]
        : ["national", "national_body"];

    // Get all club members for this club
    const { data: members } = await fromExt("club_members").select("id").eq("club_id", clubId);
    const memberIds = (members || []).map((m: any) => m.id);

    if (memberIds.length > 0) {
      const { error: updateErr } = await fromExt("club_member_fee_payments")
        .update({ paid: !newActive, paid_at: !newActive ? new Date().toISOString() : null })
        .in("club_member_id", memberIds)
        .in("fee_type", feeTypes);
      if (updateErr) console.error("Failed to sync fee payments:", updateErr.message);
    }

    const key = fee.source === "member_fee_categories" ? "fee-categories" : fee.source === "league_associations" ? "league-associations" : "national-body-fees";
    qc.invalidateQueries({ queryKey: [key] });
    qc.invalidateQueries({ queryKey: ["club-member-fees"] });
    qc.invalidateQueries({ queryKey: ["club-member-fee-payments"] });
    qc.invalidateQueries({ queryKey: ["club-members"] });
    toast.success(`Fee ${newActive ? "activated" : "deactivated"}`);
  };

  const handleToggleLanding = async (fee: UnifiedFee) => {
    if (fee.source !== "member_fee_categories" && fee.source !== "national_body_fees") return;
    const newVal = !fee.showOnLanding;
    const { error } = await fromExt(fee.source as any).update({ show_on_landing: newVal }).eq("id", fee.id);
    if (error) { toast.error(error.message); return; }
    const key = fee.source === "member_fee_categories" ? "fee-categories" : "national-body-fees";
    qc.invalidateQueries({ queryKey: [key] });
    toast.success(newVal ? "Visible on landing page" : "Hidden from landing page");
  };

  const handleToggleDebitOrder = async (fee: UnifiedFee) => {
    const newVal = !fee.debitOrderEligible;
    const { error } = await fromExt(fee.source as any).update({ debit_order_eligible: newVal }).eq("id", fee.id);
    if (error) { toast.error(error.message); return; }
    qc.invalidateQueries({ queryKey: ["fee-categories"] });
    qc.invalidateQueries({ queryKey: ["league-associations"] });
    qc.invalidateQueries({ queryKey: ["national-body-fees"] });
    toast.success(newVal ? "Eligible for recurring payment" : "Removed from recurring payment");
  };

  const handleDelete = async (fee: UnifiedFee) => {
    if (!confirm(`Delete "${fee.name}"?`)) return;
    const { error } = await fromExt(fee.source as any).delete().eq("id", fee.id);
    if (error) { toast.error(error.message); return; }
    toast.success("Deleted");
    qc.invalidateQueries({ queryKey: [fee.source === "member_fee_categories" ? "fee-categories" : fee.source === "league_associations" ? "league-associations" : "national-body-fees"] });
    qc.invalidateQueries({ queryKey: ["club-member-fee-payments"] });
    qc.invalidateQueries({ queryKey: ["club-members"] });
    qc.invalidateQueries({ queryKey: ["club-member-fees"] });
  };

  const handleResyncMemberFees = async () => {
    if (!confirm("Resync unpaid Club fees for all members to current category amounts?\n\nThis updates only UNPAID rows and creates missing rows. Paid fees are never modified.")) return;
    const year = new Date().getFullYear();
    const { data: cats } = await fromExt("member_fee_categories").select("id, name, annual_fee").eq("club_id", clubId);
    if (!cats?.length) { toast.error("No fee categories"); return; }
    const { data: members } = await fromExt("club_members").select("id, fee_category_id").eq("club_id", clubId);
    if (!members?.length) { toast.error("No members"); return; }
    const memberIds = members.map((m: any) => m.id);
    const { data: existingRows } = await fromExt("club_member_fee_payments")
      .select("id, club_member_id, paid, amount")
      .in("club_member_id", memberIds)
      .in("fee_type", ["club", "membership"]);
    const existingByMember = new Map<string, any>();
    (existingRows || []).forEach((r: any) => existingByMember.set(r.club_member_id, r));

    let updated = 0, created = 0, skippedPaid = 0;
    for (const m of members as any[]) {
      const cat = cats.find((c: any) => c.id === m.fee_category_id) || cats[0];
      const amount = Number(cat.annual_fee || 0);
      const label = `Club – ${cat.name}`;
      const existing = existingByMember.get(m.id);
      if (existing) {
        if (existing.paid) { skippedPaid++; continue; }
        if (Number(existing.amount) === amount) continue;
        const { error } = await fromExt("club_member_fee_payments").update({ amount, fee_label: label }).eq("id", existing.id);
        if (!error) updated++;
      } else {
        const { error } = await fromExt("club_member_fee_payments").insert({
          club_member_id: m.id, fee_type: "club", fee_label: label, amount, paid: false, season_year: year,
        });
        if (!error) created++;
      }
    }
    qc.invalidateQueries({ queryKey: ["club-member-fee-payments"] });
    qc.invalidateQueries({ queryKey: ["club-members"] });
    toast.success(`Resynced: ${updated} updated, ${created} created, ${skippedPaid} skipped (already paid)`);
  };

  const steps: SetupStep[] = [
    { id: "receivable", label: "Fees payable to the club", tooltip: "Your club's own fee structure — the fees you charge your members.", description: "Fees your club charges members — membership, league and national body levies.", complete: fees.length > 0 },
    { id: "payable", label: "Fees payable by the club", description: "What the club owes onward to associations and national bodies.", complete: true },
  ];

  return (
    <div className="space-y-4 mt-4">
      <SetupSteps steps={steps} value={step} onChange={setStep} />

      {step === "receivable" && (
      <>
      {/* Fees Receivable Schedule */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="font-semibold">Fees Receivable Schedule — {feeSeason}</h3>
            <p className="text-xs text-muted-foreground">
              {viewingPastFees
                ? `Record of the fees the club charged in ${feeSeason}. Read-only.`
                : "Fees the club charges to members — all treated as club income"}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Select value={String(feeSeason)} onValueChange={(v) => setFeeSeasonChoice(Number(v))}>
              <SelectTrigger className="h-8 w-[130px] text-xs" aria-label="Fee year"><SelectValue /></SelectTrigger>
              <SelectContent>
                {feeSeasonOptions.map((y) => (
                  <SelectItem key={y} value={String(y)}>{y} fees{y === liveSeason ? " (current)" : ""}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!viewingPastFees && fees.length > 0 && (
              <Button disabled={!canEditFees} size="sm" variant="outline" onClick={() => setNextFeesOpen(true)}>Enter {nextSeason} fees</Button>
            )}
            {!viewingPastFees && <Button disabled={!canEditFees} size="sm" onClick={() => setAddOpen(true)}><Plus className="w-4 h-4 mr-1" />Add Fee</Button>}
          </div>
        </div>

        {!isAssociation && !viewingPastFees && <div className="mb-3"><CommitteeTypeCheck clubId={clubId} /></div>}

        {viewingPastFees && (
          <Card className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fee Name</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="text-right">Amount ({currencySymbol})</TableHead>
                  <TableHead>Amount set for</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pastFees.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center text-muted-foreground py-8">No fees recorded for {feeSeason}.</TableCell>
                  </TableRow>
                )}
                {pastFees.map((f) => (
                  <TableRow key={f.key}>
                    <TableCell className="font-medium"><span className="inline-flex items-center gap-1.5"><Lock className="w-3 h-3 text-muted-foreground" />{f.name}</span></TableCell>
                    <TableCell><Badge variant="outline" className="text-[10px]">{feeKindLabel(f.kind)}</Badge></TableCell>
                    <TableCell className="text-right tabular-nums">{money(f.amount)}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{f.appliesFrom}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        )}



        {!viewingPastFees && (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fee Name</TableHead>
                <TableHead>Type</TableHead>
                <TableHead className="text-right">Amount ({currencySymbol})</TableHead>
                <TableHead title="Renewal date (the invoice date) and, where set, the last day to pay">Renews / pay by</TableHead>
                <TableHead className="text-center">Pro-rate</TableHead>
                <TableHead className="text-center">Active</TableHead>
                <TableHead className="text-center" title="When ON, this fee row is displayed publicly on your Club Landing page (the public /c/<club> page) so prospective members can see pricing before joining. When OFF, the fee is still billed to members internally but hidden from the public page.">
                  On Landing
                  <div className="text-[10px] font-normal text-muted-foreground normal-case">Show on public page</div>
                </TableHead>
                {recurringEnabled && (
                  <TableHead className="text-center" title="When ON, this fee can be collected from members who set up a recurring payment.">
                    Recurring
                    <div className="text-[10px] font-normal text-muted-foreground normal-case">Monthly collection</div>
                  </TableHead>
                )}
                {freeLightsApply && (
                  <TableHead className="text-center" title="When ON, members in this fee category play without paying light fees. The fee is still recorded for every game and carried by the club.">
                    Free lights
                    <div className="text-[10px] font-normal text-muted-foreground normal-case" title={freeLightsView.dormant ? FREE_LIGHTS_DORMANT_NOTE : undefined}>{freeLightsView.dormant ? "Not in use here yet" : "Club pays light fees"}</div>
                  </TableHead>
                )}
                <TableHead className="w-[80px]"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {fees.length === 0 && (
                <TableRow>
                  <TableCell colSpan={(recurringEnabled ? 9 : 8) + (freeLightsApply ? 1 : 0)} className="text-center text-muted-foreground py-8">
                    No fees configured. Add membership, league, or national body fees.
                  </TableCell>
                </TableRow>
              )}
              {fees.map(fee => (
                <TableRow key={`${fee.source}-${fee.id}`} className={fee.active ? "" : "opacity-50"}>
                  <TableCell className="font-medium">
                    {fee.name}
                    {fee.source === "league_associations" && leagueFeeCounts
                      .filter((c) => c.association_id === fee.id)
                      .sort((x, y) => x.season - y.season)
                      .map((c) => (
                        <div key={c.season} className="text-[10px] font-normal text-muted-foreground">
                          {c.season}: {c.in_teams} player{c.in_teams === 1 ? "" : "s"} in teams · {c.invoiced} invoiced
                          {c.unsent > 0 ? ` (${c.unsent} not yet sent — see Annual Renewals)` : ""}
                        </div>
                      ))}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className="text-[10px]">{fee.typeLabel}</Badge>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{money(fee.amount)}{fee.billingPeriod === "monthly" ? <span className="text-[10px] text-muted-foreground">/mo</span> : null}{fee.monthlyFee ? <div className="text-[10px] text-muted-foreground">{money(fee.monthlyFee)} monthly</div> : null}{fee.type === "registration" && Number((fee.raw as any).account_credit_on_payment) > 0 ? <div className="text-[10px] text-muted-foreground">incl. {money(Number((fee.raw as any).account_credit_on_payment))} lights credit</div> : null}</TableCell>
                  <TableCell className="text-sm">{fee.visitorPassKind ? <span className="text-muted-foreground italic">On purchase</span> : fee.type === "registration" ? <span className="text-muted-foreground italic">On join</span> : fee.billingPeriod === "monthly" ? <span className="text-muted-foreground">Monthly (day {fee.dueDay})</span> : fee.type === "membership" && fee.payDueMonth && fee.payDueDay ? <span>{fee.dueDay} {SHORT_MONTHS[fee.dueMonth - 1]}<span className="block text-[11px] text-muted-foreground">pay by {payByLabel(fee.payDueMonth, fee.payDueDay)}</span></span> : `${fee.dueDay} ${SHORT_MONTHS[fee.dueMonth - 1]}`}</TableCell>
                  <TableCell className="text-center">{fee.proRate ? "Yes" : "No"}</TableCell>
                  <TableCell className="text-center">
                    <Switch disabled={!canEditFees} checked={fee.active} onCheckedChange={() => handleToggleActive(fee)} className="mx-auto" />
                  </TableCell>
                  <TableCell className="text-center">
                    {fee.source === "member_fee_categories" || (fee.source === "national_body_fees" && fee.type === "registration") ? (
                      <Switch disabled={!canEditFees} checked={!!fee.showOnLanding} onCheckedChange={() => handleToggleLanding(fee)} className="mx-auto" />
                    ) : (
                      <span className="text-muted-foreground text-xs">—</span>
                    )}
                  </TableCell>
                  {recurringEnabled && (
                    <TableCell className="text-center">
                      {fee.type === "registration" ? (
                        <span className="text-muted-foreground text-xs">—</span>
                      ) : (
                        <div className="flex flex-col items-center gap-0.5">
                          <Switch disabled={!canEditFees} checked={fee.debitOrderEligible} onCheckedChange={() => handleToggleDebitOrder(fee)} className="mx-auto" />
                          {fee.debitOrderEligible && (
                            <span className="text-[10px] text-muted-foreground uppercase">{fee.debitOrderRail}</span>
                          )}
                        </div>
                      )}
                    </TableCell>
                  )}
                  {freeLightsApply && (
                    <TableCell className="text-center">
                      {fee.source === "member_fee_categories" && !fee.visitorPassKind ? (
                        <Switch aria-label={`Free court lights for ${fee.name}`} title={canManageFreeLights ? undefined : 'Needs the "Free court lights" permission from the Chairman'} disabled={!canManageFreeLights} checked={!!(fee.raw as any).free_court_lights} onCheckedChange={() => handleToggleFreeLights(fee)} className="mx-auto" />
                      ) : (
                        <span className="text-muted-foreground text-xs">—</span>
                      )}
                    </TableCell>
                  )}
                  <TableCell>
                    <div className="flex gap-1 justify-end">
                      <Button variant="ghost" size="icon" className="h-7 w-7" disabled={!canEditFees} onClick={() => setEditFee(fee)}><Edit2 className="w-3.5 h-3.5" /></Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" disabled={!canEditFees} onClick={() => handleDelete(fee)}><Trash2 className="w-3.5 h-3.5" /></Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}

            </TableBody>
          </Table>
        </Card>
        )}

      </div>

      {!isAssociation && <FamilyPackageCard clubId={clubId} />}
      {!isAssociation && <EarlyPaymentBonusCard clubId={clubId} />}

      <Card className="p-4 bg-muted/50 space-y-3">
        <div className="flex items-center gap-3">
          <Label className="whitespace-nowrap">Send invoices this many days before the renewal date:</Label>
          <Input disabled={!canEditFees} type="number" min={1} max={90} className="w-20" value={reminderDays} onChange={e => handleReminderDays(Number(e.target.value))} />
        </div>
        <p className="text-xs text-muted-foreground">
          <strong>Pro-rate:</strong> When enabled, self-registering members are charged a proportional fee based on months remaining.
        </p>
      </Card>

        {seasonChanges.length > 0 && (
          <Card className="p-3">
          <details className="group">
            <summary className="cursor-pointer list-none flex items-center justify-between gap-2 text-xs font-semibold [&::-webkit-details-marker]:hidden">
              <span className="inline-flex items-center gap-1.5"><History className="w-3.5 h-3.5" />Fee changes for {feeSeason} ({seasonChanges.length})</span>
              <span className="text-primary font-medium group-open:hidden">Open log</span>
              <span className="text-primary font-medium hidden group-open:inline">Close log</span>
            </summary>
            <div className="mt-2 space-y-1.5">
            {seasonChanges.map((c, i) => (
              <div key={i} className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span>
                  <span className="font-medium">{c.fee_name || "Fee"}</span>{" "}
                  {c.change_kind === "added" && <>added at {money(Number(c.amount ?? 0))}</>}
                  {c.change_kind === "removed" && <>removed</>}
                  {c.change_kind === "changed" && <>{money(Number(c.previous_amount ?? 0))} → {money(Number(c.amount ?? 0))}</>}
                </span>
                <span className="text-muted-foreground">
                  {new Date(c.changed_at).toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric" })}
                  {c.changed_by_name ? ` · ${c.changed_by_name}` : ""}
                </span>
              </div>
            ))}
            </div>
          </details>
          </Card>
        )}
      </>
      )}

      {step === "payable" && (
        <div className="space-y-4">
          {canChange && <AffiliationBillingCard clubId={clubId} season={payableSeason} onSeasonChange={setPayableSeason} />}
          <FeesPayableSchedule clubId={clubId} season={payableSeason} onSeasonChange={setPayableSeason} />
        </div>
      )}


      {editFee && (
        <FeeDialog clubId={clubId} open onOpenChange={() => setEditFee(null)} existing={editFee} tenantType={tenantType} tenantName={tenantName} recurringEnabled={recurringEnabled} />
      )}
      <NextSeasonFeesDialog
        clubId={clubId}
        season={nextSeason}
        fees={fees.filter((f) => f.active)}
        currencySymbol={currencySymbol}
        money={money}
        open={nextFeesOpen}
        onOpenChange={setNextFeesOpen}
      />
      {addOpen && (
        <FeeDialog clubId={clubId} open onOpenChange={() => setAddOpen(false)} tenantType={tenantType} tenantName={tenantName} recurringEnabled={recurringEnabled} />
      )}

      <SetupStepNav steps={steps} value={step} onChange={setStep} />
    </div>

  );
}

/* ─── Unified Add / Edit Dialog ─── */

interface FeeDialogProps {
  clubId: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  existing?: UnifiedFee;
  tenantType?: string;
  tenantName?: string;
  recurringEnabled?: boolean;
}

function FeeDialog({ clubId, open, onOpenChange, existing, tenantType = "club", tenantName = "", recurringEnabled = false }: FeeDialogProps) {
  const { canChange, isChairman } = useFinancialAccess(clubId);
  const canEditFees = chairmanMayEditFeeCategories(isChairman, canChange);
  const isAssociation = tenantType === "association";
  const isEdit = !!existing;
  const isVisitorPass = !!existing?.visitorPassKind;
  const [feeType, setFeeType] = useState<FeeType>(existing?.type ?? (isAssociation ? "league_affiliation" : "membership"));
  const qc = useQueryClient();
  const { format: money, symbol: currencySymbol } = useClubCurrency();

  const [name, setName] = useState(() => {
    if (!existing) return "";
    if (existing.source === "member_fee_categories") return (existing.raw as MemberFeeCategory).name;
    if (existing.source === "league_associations") return (existing.raw as LeagueAssociation).name;
    return (existing.raw as NationalBodyFee).body_name;
  });
  // Part of a once-off registration fee given back as credit on the new member's account.
  const [accountCredit, setAccountCredit] = useState<number>(() =>
    existing?.source === "national_body_fees" ? Number((existing.raw as any).account_credit_on_payment ?? 0) : 0);
  const [abbreviation, setAbbreviation] = useState(() => {
    if (!existing) return "";
    if (existing.source === "league_associations") return (existing.raw as LeagueAssociation).abbreviation || "";
    if (existing.source === "national_body_fees") return (existing.raw as NationalBodyFee).abbreviation || "";
    return "";
  });
  const [amount, setAmount] = useState(existing?.amount ?? 0);
  const [monthlyFee, setMonthlyFee] = useState(existing?.monthlyFee != null ? String(existing.monthlyFee) : "");
  const [billingPeriod, setBillingPeriod] = useState<"annual" | "monthly">(existing?.billingPeriod ?? "annual");
  const [feeClass, setFeeClass] = useState<"club_income" | "pass_through">(existing?.feeClass ?? (feeType === "membership" || feeType === "other" || feeType === "registration" || feeType === "league_affiliation" ? "club_income" : "pass_through"));
  const [proRate, setProRate] = useState(existing?.proRate ?? (feeType === "membership" || feeType === "league_affiliation"));
  const [feeDueMonth, setFeeDueMonth] = useState(existing?.dueMonth ?? 1);
  const [feeDueDay, setFeeDueDay] = useState(existing?.dueDay ?? 1);
  // Payment due date (grace period) for membership types; 0 = same as the renewal date.
  const [payDueMonth, setPayDueMonth] = useState(existing?.payDueMonth ?? 0);
  const [payDueDay, setPayDueDay] = useState(existing?.payDueDay ?? 31);
  const [debitOrderEligible, setDebitOrderEligible] = useState(existing?.debitOrderEligible ?? false);
  const [debitOrderRail, setDebitOrderRail] = useState<"debicheck" | "eft" | "either">(existing?.debitOrderRail ?? "either");
  const [description, setDescription] = useState(() => {
    if (existing?.source === "member_fee_categories") return (existing.raw as MemberFeeCategory).description || "";
    return "";
  });
  const [minAge, setMinAge] = useState<string>(() =>
    existing?.source === "member_fee_categories" && (existing.raw as any).qualifying_min_age != null ? String((existing.raw as any).qualifying_min_age) : "");
  const [underAge, setUnderAge] = useState<string>(() =>
    existing?.source === "member_fee_categories" && (existing.raw as any).qualifying_under_age != null ? String((existing.raw as any).qualifying_under_age) : "");
  const { data: allFeeCategories = [] } = useFeeCategories(clubId);
  const [moveTo, setMoveTo] = useState<string>(() =>
    existing?.source === "member_fee_categories" ? ((existing.raw as any).age_move_to_category_id || "") : "");
  // New categories: suggest the usual age from the name (Pensioner 60, Scholar under 19) until the admin types one.
  const [ageTouched, setAgeTouched] = useState(false);
  const suggestAges = (n: string) => {
    if (isEdit || ageTouched || feeType !== "membership") return;
    const r = suggestFeeAgeRule(n);
    setMinAge(r.minAge != null ? String(r.minAge) : "");
    setUnderAge(r.underAge != null ? String(r.underAge) : "");
  };
  const [sortOrder, setSortOrder] = useState(() => {
    if (existing?.source === "member_fee_categories") return (existing.raw as MemberFeeCategory).sort_order ?? 0;
    return 0;
  });
  const [payableTo, setPayableTo] = useState(() => {
    if (existing?.source === "league_associations") return (existing.raw as LeagueAssociation).fee_payable_to || "";
    if (existing?.source === "national_body_fees") return (existing.raw as NationalBodyFee).fee_payable_to || "";
    return "";
  });
  const [paymentDetails, setPaymentDetails] = useState(() => {
    if (existing?.source === "league_associations") return (existing.raw as LeagueAssociation).fee_payment_details || "";
    if (existing?.source === "national_body_fees") return (existing.raw as NationalBodyFee).fee_payment_details || "";
    return "";
  });
  const [invoiceTiming, setInvoiceTiming] = useState<"on_allocation" | "end_of_season">(
    existing?.source === "league_associations" ? (((existing.raw as any).fee_invoice_timing as any) || "end_of_season") : "end_of_season");
  const [ladiesAmount, setLadiesAmount] = useState<string>(
    existing?.source === "league_associations" && (existing.raw as any).fee_annual_ladies != null ? String((existing.raw as any).fee_annual_ladies) : "");



  const handleTypeChange = (t: FeeType) => {
    setFeeType(t);
    if (!isEdit) {
      setFeeClass(t === "membership" || t === "other" || t === "registration" || t === "league_affiliation" ? "club_income" : "pass_through");
      setProRate(t === "membership" || t === "league_affiliation");
    }
  };

  const mapFeeTypeForDb = (t: FeeType): string => {
    if (t === "other") return "other";
    if (t === "registration") return "registration";
    if (t === "league_affiliation") return "league_affiliation";
    return "national";
  };

  const hideNameForAffiliation = isAssociation && feeType === "league_affiliation";

  const rateYear = new Date().getFullYear();
  const [rateSeason, setRateSeason] = useState<number>(() => defaultRateSeason(new Date()));
  const amountChanged = !isEdit || Number(amount) !== Number(existing?.amount ?? 0);
  const rateFields = amountChanged ? { rate_season_year: rateSeason } : {};

  // The next renewal date for this membership type, used to show the due date it leads to.
  const nextRenewal = (() => {
    const today = new Date().toISOString().slice(0, 10);
    const pad = (n: number) => String(n).padStart(2, "0");
    const y = new Date().getFullYear();
    const thisYear = `${y}-${pad(feeDueMonth)}-${pad(feeDueDay)}`;
    return thisYear > today ? thisYear : `${y + 1}-${pad(feeDueMonth)}-${pad(feeDueDay)}`;
  })();

  const handleSave = async () => {
    const finalName = hideNameForAffiliation ? (name.trim() || tenantName || "League Affiliation") : name;
    if (!finalName.trim()) { toast.error("Fee name is required"); return; }
    const finalAbbreviation = hideNameForAffiliation ? "" : abbreviation;

    // "other" and "registration" fees are stored in national_body_fees with fee_type column
    const table = feeType === "membership" ? "member_fee_categories"
      : feeType === "league" ? "league_associations"
      : "national_body_fees";

    const invalidateKey = table === "member_fee_categories" ? "fee-categories"
      : table === "league_associations" ? "league-associations"
      : "national-body-fees";

    const debitFields = feeType === "registration"
      ? {}
      : { debit_order_eligible: debitOrderEligible, debit_order_rail: debitOrderRail };

    if (table === "member_fee_categories") {
      const ageNum = (v: string) => { const n = parseInt(v, 10); return v.trim() !== "" && Number.isFinite(n) && n > 0 && n < 120 ? n : null; };
      const ageFields = isVisitorPass ? {} : { qualifying_min_age: ageNum(minAge), qualifying_under_age: ageNum(underAge), age_move_to_category_id: moveTo || null };
      const monthlyNum = Number(monthlyFee);
      const payload = { name: finalName, description, annual_fee: amount, monthly_fee: billingPeriod !== "monthly" && monthlyFee.trim() !== "" && monthlyNum > 0 ? monthlyNum : null, sort_order: sortOrder, fee_class: feeClass, pro_rate: billingPeriod === "monthly" ? false : proRate, due_month: feeDueMonth, due_day: feeDueDay, payment_due_month: billingPeriod !== "monthly" && payDueMonth ? payDueMonth : null, payment_due_day: billingPeriod !== "monthly" && payDueMonth ? payDueDay : null, billing_period: billingPeriod, ...debitFields, ...rateFields, ...ageFields };
      if (isEdit) {
        const { error } = await fromExt("member_fee_categories").update(payload).eq("id", existing!.id);
        if (error) { toast.error(error.message); return; }
      } else {
        const { error } = await fromExt("member_fee_categories").insert({ ...payload, club_id: clubId });
        if (error) { toast.error(error.message); return; }
      }
    } else if (table === "league_associations") {
      const payload = { name: finalName, abbreviation: finalAbbreviation, fee_annual: amount, fee_annual_ladies: ladiesAmount.trim() === "" ? null : Number(ladiesAmount), fee_invoice_timing: invoiceTiming, fee_due_month: feeDueMonth, due_day: feeDueDay, fee_payable_to: payableTo, fee_payment_details: paymentDetails, fee_class: feeClass, pro_rate: proRate, ...debitFields, ...rateFields };
      if (isEdit) {
        const { error } = await fromExt("league_associations").update(payload).eq("id", existing!.id);
        if (error) { toast.error(error.message); return; }
      } else {
        const { error } = await fromExt("league_associations").insert({ ...payload, club_id: clubId });
        if (error) { toast.error(error.message); return; }
      }
    } else {
      const payload = { body_name: finalName, abbreviation: finalAbbreviation, fee_annual: amount, fee_due_month: feeDueMonth, due_day: feeDueDay, fee_payable_to: payableTo, fee_payment_details: paymentDetails, fee_class: feeClass, pro_rate: billingPeriod === "monthly" ? false : proRate, fee_type: mapFeeTypeForDb(feeType), billing_period: billingPeriod, ...debitFields, ...rateFields, account_credit_on_payment: feeType === "registration" ? Math.min(Math.max(0, Number(accountCredit) || 0), Math.max(0, Number(amount) || 0)) : 0 };
      if (isEdit) {
        const { error } = await fromExt("national_body_fees").update(payload).eq("id", existing!.id);
        if (error) { toast.error(error.message); return; }
      } else {
        const { error } = await fromExt("national_body_fees").insert({ ...payload, club_id: clubId });
        if (error) { toast.error(error.message); return; }
      }
    }

    toast.success(isEdit ? "Updated" : "Added");
    qc.invalidateQueries({ queryKey: [invalidateKey] });
    qc.invalidateQueries({ queryKey: ["club-member-fee-payments"] });
    qc.invalidateQueries({ queryKey: ["club-members"] });
    qc.invalidateQueries({ queryKey: ["club-member-fees"] });
    qc.invalidateQueries({ queryKey: ["club-fee-rate-history", clubId] });
    onOpenChange(false);
  };

  const nameLabel = feeType === "membership" ? "Category Name"
    : feeType === "registration" ? "Fee Name"
    : feeType === "other" ? "Fee Name"
    : feeType === "league_affiliation" ? "Affiliation Name"
    : "Organisation Name";
  const namePlaceholder = feeType === "membership" ? "e.g. Student, Pensioner, Normal"
    : feeType === "league" ? "e.g. Western Cape Squash"
    : feeType === "league_affiliation" ? "e.g. Provincial League Affiliation"
    : feeType === "registration" ? "e.g. Registration Fee, Joining Fee"
    : feeType === "other" ? "e.g. Parking, Locker Rental"
    : "e.g. Squash South Africa";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[90vh] flex flex-col gap-0 p-0">
        <DialogHeader className="px-6 pt-6 pb-3 shrink-0"><DialogTitle>{isEdit ? "Edit" : "Add"} Fee</DialogTitle></DialogHeader>
        <div className="space-y-4 overflow-y-auto px-6 pb-4 min-h-0 flex-1">
          {/* Fee Type selector */}
          <div className="space-y-1">
            <Label>Fee Type</Label>
            <Select value={feeType} onValueChange={v => handleTypeChange(v as FeeType)} disabled={isEdit}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {!isAssociation && <SelectItem value="membership">Membership</SelectItem>}
                {!isAssociation && <SelectItem value="league">League Association</SelectItem>}
                <SelectItem value="league_affiliation">League Affiliation Fee</SelectItem>
                {!isAssociation && <SelectItem value="national">National Body (e.g. SSA)</SelectItem>}
                <SelectItem value="registration">Registration (once-off, new members only)</SelectItem>
                <SelectItem value="other">Other (e.g. Parking, Locker)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Name (hidden for association league_affiliation — auto-filled from association setup) */}
          {!hideNameForAffiliation && (
            <div className="space-y-1">
              <Label>{nameLabel}</Label>
              <Input value={name} onChange={e => { setName(e.target.value); suggestAges(e.target.value); }} placeholder={namePlaceholder} />
            </div>
          )}

          {/* Abbreviation (league/national only — hidden for association league_affiliation) */}
          {(feeType === "league" || feeType === "national" || (feeType === "league_affiliation" && !hideNameForAffiliation)) && (
            <div className="space-y-1">
              <Label>Abbreviation</Label>
              <Input value={abbreviation} onChange={e => setAbbreviation(e.target.value)} placeholder="e.g. WCS, SSA" />
            </div>
          )}

          {/* Description (membership only) */}
          {feeType === "membership" && (
            <div className="space-y-1">
              <Label>Description</Label>
              <Input value={description} onChange={e => setDescription(e.target.value)} placeholder="e.g. Under 25 years old" />
            </div>
          )}

          {/* Visitor passes start on purchase/activation and never have a calendar due date. */}
          {isVisitorPass ? (
            <div className="space-y-1">
              <Label>Pass Fee ({currencySymbol})</Label>
              <Input type="number" min={0} value={amount} onChange={e => setAmount(Number(e.target.value))} />
              <p className="text-[10px] text-muted-foreground">Charged when the visitor buys this pass; no due date applies.</p>
            </div>
          ) : feeType === "registration" ? (
            <div className="space-y-1">
              <Label>Registration Fee ({currencySymbol})</Label>
              <Input type="number" min={0} value={amount} onChange={e => setAmount(Number(e.target.value))} />
              <p className="text-[10px] text-muted-foreground">Once-off fee charged when a new member joins the club</p>
              <Label className="pt-2 block">Court lights credit included ({currencySymbol})</Label>
              <Input type="number" min={0} max={amount} value={accountCredit} onChange={e => setAccountCredit(Number(e.target.value))} aria-label="Court lights credit included" />
              <p className="text-[10px] text-muted-foreground">Part of this fee given back as credit on the new member's account once the fee is paid. Leave 0 for none.</p>
            </div>
          ) : (
            <>
              <div className="space-y-1">
                <Label>Billing Frequency</Label>
                <Select value={billingPeriod} onValueChange={v => setBillingPeriod(v as "annual" | "monthly")}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="annual">Annual (once a year)</SelectItem>
                    <SelectItem value="monthly">Monthly (every month)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className={billingPeriod === "monthly" ? "grid grid-cols-2 gap-3" : "grid grid-cols-3 gap-3"}>
                <div className="space-y-1">
                  <Label>{billingPeriod === "monthly" ? "Monthly Fee" : "Annual Fee"} ({currencySymbol})</Label>
                  <Input type="number" min={0} value={amount} onChange={e => setAmount(Number(e.target.value))} />
                </div>
                <div className="space-y-1">
                  <Label>{feeType === "membership" && billingPeriod !== "monthly" ? "Renewal Day" : "Due Day"}</Label>
                  <select className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={feeDueDay} onChange={e => setFeeDueDay(Number(e.target.value))}>
                    {Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
                  </select>
                </div>
                {billingPeriod !== "monthly" && (
                  <div className="space-y-1">
                    <Label>{feeType === "membership" ? "Renewal Month" : "Due Month"}</Label>
                    <select className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={feeDueMonth} onChange={e => setFeeDueMonth(Number(e.target.value))}>
                      {MONTHS.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
                    </select>
                  </div>
                )}
              </div>
              {feeType === "membership" && billingPeriod !== "monthly" && (
                <div className="space-y-1">
                  <p className="text-[10px] text-muted-foreground">The renewal date starts the new fee year and is the invoice date.</p>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="pay-due-month">Payment due month</Label>
                      <select id="pay-due-month" className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={payDueMonth} onChange={e => setPayDueMonth(Number(e.target.value))}>
                        <option value={0}>Same as renewal date</option>
                        {MONTHS.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
                      </select>
                    </div>
                    {payDueMonth > 0 && (
                      <div className="space-y-1">
                        <Label htmlFor="pay-due-day">Payment due day</Label>
                        <select id="pay-due-day" className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={payDueDay} onChange={e => setPayDueDay(Number(e.target.value))}>
                          {Array.from({ length: 30 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
                          <option value={31}>Last day of the month</option>
                        </select>
                      </div>
                    )}
                  </div>
                  <p className="text-[10px] text-muted-foreground">
                    {payDueMonth > 0
                      ? `Once-off payments are due by ${longDate(paymentDueDate(nextRenewal, payDueMonth, payDueDay))} for the renewal on ${longDate(nextRenewal)}. Until then the invoice does not affect the member's account.`
                      : "Once-off payments are due on the renewal date. Choose a later date to give members time to pay."}
                  </p>
                </div>
              )}
              {billingPeriod === "monthly" && (
                <p className="text-[10px] text-muted-foreground">Charged to the member's account every month on day {feeDueDay}. Pro-rate does not apply to monthly fees.</p>
              )}
            </>
          )}

          {feeType === "league" && !isVisitorPass && (
            <Card className="p-3 bg-muted/30 space-y-3">
              <div className="space-y-1">
                <Label>Ladies Fee ({currencySymbol}) — optional</Label>
                <Input type="number" min={0} value={ladiesAmount} onChange={e => setLadiesAmount(e.target.value)} placeholder="Same as above" />
                <p className="text-[10px] text-muted-foreground">Ladies are charged this once, even when they play in a men's team.</p>
              </div>
              <div className="space-y-1">
                <Label>When to invoice</Label>
                <Select value={invoiceTiming} onValueChange={v => setInvoiceTiming(v as any)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="on_allocation">When allocated to a league team</SelectItem>
                    <SelectItem value="end_of_season">End of season (import list)</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-[10px] text-muted-foreground">
                  {invoiceTiming === "on_allocation"
                    ? "Placing a player in a team (reserves too) creates one unsent invoice per season in Annual Renewals. Moving teams or dropping out never removes it. Regional leagues only."
                    : "Nothing happens automatically. Import the fee list in Finance → Annual Renewals to create unsent invoices."}
                  {" "}Due date uses the due day and month above.
                </p>
              </div>
            </Card>
          )}

          {/* Sort order (membership only) */}
          {feeType === "membership" && (
            <div className="space-y-1">
              <Label>Sort Order</Label>
              <Input type="number" value={sortOrder} onChange={e => setSortOrder(Number(e.target.value))} />
            </div>
          )}

          {/* Payable to / Payment details (league/national/other — not registration or league_affiliation, since affiliation is treated like membership/association income) */}
          {feeType !== "membership" && feeType !== "registration" && feeType !== "league_affiliation" && feeType !== "league" && (
            <>
              <div className="space-y-1">
                <Label>Payable To</Label>
                <Input value={payableTo} onChange={e => setPayableTo(e.target.value)} placeholder="Organisation or account name" />
              </div>
              <div className="space-y-1">
                <Label>Payment Details</Label>
                <Input value={paymentDetails} onChange={e => setPaymentDetails(e.target.value)} placeholder="Bank details or reference" />
              </div>
            </>
          )}

          {/* Qualifying age (membership categories such as Pensioner / Scholar) */}
          {!isVisitorPass && feeType === "membership" && (
            <div className="space-y-1">
              <Label>Qualifying age (optional)</Label>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Input type="number" min={1} max={119} inputMode="numeric" disabled={!canEditFees} value={minAge}
                    onChange={e => { setAgeTouched(true); setMinAge(e.target.value); }} placeholder="e.g. 60" aria-label="Minimum age" />
                  <p className="text-[10px] text-muted-foreground">Minimum age (pensioners)</p>
                </div>
                <div className="space-y-1">
                  <Input type="number" min={1} max={119} inputMode="numeric" disabled={!canEditFees} value={underAge}
                    onChange={e => { setAgeTouched(true); setUnderAge(e.target.value); }} placeholder="e.g. 19" aria-label="Must be younger than" />
                  <p className="text-[10px] text-muted-foreground">Must be younger than (scholars)</p>
                </div>
              </div>
              <p className="text-[10px] text-muted-foreground">Leave blank for no age rule. Members on this category who fall outside the age are flagged on the Members page.</p>
              <div className="space-y-1 pt-1">
                <Label htmlFor="age-move-to">Suggested rate at the age limit (optional)</Label>
                <select id="age-move-to" disabled={!canEditFees} value={moveTo} onChange={e => setMoveTo(e.target.value)}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                  <option value="">Automatic suggestion</option>
                  {(allFeeCategories as any[]).filter(c => c.id !== existing?.id && !c.visitor_pass_kind && c.active !== false).map(c => (
                    <option key={c.id} value={c.id}>{c.name}{c.qualifying_min_age != null ? ` (from ${c.qualifying_min_age})` : ""}</option>
                  ))}
                </select>
                <p className="text-[10px] text-muted-foreground">
                  Left on automatic, members reaching the pensioner age are suggested the pensioner rate, and scholars over the age limit the club's most common normal rate.
                  Proposed one month before renewal on the Members page; the admin can change the rate for each member, and nothing changes until approved.
                </p>
              </div>
            </div>
          )}

          {/* Pro-rate */}
          {!isVisitorPass && feeType !== "registration" && billingPeriod !== "monthly" && (
            <div className="flex items-center gap-2 h-10">
              <Switch disabled={!canEditFees} checked={proRate} onCheckedChange={setProRate} id="pro-rate" />
              <Label htmlFor="pro-rate" className="cursor-pointer">Pro-rate</Label>
            </div>
          )}

          {/* Recurring card payment eligibility — only when recurring payments are allowed */}

          {!isVisitorPass && feeType !== "registration" && recurringEnabled && (
            <Card className="p-3 bg-muted/30 space-y-2">
              <div className="flex items-center gap-2">
                <Switch disabled={!canEditFees} checked={debitOrderEligible} onCheckedChange={setDebitOrderEligible} id="debit-order" />
                <Label htmlFor="debit-order" className="cursor-pointer text-sm font-medium">Eligible for recurring payment</Label>
              </div>
              {debitOrderEligible && (
                <div className="space-y-2">
                  <p className="text-[10px] text-muted-foreground">Members with an active recurring payment will have this fee collected each month.</p>
                  {feeType === "membership" && billingPeriod !== "monthly" && (
                    <div className="space-y-1">
                      <Label htmlFor="monthly-fee">Monthly fee ({currencySymbol}) — optional</Label>
                      <Input id="monthly-fee" type="number" min={0} step="0.01" disabled={!canEditFees} value={monthlyFee} onChange={e => setMonthlyFee(e.target.value)} placeholder={amount > 0 ? (amount / 12).toFixed(2) : "Annual fee ÷ 12"} />
                      <p className="text-[10px] text-muted-foreground">
                        The fee per month when a member pays by recurring payment. Left empty, it is the annual fee divided by 12.
                        {Number(monthlyFee) > 0 ? ` Paid monthly, the year comes to ${money(Number(monthlyFee) * 12)}: over 12 months ${money(Number(monthlyFee))} a month, over 6 months ${money(Number(monthlyFee) * 2)}, over 4 months ${money(Number(monthlyFee) * 3)}. The member's invoice moves to that total once the recurring payment is active.` : ""}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </Card>
          )}


          {amountChanged && (
            <div className="space-y-1">
              <Label>{isEdit ? "New amount is the fee for" : "This fee starts in"}</Label>
              <Select value={String(rateSeason)} onValueChange={(v) => setRateSeason(Number(v))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={String(rateYear)}>{rateYear}</SelectItem>
                  <SelectItem value={String(rateYear + 1)}>{rateYear + 1}</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[10px] text-muted-foreground">
                Saved in the fee history so earlier years keep their old amounts. The new amount is used for billing from now on.
              </p>
            </div>
          )}
        </div>
        <div className="shrink-0 border-t border-border px-6 py-4">
          <Button onClick={handleSave} className="w-full">{isEdit ? "Update" : "Save"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
