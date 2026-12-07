import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { SEO } from "@/components/SEO";
import { Building2, Users, Settings2, Plus, Pencil, Trash2, DollarSign, Clock, CreditCard, Save, FileText, Upload, X, Link2, Eye, EyeOff, Play, Receipt, Globe } from "lucide-react";
import { fromExt } from "@/lib/supabase-ext";
import { SaasTierPricingCard } from "@/components/admin/SaasTierPricingCard";
import { PlatformTournamentFeeCard } from "@/components/admin/PlatformTournamentFeeCard";
import {
  BillingRunPreviewDialog,
  nextInvoiceSentence,
  cycleLabel,
  type BillingRunSummary,
} from "@/components/admin/BillingRunPreviewDialog";

import {
  DEFAULT_TIERS,
  DEFAULT_MIN_CHARGE,
  parseTiers,
  normaliseCurrency,
  tierSettingKey,
  computeTieredCharge,
  type SaasCycle,
  CYCLE_MONTHS,
} from "@/lib/saas-tiers";
import { saasMinKey } from "@/hooks/use-saas-pricing";


type Plan = {
  id: string;
  name: string;
  description: string | null;
  price_per_member: number;
  billing_cycle: string;
  minimum_charge: number;
  max_billable_members: number | null;
  trial_days: number;
  is_default: boolean;
  active: boolean;
};

type ClubSub = {
  id: string;
  club_id: string;
  plan_id: string | null;
  status: string;
  trial_ends_at: string | null;
  current_period_start: string | null;
  current_period_end: string | null;
  member_count: number;
  amount_due: number;
  last_payment_at: string | null;
  cancelled_at: string | null;
  clubs?: { name: string; logo_url: string | null; subdomain: string | null; currency_code?: string | null };
  subscription_plans?: { name: string; billing_cycle?: string } | null;
};

// Platform subscription base currency is ZAR.
// Only clubs whose currency_code = 'USD' (or 'EUR') are invoiced in that currency
// using the alternate rate rows below. All other clubs bill in ZAR.
const SUBSCRIPTION_CURRENCY = "ZAR";
const SUBSCRIPTION_SYMBOL = "R";
const MONTHLY_RATE_ZAR = "6.00";
const ANNUAL_RATE_ZAR = "5.00";
const MONTHLY_RATE_USD = "0.35";
const ANNUAL_RATE_USD = "0.30";
const MONTHLY_RATE_EUR = "0.32";
const ANNUAL_RATE_EUR = "0.27";
const MIN_CHARGE = "0";
const fmtSubscriptionMoney = (amount: number | string | null | undefined, symbol = SUBSCRIPTION_SYMBOL) =>
  `${symbol}${Number(amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const STATUS_COLORS: Record<string, string> = {
  trial: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300",
  active: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300",
  past_due: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300",
  cancelled: "bg-muted text-muted-foreground",
  suspended: "bg-destructive/10 text-destructive",
};

const EMPTY_INVOICE_SETTINGS = {
  company_name: "",
  trading_as: "",
  vat_number: "",
  registration_number: "",
  email: "",
  phone: "",
  address: "",
  bank_name: "",
  bank_account_name: "",
  bank_account_number: "",
  bank_branch_code: "",
  bank_swift: "",
  invoice_prefix: "INV-",
  invoice_footer: "",
  issue_day_of_month: "25",
  logo_url: "",
};
type InvoiceSettings = typeof EMPTY_INVOICE_SETTINGS;

const EMPTY_STITCH_SETTINGS = {
  enabled: false,
  test_mode: true,
  client_id: "",
  client_secret: "",
};
type StitchSettings = typeof EMPTY_STITCH_SETTINGS;

export default function SuperAdminSubscriptions() {
  const qc = useQueryClient();
  const [planDialog, setPlanDialog] = useState<Plan | "new" | null>(null);
  const [planForm, setPlanForm] = useState({ name: "", description: "", price_per_member: MONTHLY_RATE_ZAR, billing_cycle: "monthly", minimum_charge: MIN_CHARGE, max_billable_members: "", trial_days: "90", is_default: false, active: true });
  const [editSub, setEditSub] = useState<ClubSub | null>(null);
  const [subForm, setSubForm] = useState({ plan_id: "", status: "", trial_ends_at: "", member_count: "0", amount_due: "0" });
  const [invoiceForm, setInvoiceForm] = useState<InvoiceSettings>(EMPTY_INVOICE_SETTINGS);
  const [invoiceDirty, setInvoiceDirty] = useState(false);
  const [stitchForm, setStitchForm] = useState<StitchSettings>(EMPTY_STITCH_SETTINGS);
  const [stitchDirty, setStitchDirty] = useState(false);
  const [showStitchSecret, setShowStitchSecret] = useState(false);

  // Unified pricing form: ZAR is the base billing currency; USD & EUR are used
  // only for clubs whose currency_code matches. Rates for each are stored explicitly
  // (no FX conversion) so admin has full control.
  const [intlForm, setIntlForm] = useState({
    saas_rate_zar_monthly: MONTHLY_RATE_ZAR,
    saas_rate_zar_annual: ANNUAL_RATE_ZAR,
    saas_rate_usd_monthly: MONTHLY_RATE_USD,
    saas_rate_usd_annual: ANNUAL_RATE_USD,
    saas_rate_eur_monthly: MONTHLY_RATE_EUR,
    saas_rate_eur_annual: ANNUAL_RATE_EUR,
    saas_min_charge_monthly: MIN_CHARGE,
    saas_min_charge_annual: MIN_CHARGE,
    saas_billing_cap: "150",
    saas_trial_days: "90",
    fx_usd_to_zar: "18.50",
    fx_eur_to_zar: "20.00",
  });
  const [intlDirty, setIntlDirty] = useState(false);
  const updateIntlField = (k: keyof typeof intlForm, v: string) => {
    setIntlForm(prev => ({ ...prev, [k]: v }));
    setIntlDirty(true);
  };


  // --- Queries ---
  const { data: plans = [], isLoading: plansLoading } = useQuery({
    queryKey: ["sa-subscription-plans"],
    queryFn: async () => {
      const { data, error } = await fromExt("subscription_plans").select("*").order("created_at");
      if (error) throw error;
      return (data || []) as Plan[];
    },
  });

  const { data: subscriptions = [], isLoading: subsLoading } = useQuery({
    queryKey: ["sa-club-subscriptions"],
    queryFn: async () => {
      const { data, error } = await fromExt("club_subscriptions")
        .select("*, clubs(name, logo_url, subdomain, currency_code), subscription_plans(name, billing_cycle)")
        .order("created_at", { ascending: false })
        .range(0, 49999);
      if (error) throw error;
      return (data || []) as ClubSub[];
    },
  });

  // Latest invoice state per club — drives the "Paid" indicator.
  const { data: invoiceState } = useQuery({
    queryKey: ["sa-club-invoice-state"],
    queryFn: async () => {
      const { data, error } = await fromExt("platform_subscription_invoices")
        .select("club_id, status, total, due_date, paid_at, issued_at, billing_cycle, subscription_amount")
        .order("issued_at", { ascending: false })
        .range(0, 49999);
      if (error) throw error;
      const map = new Map<string, { total: number; unpaid: number; overdue: number; owed: number; cycle: string | null; lastPaidAt: string | null }>();
      const today = new Date().toISOString().slice(0, 10);
      for (const inv of (data || []) as any[]) {
        const cur = map.get(inv.club_id) || { total: 0, unpaid: 0, overdue: 0, owed: 0, cycle: null as string | null, lastPaidAt: null as string | null };
        if (!cur.cycle && Number(inv.subscription_amount ?? inv.total) > 0 && inv.billing_cycle) cur.cycle = inv.billing_cycle;
        cur.total += 1;
        const st = String(inv.status || "").toLowerCase();
        if (st === "paid") {
          if (!cur.lastPaidAt || (inv.paid_at && inv.paid_at > cur.lastPaidAt)) cur.lastPaidAt = inv.paid_at || cur.lastPaidAt;
        } else if (st !== "cancelled" && st !== "void") {
          cur.unpaid += 1;
          cur.owed += Number(inv.total || 0);
          if (inv.due_date && String(inv.due_date) < today) cur.overdue += 1;
        }
        map.set(inv.club_id, cur);
      }
      return map;
    },
  });

  const { data: clubs = [] } = useQuery({
    queryKey: ["sa-clubs-for-subs"],
    queryFn: async () => {
      const { data, error } = await supabase.from("clubs").select("id, name, logo_url, subdomain, currency_code, sla_billing_option, sla_accepted_at, sla_accepted_name, participation_active").order("name").range(0, 49999);
      if (error) throw error;
      // Billable member counts — active members only, visitors never billed.
      // Paginate to avoid PostgREST's 1000-row response cap.
      const countMap = new Map<string, number>();
      const PAGE = 1000;
      let from = 0;
      while (true) {
        const { data: members, error: mErr } = await supabase
          .from("club_members")
          .select("club_id")
          .neq("role", "visitor")
          .eq("billing_exempt", false)
          .eq("status", "active")
          .range(from, from + PAGE - 1);
        if (mErr) throw mErr;
        (members || []).forEach((m: any) => countMap.set(m.club_id, (countMap.get(m.club_id) || 0) + 1));
        if (!members || members.length < PAGE) break;
        from += PAGE;
      }
      return (data || []).map((c: any) => ({ ...c, member_count: countMap.get(c.id) || 0 }));
    },
  });

  // --- Live sliding-scale pricing (single source of truth: app_settings) ---
  const { data: tierSettings } = useQuery({
    queryKey: ["sa-saas-tier-settings"],
    staleTime: 30_000,
    queryFn: async () => {
      const keys = (["ZAR", "USD", "EUR"] as const).flatMap((c) => [
        tierSettingKey(c, "monthly"),
        tierSettingKey(c, "biannual"),
        tierSettingKey(c, "annual"),
        saasMinKey(c, "monthly"),
        saasMinKey(c, "biannual"),
        saasMinKey(c, "annual"),
      ]);
      const { data, error } = await supabase.from("app_settings").select("key, value").in("key", keys);
      if (error) throw error;
      return new Map((data || []).map((r: any) => [r.key, r.value as string]));
    },
  });

  /** Graduated charge for a club — mirrors the billing engine exactly. */
  const chargeFor = (members: number, ccy?: string | null, cycle: SaasCycle = "monthly") => {
    const c = normaliseCurrency(ccy);
    const tiers = parseTiers(tierSettings?.get(tierSettingKey(c, cycle))) || DEFAULT_TIERS[c][cycle];
    const min = Number(tierSettings?.get(saasMinKey(c, cycle)) ?? DEFAULT_MIN_CHARGE[c][cycle]) || 0;
    const res = computeTieredCharge(Math.max(0, Math.floor(members || 0)), tiers, min);
    // Annual-upfront invoices cover 12 months of the monthly-equivalent charge.
    const months = CYCLE_MONTHS[cycle];
    return { ...res, total: +(res.subtotal * months).toFixed(2), min, months };
  };
  const cycleOf = (plan?: Plan | null): SaasCycle =>
    plan?.billing_cycle === "annual" ? "annual" : plan?.billing_cycle === "biannual" ? "biannual" : "monthly";


  // --- Invoice settings (platform / head-office) ---
  useQuery({
    queryKey: ["sa-invoice-settings"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("app_settings")
        .select("value")
        .eq("key", "platform_invoice_settings")
        .maybeSingle();
      if (error && error.code !== "PGRST116") throw error;
      const parsed = data?.value ? { ...EMPTY_INVOICE_SETTINGS, ...JSON.parse(data.value) } : EMPTY_INVOICE_SETTINGS;
      setInvoiceForm(parsed);
      setInvoiceDirty(false);
      return parsed;
    },
  });

  const saveInvoiceSettings = useMutation({
    mutationFn: async (val: InvoiceSettings) => {
      const { error } = await supabase
        .from("app_settings")
        .upsert({ key: "platform_invoice_settings", value: JSON.stringify(val) }, { onConflict: "key" });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Invoice details saved"); setInvoiceDirty(false); qc.invalidateQueries({ queryKey: ["sa-invoice-settings"] }); },
    onError: (e: any) => toast.error(e.message),
  });

  // --- Platform SaaS pricing ---
  useQuery({
    queryKey: ["sa-intl-pricing-settings", plans.length],
    queryFn: async () => {
      const keys = [
        "saas_rate_zar_monthly", "saas_rate_zar_annual",
        "saas_rate_usd_monthly", "saas_rate_usd_annual",
        "saas_rate_eur_monthly", "saas_rate_eur_annual",
        "saas_min_charge_monthly", "saas_min_charge_annual",
        "saas_billing_cap", "saas_trial_days",
        "fx_usd_to_zar", "fx_eur_to_zar",
      ];
      const { data, error } = await supabase
        .from("app_settings")
        .select("key, value")
        .in("key", keys);
      if (error) throw error;
      const map = new Map<string, string>((data || []).map((r: any) => [r.key, r.value]));

      // Seed defaults from existing subscription_plans rows when app_settings are empty
      const monthlyPlan = plans.find(p => p.billing_cycle === "monthly");
      const annualPlan = plans.find(p => p.billing_cycle === "annual");
      const anyPlan = monthlyPlan || annualPlan;

      const parsed = {
        saas_rate_zar_monthly: map.get("saas_rate_zar_monthly") || (monthlyPlan ? String(monthlyPlan.price_per_member) : MONTHLY_RATE_ZAR),
        saas_rate_zar_annual: map.get("saas_rate_zar_annual") || (annualPlan ? String(annualPlan.price_per_member) : ANNUAL_RATE_ZAR),
        saas_rate_usd_monthly: map.get("saas_rate_usd_monthly") || MONTHLY_RATE_USD,
        saas_rate_usd_annual: map.get("saas_rate_usd_annual") || ANNUAL_RATE_USD,
        saas_rate_eur_monthly: map.get("saas_rate_eur_monthly") || MONTHLY_RATE_EUR,
        saas_rate_eur_annual: map.get("saas_rate_eur_annual") || ANNUAL_RATE_EUR,
        saas_min_charge_monthly: map.get("saas_min_charge_monthly") || (monthlyPlan ? String(monthlyPlan.minimum_charge) : MIN_CHARGE),
        saas_min_charge_annual: map.get("saas_min_charge_annual") || (annualPlan ? String(annualPlan.minimum_charge) : MIN_CHARGE),
        saas_billing_cap: map.get("saas_billing_cap") || (anyPlan?.max_billable_members != null ? String(anyPlan.max_billable_members) : "150"),
        saas_trial_days: map.get("saas_trial_days") || (anyPlan ? String(anyPlan.trial_days) : "90"),
        fx_usd_to_zar: map.get("fx_usd_to_zar") || "18.50",
        fx_eur_to_zar: map.get("fx_eur_to_zar") || "20.00",
      };
      setIntlForm(parsed);
      setIntlDirty(false);
      return parsed;
    },
  });

  const saveIntlSettings = useMutation({
    mutationFn: async (val: typeof intlForm) => {
      // 1) Persist all settings
      const rows = Object.entries(val).map(([key, value]) => ({ key, value: String(value ?? "") }));
      const { error } = await supabase
        .from("app_settings")
        .upsert(rows, { onConflict: "key" });
      if (error) throw error;

      // 2) Sync the two underlying plans (base ZAR) so club_subscriptions & billing engine stay consistent.
      const cap = val.saas_billing_cap === "" ? null : Number(val.saas_billing_cap);
      const trial = Number(val.saas_trial_days) || 0;
      const monthlyPlan = plans.find(p => p.billing_cycle === "monthly");
      const annualPlan = plans.find(p => p.billing_cycle === "annual");

      const monthlyPayload = {
        name: "Standard Monthly",
        description: "Per-member monthly billing (base rate in ZAR; USD/EUR clubs billed in their currency)",
        price_per_member: Number(val.saas_rate_zar_monthly) || 0,
        billing_cycle: "monthly",
        minimum_charge: Number(val.saas_min_charge_monthly) || 0,
        max_billable_members: cap,
        trial_days: trial,
        is_default: true,
        active: true,
      };
      const annualPayload = {
        name: "Standard Annual",
        description: "Per member annually in advance (base rate in ZAR; USD/EUR clubs billed in their currency)",
        price_per_member: Number(val.saas_rate_zar_annual) || 0,
        billing_cycle: "annual",
        minimum_charge: Number(val.saas_min_charge_annual) || 0,
        max_billable_members: cap,
        trial_days: trial,
        is_default: false,
        active: true,
      };

      if (monthlyPlan) {
        const { error: e1 } = await fromExt("subscription_plans").update(monthlyPayload).eq("id", monthlyPlan.id);
        if (e1) throw e1;
      } else {
        const { error: e1 } = await fromExt("subscription_plans").insert(monthlyPayload);
        if (e1) throw e1;
      }
      if (annualPlan) {
        const { error: e2 } = await fromExt("subscription_plans").update(annualPayload).eq("id", annualPlan.id);
        if (e2) throw e2;
      } else {
        const { error: e2 } = await fromExt("subscription_plans").insert(annualPayload);
        if (e2) throw e2;
      }
    },
    onSuccess: () => {
      toast.success("Pricing saved — takes effect on next billing run");
      setIntlDirty(false);
      qc.invalidateQueries({ queryKey: ["sa-intl-pricing-settings"] });
      qc.invalidateQueries({ queryKey: ["sa-subscription-plans"] });
    },
    onError: (e: any) => toast.error(e.message),
  });




  // --- Platform Stitch Express credentials (private key in app_settings) ---
  useQuery({
    queryKey: ["sa-platform-stitch"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("app_settings")
        .select("value")
        .eq("key", "platform_stitch_private_settings")
        .maybeSingle();
      if (error && error.code !== "PGRST116") throw error;
      const parsed = data?.value
        ? { ...EMPTY_STITCH_SETTINGS, ...JSON.parse(data.value) }
        : EMPTY_STITCH_SETTINGS;
      setStitchForm(parsed);
      setStitchDirty(false);
      return parsed;
    },
  });

  const saveStitchSettings = useMutation({
    mutationFn: async (val: StitchSettings) => {
      const { error } = await supabase
        .from("app_settings")
        .upsert(
          { key: "platform_stitch_private_settings", value: JSON.stringify(val) },
          { onConflict: "key" },
        );
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Stitch Express credentials saved");
      setStitchDirty(false);
      qc.invalidateQueries({ queryKey: ["sa-platform-stitch"] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const updateStitchField = <K extends keyof StitchSettings>(k: K, v: StitchSettings[K]) => {
    setStitchForm(f => ({ ...f, [k]: v }));
    setStitchDirty(true);
  };

  const [preview, setPreview] = useState<BillingRunSummary | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewScope, setPreviewScope] = useState<{ subscriptionIds?: string[]; clubLabel?: string }>({});

  const runBilling = useMutation({
    mutationFn: async (opts: boolean | { dryRun: boolean; subscriptionIds?: string[]; clubLabel?: string }) => {
      const dryRun = typeof opts === "boolean" ? opts : opts.dryRun;
      const subscriptionIds = typeof opts === "boolean" ? undefined : opts.subscriptionIds;
      const clubLabel = typeof opts === "boolean" ? undefined : opts.clubLabel;
      const { data, error } = await supabase.functions.invoke("run-subscription-billing", {
        body: { dryRun, subscriptionIds },
      });
      if (error) throw error;
      return { ...(data as BillingRunSummary), clubLabel, subscriptionIds };
    },
    onSuccess: (r: any) => {
      const who = r.clubLabel ? ` for ${r.clubLabel}` : "";
      if (r.dryRun) {
        // Show the generated invoices so they can be checked before anything is sent.
        setPreview(r);
        setPreviewScope({ subscriptionIds: r.subscriptionIds, clubLabel: r.clubLabel });
        setPreviewOpen(true);
        const rows: any[] = r.results || [];
        const single = rows.length === 1 ? rows[0] : null;
        if (single) {
          toast.success(nextInvoiceSentence(single), { duration: 9000 });
        } else {
          const billable = rows.filter(x => x.status === "dry-run");
          const total = billable.reduce((s, x) => s + (x.total || 0), 0);
          const cycles = Array.from(new Set(billable.map(x => cycleLabel(x.billing_cycle)))).join(", ");
          toast.success(
            `Preview${who}: ${billable.length} invoice(s) dated ${r.issue_date || ""} totalling R${total.toFixed(2)}${cycles ? ` (${cycles})` : ""}`,
            { duration: 9000 },
          );
        }
      } else {
        setPreviewOpen(false);
        toast.success(`Billing${who} complete — ${r.issued} issued, ${r.skipped} skipped, ${r.failed} failed`);
      }
      qc.invalidateQueries({ queryKey: ["sa-club-subscriptions"] });
    },
    onError: (e: any) => toast.error(e.message || "Billing run failed"),
  });

  const updateInvoiceField = <K extends keyof InvoiceSettings>(k: K, v: InvoiceSettings[K]) => {
    setInvoiceForm(f => ({ ...f, [k]: v }));
    setInvoiceDirty(true);
  };

  const handleLogoUpload = (file: File | null) => {
    if (!file) return;
    if (file.size > 500_000) { toast.error("Logo must be under 500 KB"); return; }
    const reader = new FileReader();
    reader.onload = () => updateInvoiceField("logo_url", String(reader.result || ""));
    reader.readAsDataURL(file);
  };

  // --- Plan mutations ---
  const savePlan = useMutation({
    mutationFn: async (plan: any) => {
      const mbmRaw = plan.max_billable_members;
      const mbmNum = Number(mbmRaw);
      const mbm = mbmRaw === "" || mbmRaw === null || mbmRaw === undefined || !isFinite(mbmNum) || mbmNum <= 0
        ? null
        : Math.floor(Number(mbmRaw));
      const payload = {
        name: plan.name!,
        description: plan.description || null,
        price_per_member: Number(plan.price_per_member),
        billing_cycle: plan.billing_cycle!,
        minimum_charge: Number(plan.minimum_charge),
        max_billable_members: mbm,
        trial_days: Number(plan.trial_days),
        is_default: plan.is_default || false,
        active: plan.active ?? true,
      };
      if (plan.id) {
        const { error } = await fromExt("subscription_plans").update(payload).eq("id", plan.id);
        if (error) throw error;
      } else {
        const { error } = await fromExt("subscription_plans").insert(payload);
        if (error) throw error;
      }
    },
    onSuccess: () => { toast.success("Plan saved"); qc.invalidateQueries({ queryKey: ["sa-subscription-plans"] }); setPlanDialog(null); },
    onError: (e: any) => toast.error(e.message),
  });

  const deletePlan = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await fromExt("subscription_plans").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Plan deleted"); qc.invalidateQueries({ queryKey: ["sa-subscription-plans"] }); },
    onError: (e: any) => toast.error(e.message),
  });

  const assignSub = useMutation({
    mutationFn: async ({ clubId, planId }: { clubId: string; planId: string }) => {
      const plan = plans.find(p => p.id === planId);
      const club = clubs.find((c: any) => c.id === clubId);
      const trialEnd = new Date();
      trialEnd.setDate(trialEnd.getDate() + (plan?.trial_days || 90));

      const rawCount = club?.member_count || 0;
      const { error } = await fromExt("club_subscriptions").upsert({
        club_id: clubId,
        plan_id: planId,
        status: "trial",
        trial_ends_at: trialEnd.toISOString(),
        member_count: rawCount,
        amount_due: chargeFor(rawCount, (club as any)?.currency_code, cycleOf(plan)).total,
        current_period_start: new Date().toISOString(),
        current_period_end: trialEnd.toISOString(),
      }, { onConflict: "club_id" });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Subscription assigned"); qc.invalidateQueries({ queryKey: ["sa-club-subscriptions"] }); },
    onError: (e: any) => toast.error(e.message),
  });

  const updateSub = useMutation({
    mutationFn: async (vals: { id: string; plan_id: string; status: string; trial_ends_at: string | null; member_count: number; amount_due: number }) => {
      const { error } = await fromExt("club_subscriptions").update({
        plan_id: vals.plan_id || null,
        status: vals.status,
        trial_ends_at: vals.trial_ends_at || null,
        member_count: vals.member_count,
        amount_due: vals.amount_due,
      }).eq("id", vals.id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Subscription updated"); qc.invalidateQueries({ queryKey: ["sa-club-subscriptions"] }); setEditSub(null); },
    onError: (e: any) => toast.error(e.message),
  });

  const removeSub = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await fromExt("club_subscriptions").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Club removed from list"); qc.invalidateQueries({ queryKey: ["sa-club-subscriptions"] }); },
    onError: (e: any) => toast.error(e.message),
  });

  const openEditSub = (sub: ClubSub) => {
    setEditSub(sub);
    setSubForm({
      plan_id: sub.plan_id || "",
      status: sub.status,
      trial_ends_at: sub.trial_ends_at ? sub.trial_ends_at.split("T")[0] : "",
      member_count: String(clubs.find(c => c.id === sub.club_id)?.member_count ?? sub.member_count),
      amount_due: String(sub.amount_due),
    });
  };

  const ccySymbol = (code?: string | null) => ({ ZAR: "R", USD: "$", EUR: "€", GBP: "£" } as Record<string, string>)[(code || "ZAR").toUpperCase()] || `${(code || "ZAR").toUpperCase()} `;
  const rateForClub = (plan: Plan | undefined, ccy: string) => {
    if (!plan) return 0;
    const code = (ccy || "ZAR").toUpperCase();
    const annual = plan.billing_cycle === "annual";
    if (code === "USD") return Number(annual ? intlForm.saas_rate_usd_annual : intlForm.saas_rate_usd_monthly) || 0;
    if (code === "EUR") return Number(annual ? intlForm.saas_rate_eur_annual : intlForm.saas_rate_eur_monthly) || 0;
    return plan.price_per_member;
  };

  const recalcAmount = (planId: string, memberCount: string) => {
    const plan = plans.find(p => p.id === planId);
    if (!plan) return;
    const calculated = chargeFor(Number(memberCount) || 0, editSub?.clubs?.currency_code, cycleOf(plan)).total;
    setSubForm(f => ({ ...f, amount_due: String(calculated) }));
  };

  const openPlanDialog = (plan: Plan | "new") => {
    if (plan === "new") {
      setPlanForm({ name: "", description: "", price_per_member: MONTHLY_RATE_ZAR, billing_cycle: "monthly", minimum_charge: MIN_CHARGE, max_billable_members: "", trial_days: "90", is_default: false, active: true });
    } else {
      setPlanForm({
        name: plan.name,
        description: plan.description || "",
        price_per_member: String(plan.price_per_member),
        billing_cycle: plan.billing_cycle,
        minimum_charge: String(plan.minimum_charge),
        max_billable_members: plan.max_billable_members != null ? String(plan.max_billable_members) : "",
        trial_days: String(plan.trial_days),
        is_default: plan.is_default,
        active: plan.active,
      });
    }
    setPlanDialog(plan);
  };

  const handleSavePlan = () => {
    savePlan.mutate({
      id: planDialog !== "new" ? (planDialog as Plan)?.id : undefined,
      ...planForm,
      price_per_member: Number(planForm.price_per_member) as any,
      minimum_charge: Number(planForm.minimum_charge) as any,
      trial_days: Number(planForm.trial_days) as any,
    });
  };

  const defaultPlan = plans.find(p => p.is_default);
  const subscribedClubIds = new Set(subscriptions.map(s => s.club_id));
  const unsubscribedClubs = clubs.filter((c: any) => !subscribedClubIds.has(c.id));

  return (
    <div className="space-y-6 text-[13px]">
      <SEO title="Subscriptions — Super Admin" noIndex />
      <div>
        <h2 className="text-2xl font-bold text-foreground">Subscriptions & Billing</h2>
        <p className="text-sm text-muted-foreground mt-1">Manage SaaS pricing plans and club subscriptions</p>
      </div>

      <Tabs defaultValue="plans" className="w-full">
        <TabsList className="h-8">
          <TabsTrigger value="plans" className="text-xs h-7 px-3"><Settings2 className="w-3.5 h-3.5 mr-1" />Fee Structure</TabsTrigger>
          <TabsTrigger value="clubs" className="text-xs h-7 px-3"><Building2 className="w-3.5 h-3.5 mr-1" />Club Subscriptions</TabsTrigger>
          <TabsTrigger value="invoices-list" className="text-xs h-7 px-3"><Receipt className="w-3.5 h-3.5 mr-1" />Invoices</TabsTrigger>
          <TabsTrigger value="invoice" className="text-xs h-7 px-3"><FileText className="w-3.5 h-3.5 mr-1" />Invoice Details</TabsTrigger>
          
        </TabsList>

        {/* ─── FEE STRUCTURE TAB (unified) ─── */}
        <TabsContent value="plans" className="space-y-4 mt-4">
          {/* Graduated sliding-scale pricing is the primary structure. */}
          <SaasTierPricingCard />

          <PlatformTournamentFeeCard />


          <Card className="p-4 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold flex items-center gap-2"><Globe className="w-4 h-4" /> Limits, trial &amp; FX</h3>
                <p className="text-[11px] text-muted-foreground mt-0.5 max-w-2xl">
                  All clubs are billed on the sliding scale above. These settings control the optional billing cap, the
                  free trial, and the FX rates used to convert USD/EUR club pricing into the ZAR amount actually charged
                  by Stitch. Changes apply from the next billing run.
                </p>
              </div>

              <Button
                size="sm"
                className="h-7 text-xs"
                onClick={() => saveIntlSettings.mutate(intlForm)}
                disabled={!intlDirty || saveIntlSettings.isPending}
              >
                <Save className="w-3.5 h-3.5 mr-1" />
                {saveIntlSettings.isPending ? "Saving..." : "Save"}
              </Button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {/* FX rates */}
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">FX rates → ZAR (Stitch charges in ZAR only)</p>
                <div>
                  <Label className="text-xs">USD → ZAR</Label>
                  <Input className="h-8 text-xs" type="number" step="0.01" value={intlForm.fx_usd_to_zar} onChange={e => updateIntlField("fx_usd_to_zar", e.target.value)} placeholder="e.g. 18.50" />
                </div>
                <div>
                  <Label className="text-xs">EUR → ZAR</Label>
                  <Input className="h-8 text-xs" type="number" step="0.01" value={intlForm.fx_eur_to_zar} onChange={e => updateIntlField("fx_eur_to_zar", e.target.value)} placeholder="e.g. 20.00" />
                </div>
                <p className="text-[10px] text-muted-foreground mt-0.5">USD/EUR clubs see "~$/€ per member" for reference but are actually billed the equivalent in ZAR.</p>
              </div>

              {/* Cap / trial */}
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Limits &amp; trial</p>
                <div>
                  <Label className="text-xs">Billing cap (max billable members)</Label>
                  <Input className="h-8 text-xs" type="number" step="1" value={intlForm.saas_billing_cap} onChange={e => updateIntlField("saas_billing_cap", e.target.value)} placeholder="leave blank for no cap" />
                  <p className="text-[10px] text-muted-foreground mt-0.5">Leave blank so the sliding scale applies to every member.</p>
                </div>
                <div>
                  <Label className="text-xs">Free trial (days)</Label>
                  <Input className="h-8 text-xs" type="number" step="1" value={intlForm.saas_trial_days} onChange={e => updateIntlField("saas_trial_days", e.target.value)} />
                </div>
              </div>
            </div>
          </Card>


        </TabsContent>



        {/* ─── CLUB SUBSCRIPTIONS TAB ─── */}
        <TabsContent value="clubs" className="space-y-4 mt-4">
          {defaultPlan && (
            <Card className="p-3 border-dashed">
              <p className="text-xs text-muted-foreground mb-2">
                Add a club to the subscription list{unsubscribedClubs.length > 0 && <> — <strong>{unsubscribedClubs.length}</strong> without a subscription</>}:
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value=""
                  onValueChange={(clubId) => {
                    if (clubId) assignSub.mutate({ clubId, planId: defaultPlan.id });
                  }}
                  disabled={assignSub.isPending || unsubscribedClubs.length === 0}
                >
                  <SelectTrigger className="h-8 text-xs w-[260px]">
                    <SelectValue placeholder={unsubscribedClubs.length === 0 ? "All clubs subscribed" : "Select a club to add…"} />
                  </SelectTrigger>
                  <SelectContent className="max-h-[300px]">
                    {unsubscribedClubs
                      .slice()
                      .sort((a: any, b: any) => a.name.localeCompare(b.name))
                      .map((c: any) => (
                        <SelectItem key={c.id} value={c.id} className="text-xs">
                          {c.name} {c.subdomain ? <span className="text-muted-foreground">({c.subdomain})</span> : null}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
                {unsubscribedClubs.slice(0, 5).map((c: any) => (
                  <Button
                    key={c.id}
                    size="sm"
                    variant="outline"
                    className="h-7 text-[11px]"
                    onClick={() => assignSub.mutate({ clubId: c.id, planId: defaultPlan.id })}
                    disabled={assignSub.isPending}
                  >
                    <Plus className="w-3 h-3 mr-1" /> {c.name}
                  </Button>
                ))}
                {unsubscribedClubs.length > 5 && (
                  <span className="text-xs text-muted-foreground self-center">+{unsubscribedClubs.length - 5} more in dropdown</span>
                )}
              </div>
            </Card>
          )}

          <Card className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Club</TableHead>
                  <TableHead>Plan</TableHead>
                  <TableHead className="text-center">Status</TableHead>
                  <TableHead className="text-center">SLA</TableHead>
                  <TableHead className="text-center">Payment</TableHead>
                  <TableHead className="text-center">Club</TableHead>
                  <TableHead className="text-center">Members</TableHead>
                  <TableHead className="text-right">Amount Due</TableHead>
                  <TableHead>Trial Ends</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {subsLoading ? (
                  <TableRow><TableCell colSpan={10} className="text-center py-8 text-muted-foreground">Loading...</TableCell></TableRow>
                ) : subscriptions.length === 0 ? (
                  <TableRow><TableCell colSpan={10} className="text-center py-8 text-muted-foreground">No subscriptions yet</TableCell></TableRow>
                ) : (
                  subscriptions.map((sub) => (
                    <TableRow key={sub.id}>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          {sub.clubs?.logo_url ? (
                            <img src={sub.clubs.logo_url} alt="" className="h-7 w-7 rounded-md object-cover" />
                          ) : (
                            <div className="h-7 w-7 rounded-md bg-muted flex items-center justify-center">
                              <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
                            </div>
                          )}
                          <div>
                            <span className="font-medium text-foreground text-xs">{sub.clubs?.name}</span>
                            {sub.clubs?.subdomain && (
                              <p className="text-[10px] text-muted-foreground">{sub.clubs.subdomain}.squashhub.co.za</p>
                            )}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">{(() => { const cyc = invoiceState?.get(sub.club_id)?.cycle; const lbl: Record<string, string> = { monthly: "Monthly", biannual: "6-monthly", annual: "Annual" }; const base = (sub.subscription_plans?.name || "—").replace(/\s*(Monthly|Annual|6-monthly)$/i, ""); return cyc && lbl[cyc] ? `${base} ${lbl[cyc]}` : sub.subscription_plans?.name || "—"; })()}</TableCell>
                      <TableCell className="text-center">
                        <Badge className={`text-[10px] ${STATUS_COLORS[sub.status] || ""}`}>
                          {sub.status}
                        </Badge>
                      </TableCell>
                      {(() => {
                        const club: any = clubs.find(c => c.id === sub.club_id);
                        const inv = invoiceState?.get(sub.club_id);
                        const slaOk = !!club?.sla_accepted_at;
                        const trialEnded = !!sub.trial_ends_at && new Date(sub.trial_ends_at) < new Date();
                        const paidOk = !inv || inv.unpaid === 0;
                        const overdue = !!inv && inv.overdue > 0;
                        const clubActive = !trialEnded ? true : slaOk && paidOk;
                        return (
                          <>
                            <TableCell className="text-center">
                              <Badge
                                className={`text-[10px] ${slaOk ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300" : trialEnded ? "bg-destructive/10 text-destructive" : "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300"}`}
                                title={slaOk ? `Signed by ${club?.sla_accepted_name || "—"} on ${new Date(club.sla_accepted_at).toLocaleDateString()}` : trialEnded ? "Trial ended and SLA still outstanding — reminders are being sent" : "Not signed yet (still in trial)"}
                              >
                                {slaOk ? "Signed" : "Not signed"}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-center">
                              <Badge
                                className={`text-[10px] ${!inv || inv.total === 0 ? "bg-muted text-muted-foreground" : overdue ? "bg-destructive/10 text-destructive" : inv.unpaid > 0 ? "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300" : "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300"}`}
                                title={!inv || inv.total === 0 ? "No invoices issued yet" : `${inv.unpaid} unpaid of ${inv.total} invoice(s)${inv.overdue ? `, ${inv.overdue} overdue` : ""}`}
                              >
                                {!inv || inv.total === 0 ? "No invoices" : overdue ? `Overdue (${inv.overdue})${inv.unpaid > inv.overdue ? ` · ${inv.unpaid} unpaid` : ""}` : inv.unpaid > 0 ? `Unpaid (${inv.unpaid})` : "Paid"}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-center">
                              <Badge
                                className={`text-[10px] ${clubActive ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300" : "bg-destructive/10 text-destructive"}`}
                                title={!trialEnded ? "In trial — club is active" : clubActive ? "SLA signed and invoices paid" : `Blocked: ${[!slaOk ? "SLA not signed" : null, !paidOk ? "invoice outstanding" : null].filter(Boolean).join(" + ")}`}
                              >
                                {!trialEnded ? "Active (trial)" : clubActive ? "Active" : "Inactive"}
                              </Badge>
                            </TableCell>
                          </>
                        );
                      })()}
                      <TableCell className="text-center">
                        {(() => {
                          const live = clubs.find(c => c.id === sub.club_id)?.member_count ?? sub.member_count;
                          const stale = live !== sub.member_count;
                          return (
                            <Badge
                              variant="secondary"
                              className="text-[10px]"
                              title={`Active members, visitors excluded.${stale ? ` Snapshot on record: ${sub.member_count}.` : ""}`}
                            >
                              <Users className="h-3 w-3 mr-0.5" />
                              {live}
                              {stale && <span className="ml-1 text-amber-600">•</span>}
                            </Badge>
                          );
                        })()}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">
                        {(() => {
                          const live = clubs.find(c => c.id === sub.club_id)?.member_count ?? sub.member_count;
                          const plan = plans.find(p => p.id === sub.plan_id);
                          if (!plan) return fmtSubscriptionMoney(sub.amount_due);
                          const ccy = (sub.clubs?.currency_code || "ZAR").toUpperCase();
                          const res = chargeFor(live, ccy, cycleOf(plan));
                          const bands = res.rows.map(r => `${r.members} × ${ccySymbol(ccy)}${r.rate.toFixed(2)}`).join("  +  ");
                          return (
                            <span
                              title={`Outstanding on unpaid invoices.\nNext monthly fee estimate: ${fmtSubscriptionMoney(res.total, ccySymbol(ccy))} (${bands || "No members"}${res.minApplied ? `, minimum applied` : ""})`}
                            >
                              {fmtSubscriptionMoney(invoiceState?.get(sub.club_id)?.owed ?? 0, ccySymbol(ccy))}
                            </span>
                          );
                        })()}
                      </TableCell>

                      <TableCell className="text-xs text-muted-foreground">
                        {sub.trial_ends_at ? new Date(sub.trial_ends_at).toLocaleDateString() : "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-0.5">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-blue-600 hover:text-blue-700"
                            title="Preview this club\u2019s next invoice (nothing created or emailed)"
                            disabled={runBilling.isPending || !sub.plan_id}
                            onClick={() => runBilling.mutate({ dryRun: true, subscriptionIds: [sub.id], clubLabel: sub.clubs?.name })}
                          >
                            <Play className="h-3 w-3" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-emerald-600 hover:text-emerald-700"
                            title="Generate & email invoice for this club now"
                            disabled={runBilling.isPending || !sub.plan_id}
                            onClick={() => {
                              if (confirm(`Generate and email an invoice to ${sub.clubs?.name || "this club"} now?`)) {
                                runBilling.mutate({ dryRun: false, subscriptionIds: [sub.id], clubLabel: sub.clubs?.name });
                              }
                            }}
                          >
                            <Receipt className="h-3 w-3" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => openEditSub(sub)} title="Edit">
                            <Pencil className="h-3 w-3" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-destructive hover:text-destructive"
                            title="Remove from subscription list"
                            disabled={removeSub.isPending}
                            onClick={() => {
                              if (confirm(`Remove ${sub.clubs?.name || "this club"} from the subscription list? You can re-add them later.`)) {
                                removeSub.mutate(sub.id);
                              }
                            }}
                          >
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>

        {/* ─── ALL INVOICES TAB ─── */}
        <TabsContent value="invoices-list" className="space-y-4 mt-4">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <p className="text-sm font-semibold">Club subscription invoices</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Preview what the next billing run would create, or generate and email invoices now.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs"
                onClick={() => runBilling.mutate(true)}
                disabled={runBilling.isPending}
                title="Preview the invoices that would be generated (nothing created or emailed)"
              >
                <Eye className="w-3.5 h-3.5 mr-1" /> Preview Invoices
              </Button>
              <Button
                size="sm"
                className="h-8 text-xs bg-amber-500 hover:bg-amber-600 text-white"
                onClick={() => {
                  if (confirm("Generate and email invoices for every active subscription now?")) {
                    runBilling.mutate(false);
                  }
                }}
                disabled={runBilling.isPending}
              >
                <Play className="w-3.5 h-3.5 mr-1" />
                {runBilling.isPending ? "Running..." : "Run Billing Now"}
              </Button>
            </div>
          </div>
          <AllInvoicesList />
        </TabsContent>

        {/* ─── INVOICE DETAILS TAB ─── */}
        <TabsContent value="invoice" className="space-y-4 mt-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                Head-office details printed on every club subscription invoice
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                These details appear as the "From" party on monthly/annual invoices auto-generated for each active club subscription.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">

              <Button
                size="sm"
                className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                onClick={() => saveInvoiceSettings.mutate(invoiceForm)}
                disabled={!invoiceDirty || saveInvoiceSettings.isPending}
              >
                <Save className="w-3.5 h-3.5 mr-1" />
                {saveInvoiceSettings.isPending ? "Saving..." : "Save"}
              </Button>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            {/* Logo card */}
            <Card className="p-4 space-y-3">
              <h3 className="text-xs font-semibold text-foreground uppercase tracking-wide">Company Logo</h3>
              <div className="flex items-center justify-center border-2 border-dashed border-border rounded-md h-32 bg-muted/30 relative overflow-hidden">
                {invoiceForm.logo_url ? (
                  <>
                    <img src={invoiceForm.logo_url} alt="Logo" className="max-h-full max-w-full object-contain" />
                    <Button
                      size="icon"
                      variant="ghost"
                      className="absolute top-1 right-1 h-6 w-6 bg-background/80"
                      onClick={() => updateInvoiceField("logo_url", "")}
                    >
                      <X className="w-3.5 h-3.5" />
                    </Button>
                  </>
                ) : (
                  <span className="text-[11px] text-muted-foreground">No logo uploaded</span>
                )}
              </div>
              <label className="flex items-center justify-center gap-1.5 h-8 text-xs border border-input rounded-md cursor-pointer hover:bg-muted/50 transition-colors">
                <Upload className="w-3.5 h-3.5" />
                <span>Upload logo (PNG/JPG, &lt; 500 KB)</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleLogoUpload(e.target.files?.[0] || null)}
                />
              </label>
            </Card>

            {/* Company card */}
            <Card className="p-4 space-y-3 lg:col-span-2">
              <h3 className="text-xs font-semibold text-foreground uppercase tracking-wide">Company / Head Office</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label className="text-xs">Registered Name</Label>
                  <Input className="h-8 text-xs" value={invoiceForm.company_name} onChange={e => updateInvoiceField("company_name", e.target.value)} placeholder="Straight to Software Solutions (Pty) Ltd" />
                </div>
                <div>
                  <Label className="text-xs">Trading As</Label>
                  <Input className="h-8 text-xs" value={invoiceForm.trading_as} onChange={e => updateInvoiceField("trading_as", e.target.value)} placeholder="SquashHub" />
                </div>
                <div>
                  <Label className="text-xs">VAT Number</Label>
                  <Input className="h-8 text-xs font-mono" value={invoiceForm.vat_number} onChange={e => updateInvoiceField("vat_number", e.target.value)} placeholder="4123456789" />
                </div>
                <div>
                  <Label className="text-xs">Registration Number</Label>
                  <Input className="h-8 text-xs font-mono" value={invoiceForm.registration_number} onChange={e => updateInvoiceField("registration_number", e.target.value)} placeholder="2024/123456/07" />
                </div>
                <div>
                  <Label className="text-xs">Billing Email</Label>
                  <Input type="email" className="h-8 text-xs" value={invoiceForm.email} onChange={e => updateInvoiceField("email", e.target.value)} placeholder="billing@squashhub.co.za" />
                </div>
                <div>
                  <Label className="text-xs">Phone</Label>
                  <Input className="h-8 text-xs" value={invoiceForm.phone} onChange={e => updateInvoiceField("phone", e.target.value)} placeholder="+27 ..." />
                </div>
                <div className="sm:col-span-2">
                  <Label className="text-xs">Postal / Physical Address</Label>
                  <Textarea rows={2} className="text-xs" value={invoiceForm.address} onChange={e => updateInvoiceField("address", e.target.value)} placeholder="Street, City, Postal Code, Country" />
                </div>
              </div>
            </Card>

            {/* Bank card */}
            <Card className="p-4 space-y-3 lg:col-span-2">
              <h3 className="text-xs font-semibold text-foreground uppercase tracking-wide">Banking Details</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label className="text-xs">Bank Name</Label>
                  <Input className="h-8 text-xs" value={invoiceForm.bank_name} onChange={e => updateInvoiceField("bank_name", e.target.value)} placeholder="FNB" />
                </div>
                <div>
                  <Label className="text-xs">Account Name</Label>
                  <Input className="h-8 text-xs" value={invoiceForm.bank_account_name} onChange={e => updateInvoiceField("bank_account_name", e.target.value)} placeholder="Straight to Software Solutions" />
                </div>
                <div>
                  <Label className="text-xs">Account Number</Label>
                  <Input className="h-8 text-xs font-mono" value={invoiceForm.bank_account_number} onChange={e => updateInvoiceField("bank_account_number", e.target.value)} />
                </div>
                <div>
                  <Label className="text-xs">Branch Code</Label>
                  <Input className="h-8 text-xs font-mono" value={invoiceForm.bank_branch_code} onChange={e => updateInvoiceField("bank_branch_code", e.target.value)} />
                </div>
                <div>
                  <Label className="text-xs">SWIFT / BIC (optional)</Label>
                  <Input className="h-8 text-xs font-mono" value={invoiceForm.bank_swift} onChange={e => updateInvoiceField("bank_swift", e.target.value)} placeholder="FIRNZAJJ" />
                </div>
              </div>
            </Card>

            {/* Invoice options */}
            <Card className="p-4 space-y-3">
              <h3 className="text-xs font-semibold text-foreground uppercase tracking-wide">Invoice Options</h3>
              <div>
                <Label className="text-xs">Invoice Number Prefix</Label>
                <Input className="h-8 text-xs font-mono" value={invoiceForm.invoice_prefix} onChange={e => updateInvoiceField("invoice_prefix", e.target.value)} placeholder="INV-" />
                <p className="text-[10px] text-muted-foreground mt-1">e.g. {invoiceForm.invoice_prefix || "INV-"}2026-00001</p>
              </div>
              <div>
                <Label className="text-xs">Invoice Issue Day (of each month)</Label>
                <Input
                  className="h-8 text-xs"
                  type="number"
                  min={1}
                  max={28}
                  value={invoiceForm.issue_day_of_month}
                  onChange={e => updateInvoiceField("issue_day_of_month", e.target.value)}
                  placeholder="25"
                />
                <p className="text-[10px] text-muted-foreground mt-1">
                  Invoices are generated and emailed on this fixed day every month, covering every renewal that falls
                  before the next issue day. Each invoice is still dated on the club's own renewal date.
                </p>
              </div>

              <div>
                <Label className="text-xs">Footer / Terms</Label>
                <Textarea rows={3} className="text-xs" value={invoiceForm.invoice_footer} onChange={e => updateInvoiceField("invoice_footer", e.target.value)} placeholder="Payment due within 14 days. E&OE." />
              </div>
            </Card>
          </div>

          {/* ── Stitch Express (platform payment gateway for subscriptions) ── */}
          <Card className="p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-xs font-semibold text-foreground uppercase tracking-wide flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5" /> Stitch Express — Subscription Payments
                </h3>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Head-office credentials used to attach a Stitch payment link (card + PayByBank) to every subscription invoice sent to clubs.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={async () => {
                    if (stitchDirty) { toast.error("Save credentials first"); return; }
                    if (!stitchForm.enabled) { toast.error("Enable Stitch first"); return; }
                    const t = toast.loading("Creating $10 test payment link…");
                    try {
                      const { data, error } = await supabase.functions.invoke("platform-stitch-test-payment", {
                        body: { amount: 10, return_url: `${window.location.origin}/admin/subscriptions` },
                      });
                      if (error) throw new Error(error.message);
                      if ((data as any)?.error) throw new Error((data as any).error);
                      const url = (data as any)?.redirect_url;
                      if (!url) throw new Error("No redirect URL returned");
                      toast.success(`Test link ready (${(data as any).mode})`, { id: t });
                      window.open(url, "_blank", "noopener");
                    } catch (e: any) {
                      toast.error(e.message || "Test payment failed", { id: t });
                    }
                  }}
                  disabled={stitchDirty || !stitchForm.enabled}
                >
                  <CreditCard className="w-3.5 h-3.5 mr-1" />
                  Test $10 payment
                </Button>
                <Button
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => saveStitchSettings.mutate(stitchForm)}
                  disabled={!stitchDirty || saveStitchSettings.isPending}
                >
                  <Save className="w-3.5 h-3.5 mr-1" />
                  {saveStitchSettings.isPending ? "Saving..." : "Save"}
                </Button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2 flex items-center justify-between rounded-md border border-border p-2.5">
                <div>
                  <Label className="text-xs">Enable Stitch on subscription invoices</Label>
                  <p className="text-[10px] text-muted-foreground">When on, every subscription invoice includes a "Pay Now" link.</p>
                </div>
                <Switch checked={stitchForm.enabled} onCheckedChange={v => updateStitchField("enabled", v)} />
              </div>

              <div className="sm:col-span-2 flex items-center justify-between rounded-md border border-border p-2.5">
                <div>
                  <Label className="text-xs">Test mode (sandbox credentials)</Label>
                  <p className="text-[10px] text-muted-foreground">Enable while using a Stitch Express test client (Client ID starts with <code>test-</code>). Disable before going live.</p>
                </div>
                <Switch checked={stitchForm.test_mode} onCheckedChange={v => updateStitchField("test_mode", v)} />
              </div>

              <div className="sm:col-span-2">
                <Label className="text-xs">Client ID</Label>
                <Input
                  className="h-8 text-xs font-mono"
                  value={stitchForm.client_id}
                  onChange={e => updateStitchField("client_id", e.target.value)}
                  placeholder="test-958fd377-..."
                />
                <p className="text-[10px] text-muted-foreground mt-1">
                  Stitch Express Dashboard → Settings → API credentials → copy the Client ID.
                </p>
              </div>

              <div className="sm:col-span-2">
                <Label className="text-xs">Client Secret</Label>
                <div className="relative">
                  <Input
                    className="h-8 text-xs font-mono pr-9"
                    type={showStitchSecret ? "text" : "password"}
                    value={stitchForm.client_secret}
                    onChange={e => updateStitchField("client_secret", e.target.value)}
                    placeholder="Your Stitch Express secret"
                  />
                  <button
                    type="button"
                    onClick={() => setShowStitchSecret(s => !s)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    aria-label={showStitchSecret ? "Hide secret" : "Show secret"}
                  >
                    {showStitchSecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <p className="text-[10px] text-muted-foreground mt-1">
                  Same screen → reveal &amp; copy the Client Secret. <strong>Viewing the secret in Stitch regenerates it</strong> — paste it here immediately and Save. The previous secret stops working the moment a new one is revealed.
                </p>
              </div>
            </div>

            <div className="rounded-md border border-sky-500/30 bg-sky-500/5 p-2.5 space-y-1">
              <p className="text-[11px] font-medium text-sky-700 dark:text-sky-400">Stitch Express setup checklist</p>
              <ol className="list-decimal pl-4 text-[11px] text-muted-foreground space-y-0.5">
                <li>Sign in at <a href="https://express.stitch.money" target="_blank" rel="noopener noreferrer" className="text-primary underline">express.stitch.money</a> using the platform (Stratus) Stitch Express account.</li>
                <li>Copy the Client ID and reveal the Client Secret; paste both here and Save.</li>
                <li>Register the redirect URL <code className="text-[10px]">https://squashhub.co.za/admin/subscriptions</code> under <strong>Settings → Redirect URLs</strong>.</li>
                <li>Add the webhook URL <code className="text-[10px] break-all select-all">{`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/stitch-webhook`}</code> under <strong>Settings → Webhooks</strong> so paid subscription invoices auto-settle.</li>
              </ol>
            </div>
          </Card>

          <Card className="p-3 border-dashed bg-muted/30">
            <p className="text-[11px] text-muted-foreground">
              <strong className="text-foreground">Automated billing:</strong> Once configured, an invoice will be auto-generated at the end of each billing period for every club with an active subscription — using their assigned plan, the member count on the run date, and these head-office details as the sender.
            </p>
          </Card>
        </TabsContent>

      </Tabs>


      {/* ─── Plan Dialog ─── */}
      <Dialog open={!!planDialog} onOpenChange={(o) => !o && setPlanDialog(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{planDialog === "new" ? "Create Plan" : "Edit Plan"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label className="text-xs">Plan Name</Label>
              <Input value={planForm.name} onChange={e => setPlanForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Standard" className="h-8 text-xs" />
            </div>
            <div>
              <Label className="text-xs">Description</Label>
              <Input value={planForm.description} onChange={e => setPlanForm(f => ({ ...f, description: e.target.value }))} placeholder="Optional description" className="h-8 text-xs" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Price per Member ({SUBSCRIPTION_CURRENCY})</Label>
                <Input type="number" min="0" step="0.01" value={planForm.price_per_member} onChange={e => setPlanForm(f => ({ ...f, price_per_member: e.target.value }))} className="h-8 text-xs font-mono" />
              </div>
              <div>
                <Label className="text-xs">Billing Cycle</Label>
                <Select value={planForm.billing_cycle} onValueChange={v => setPlanForm(f => ({ ...f, billing_cycle: v }))}>
                  <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="monthly">Monthly</SelectItem>
                    <SelectItem value="biannual">6-monthly upfront (5% off)</SelectItem>
                    <SelectItem value="annual">Annual upfront (10% off)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Minimum Charge ({SUBSCRIPTION_CURRENCY})</Label>
                <Input type="number" min="0" step="1" value={planForm.minimum_charge} onChange={e => setPlanForm(f => ({ ...f, minimum_charge: e.target.value }))} className="h-8 text-xs font-mono" />
              </div>
              <div>
                <Label className="text-xs">Free Trial (days)</Label>
                <Input type="number" min="0" value={planForm.trial_days} onChange={e => setPlanForm(f => ({ ...f, trial_days: e.target.value }))} className="h-8 text-xs font-mono" />
              </div>
            </div>
            <div>
              <Label className="text-xs">Max Billable Members (optional cap)</Label>
              <Input
                type="number"
                min="0"
                step="1"
                placeholder="Leave blank for no cap"
                value={planForm.max_billable_members}
                onChange={e => setPlanForm(f => ({ ...f, max_billable_members: e.target.value }))}
                className="h-8 text-xs font-mono"
              />
              <p className="text-[10px] text-muted-foreground mt-1">
                If set, clubs are billed for at most this many members regardless of actual roster size (e.g. cap at 150 even if the club has 200).
              </p>
            </div>
            <div className="flex items-center justify-between pt-1">
              <div className="flex items-center gap-2">
                <Switch checked={planForm.is_default} onCheckedChange={v => setPlanForm(f => ({ ...f, is_default: v }))} />
                <Label className="text-xs">Default plan for new clubs</Label>
              </div>
              <div className="flex items-center gap-2">
                <Switch checked={planForm.active} onCheckedChange={v => setPlanForm(f => ({ ...f, active: v }))} />
                <Label className="text-xs">Active</Label>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setPlanDialog(null)}>Cancel</Button>
            <Button size="sm" onClick={handleSavePlan} disabled={savePlan.isPending || !planForm.name.trim()}>
              {savePlan.isPending ? "Saving..." : "Save Plan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ─── Edit Subscription Dialog ─── */}
      <Dialog open={!!editSub} onOpenChange={(o) => !o && setEditSub(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Subscription — {editSub?.clubs?.name}</DialogTitle>
          </DialogHeader>
          {(() => {
            const clubCcy = (editSub?.clubs?.currency_code || "ZAR").toUpperCase();
            const sym = ccySymbol(clubCcy);
            const selectedPlan = plans.find(p => p.id === subForm.plan_id);
            const cycle = cycleOf(selectedPlan);
            const liveCount = editSub ? (clubs.find(c => c.id === editSub.club_id)?.member_count ?? editSub.member_count) : 0;
            const calc = chargeFor(Number(subForm.member_count) || 0, clubCcy, cycle);
            return (
          <div className="space-y-3 py-2">
            <div>
              <Label className="text-xs">Billing Cycle ({clubCcy})</Label>
              <Select value={subForm.plan_id} onValueChange={v => { setSubForm(f => ({ ...f, plan_id: v })); recalcAmount(v, subForm.member_count); }}>
                <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Select cycle" /></SelectTrigger>
                <SelectContent>
                  {plans.filter(p => p.active).map(p => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.billing_cycle === "annual"
                        ? "Annual upfront"
                        : p.billing_cycle === "biannual"
                          ? "6-monthly upfront"
                          : "Monthly in advance"} — sliding scale
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {(() => {
                const chosen = (clubs.find(c => c.id === editSub?.club_id) as any)?.sla_billing_option as string | undefined;
                const label = chosen === "annual_upfront" ? "Annual upfront" : chosen === "biannual_upfront" ? "6-monthly upfront" : chosen ? "Monthly in advance" : null;
                const wanted = chosen === "annual_upfront" ? "annual" : chosen === "biannual_upfront" ? "biannual" : "monthly";
                const match = plans.find(p => p.active && p.billing_cycle === wanted);
                return label ? (
                  <p className="text-[10px] mt-1">
                    <span className="text-muted-foreground">Club selected in SLA: </span>
                    <span className="font-medium">{label}</span>
                    {match && match.id !== subForm.plan_id && (
                      <button
                        type="button"
                        className="ml-2 text-primary underline"
                        onClick={() => { setSubForm(f => ({ ...f, plan_id: match.id })); recalcAmount(match.id, subForm.member_count); }}
                      >
                        Apply
                      </button>
                    )}
                  </p>
                ) : null;
              })()}
              <p className="text-[10px] text-muted-foreground mt-1">
                Rates come from the sliding scale in Pricing — plans no longer carry a flat per-member rate.
              </p>

            </div>
            <div>
              <Label className="text-xs">Status</Label>
              <Select value={subForm.status} onValueChange={v => setSubForm(f => ({ ...f, status: v }))}>
                <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="trial">Trial</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="past_due">Past Due</SelectItem>
                  <SelectItem value="suspended">Suspended</SelectItem>
                  <SelectItem value="cancelled">Cancelled</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Billable Members</Label>
                <Input type="number" min="0" value={subForm.member_count} onChange={e => { setSubForm(f => ({ ...f, member_count: e.target.value })); recalcAmount(subForm.plan_id, e.target.value); }} className="h-8 text-xs font-mono" />
                {liveCount !== Number(subForm.member_count) && (
                  <button
                    type="button"
                    className="text-[10px] text-primary underline mt-1"
                    onClick={() => { setSubForm(f => ({ ...f, member_count: String(liveCount) })); recalcAmount(subForm.plan_id, String(liveCount)); }}
                  >
                    Use live count ({liveCount}, visitors excluded)
                  </button>
                )}
              </div>
              <div>
                <Label className="text-xs">Amount Due ({clubCcy})</Label>
                <Input type="number" min="0" step="0.01" value={subForm.amount_due} onChange={e => setSubForm(f => ({ ...f, amount_due: e.target.value }))} className="h-8 text-xs font-mono" />
              </div>
            </div>

            {/* Live sliding-scale breakdown */}
            <div className="rounded-md border bg-muted/40 p-2 space-y-1">
              <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">Sliding scale breakdown</p>
              {calc.rows.length === 0 && <p className="text-[11px] text-muted-foreground">No billable members.</p>}
              {calc.rows.map((r, i) => (
                <div key={i} className="flex justify-between text-[11px] font-mono">
                  <span>{r.from}–{r.to} ({r.members}) × {sym}{r.rate.toFixed(2)}</span>
                  <span>{sym}{r.amount.toFixed(2)}</span>
                </div>
              ))}
              {calc.minApplied && (
                <div className="flex justify-between text-[11px] font-mono text-amber-600">
                  <span>Minimum charge applied</span>
                  <span>{sym}{calc.min.toFixed(2)}</span>
                </div>
              )}
              {calc.months > 1 && (
                <div className="flex justify-between text-[11px] font-mono">
                  <span>× {calc.months} months ({cycle === "annual" ? "annual" : "6-monthly"} upfront)</span>
                  <span>{sym}{calc.total.toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between text-[11px] font-semibold border-t pt-1">
                <span>{cycle === "annual" ? "Annual total" : cycle === "biannual" ? "6-month total" : "Monthly total"}</span>
                <span className="font-mono">{sym}{calc.total.toFixed(2)}</span>
              </div>
              {Number(subForm.amount_due) !== calc.total && (
                <button
                  type="button"
                  className="text-[10px] text-primary underline"
                  onClick={() => setSubForm(f => ({ ...f, amount_due: String(calc.total) }))}
                >
                  Apply calculated amount
                </button>
              )}
            </div>

            <div>
              <Label className="text-xs">Trial Ends</Label>
              <Input type="date" value={subForm.trial_ends_at} onChange={e => setSubForm(f => ({ ...f, trial_ends_at: e.target.value }))} className="h-8 text-xs" />
              <p className="text-[10px] text-muted-foreground mt-1">
                First invoice is issued on the 1st of the month after this date.
              </p>
            </div>
          </div>

            );
          })()}
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setEditSub(null)}>Cancel</Button>
            <Button size="sm" onClick={() => editSub && updateSub.mutate({ id: editSub.id, plan_id: subForm.plan_id, status: subForm.status, trial_ends_at: subForm.trial_ends_at || null, member_count: Number(subForm.member_count), amount_due: Number(subForm.amount_due) })} disabled={updateSub.isPending}>
              {updateSub.isPending ? "Saving..." : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <BillingRunPreviewDialog
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        run={preview}
        sending={runBilling.isPending}
        onConfirmSend={() => {
          const label = previewScope.clubLabel ? ` to ${previewScope.clubLabel}` : " to every club in this preview";
          if (confirm(`Generate and email the previewed invoice(s)${label} now?`)) {
            runBilling.mutate({ dryRun: false, subscriptionIds: previewScope.subscriptionIds, clubLabel: previewScope.clubLabel });
          }
        }}
      />
    </div>
  );
}

// ─── All Platform Subscription Invoices (Super Admin view) ───
function AllInvoicesList() {
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<string>(() => {
    const s = new URLSearchParams(window.location.search).get("status");
    return s === "awaiting_eft" ? "awaiting_eft" : "all";
  });
  const [q, setQ] = useState("");
  const [resendingId, setResendingId] = useState<string | null>(null);

  const resendInvoice = useMutation({
    mutationFn: async (invoiceId: string) => {
      setResendingId(invoiceId);
      const { data, error } = await supabase.functions.invoke("resend-subscription-invoice", { body: { invoice_id: invoiceId } });
      if (error) throw error;
      if ((data as any)?.error) throw new Error((data as any).error);
      return data;
    },
    onSuccess: (data: any) => {
      toast.success(`Invoice email sent${data?.recipient ? ` to ${data.recipient}` : ""}`);
      qc.invalidateQueries({ queryKey: ["all-platform-invoices"] });
    },
    onError: (e: any) => toast.error(e.message || "Failed to send invoice email"),
    onSettled: () => setResendingId(null),
  });

  const { data: invoices = [], isLoading, refetch, isFetching } = useQuery({
    queryKey: ["all-platform-invoices"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("platform_subscription_invoices")
        .select("id, invoice_number, status, issued_at, due_date, paid_at, period_start, period_end, plan_name, member_count, total, currency, email_sent_at, email_status, club_id, eft_proof_path, eft_proof_uploaded_at, eft_review_status, eft_review_note, clubs:club_id(name, subdomain)")
        .order("issued_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return data as any[];
    },
  });

  const isAwaitingEft = (i: any) =>
    i.status !== "paid" &&
    i.status !== "void" &&
    (i.eft_review_status === "pending" || (!!i.eft_proof_uploaded_at && i.eft_review_status !== "rejected"));

  const openProof = async (path: string) => {
    const { data, error } = await supabase.storage.from("payment-proofs").createSignedUrl(path, 300);
    if (error || !data?.signedUrl) {
      toast.error(error?.message || "Could not open proof of payment");
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener");
  };

  const reviewEft = useMutation({
    mutationFn: async (vals: { id: string; approve: boolean; note?: string | null }) => {
      const { error } = await (supabase as any).rpc("review_platform_invoice_eft_proof", {
        _invoice_id: vals.id,
        _approve: vals.approve,
        _note: vals.note || null,
      });
      if (error) throw error;
    },
    onSuccess: (_d, vals) => {
      toast.success(vals.approve ? "Invoice marked paid" : "EFT proof rejected");
      qc.invalidateQueries({ queryKey: ["all-platform-invoices"] });
    },
    onError: (e: any) => toast.error(e.message || "Review failed"),
  });

  const filtered = invoices.filter((i) => {
    if (statusFilter === "awaiting_eft") {
      if (!isAwaitingEft(i)) return false;
    } else if (statusFilter !== "all" && i.status !== statusFilter) return false;
    if (q) {
      const s = q.toLowerCase();
      if (!(i.invoice_number?.toLowerCase().includes(s) || i.clubs?.name?.toLowerCase().includes(s))) return false;
    }
    return true;
  });

  const awaitingCount = invoices.filter(isAwaitingEft).length;


  // Group totals by currency — mixing ZAR/USD/EUR into one sum is meaningless.
  type Bucket = { count: number; value: number; paidCount: number; paidValue: number; dueCount: number; dueValue: number };
  const byCcy = new Map<string, Bucket>();
  filtered.forEach((i) => {
    const ccy = (i.currency || SUBSCRIPTION_CURRENCY).toUpperCase();
    const b = byCcy.get(ccy) || { count: 0, value: 0, paidCount: 0, paidValue: 0, dueCount: 0, dueValue: 0 };
    b.count += 1;
    b.value += Number(i.total || 0);
    if (i.status === "paid") { b.paidCount += 1; b.paidValue += Number(i.total || 0); }
    else if (i.status !== "void") { b.dueCount += 1; b.dueValue += Number(i.total || 0); }
    byCcy.set(ccy, b);
  });
  const totalCount = filtered.length;
  const totalPaidCount = Array.from(byCcy.values()).reduce((s, b) => s + b.paidCount, 0);
  const totalDueCount = Array.from(byCcy.values()).reduce((s, b) => s + b.dueCount, 0);

  const symbolFor = (code: string) => ({ ZAR: "R", USD: "$", EUR: "€", GBP: "£" } as Record<string, string>)[code.toUpperCase()] || `${code} `;
  const fmtCcy = (n: number, code = SUBSCRIPTION_CURRENCY) => `${symbolFor(code)}${Number(n || 0).toFixed(2)}`;
  const fmtDate = (d?: string | null) => (d ? new Date(d).toLocaleDateString("en-ZA", { day: "2-digit", month: "short", year: "numeric" }) : "—");
  const perCcyLine = (pick: (b: Bucket) => number) =>
    Array.from(byCcy.entries())
      .filter(([, b]) => pick(b) > 0)
      .map(([c, b]) => fmtCcy(pick(b), c))
      .join(" · ") || fmtCcy(0);

  const statusBadge = (s: string) => {
    const map: Record<string, string> = {
      paid: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300",
      issued: "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300",
      overdue: "bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300",
      void: "bg-muted text-muted-foreground",
      draft: "bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-300",
    };
    return map[s] || "bg-muted text-muted-foreground";
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        <Card className="p-3">
          <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Invoices</div>
          <div className="text-lg font-bold">{totalCount}</div>
          <div className="text-[11px] text-muted-foreground">{perCcyLine(b => b.value)}</div>
        </Card>
        <Card className="p-3">
          <div className="text-[10px] uppercase tracking-wide text-emerald-600">Paid</div>
          <div className="text-lg font-bold text-emerald-600">{totalPaidCount}</div>
          <div className="text-[11px] text-muted-foreground">{perCcyLine(b => b.paidValue)}</div>
        </Card>
        <Card className="p-3">
          <div className="text-[10px] uppercase tracking-wide text-amber-600">Outstanding</div>
          <div className="text-lg font-bold text-amber-600">{totalDueCount}</div>
          <div className="text-[11px] text-muted-foreground">{perCcyLine(b => b.dueValue)}</div>
        </Card>
        <Card className="p-3 flex items-center justify-center">
          <Button size="sm" variant="outline" className="h-8 text-xs w-full" onClick={() => refetch()} disabled={isFetching}>
            {isFetching ? "Refreshing…" : "Refresh"}
          </Button>
        </Card>
      </div>

      <Card className="p-3 space-y-3">
        <div className="flex items-center gap-2 flex-wrap">
          <Input
            placeholder="Search invoice # or club…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="h-8 text-xs max-w-xs"
          />
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-8 text-xs w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="awaiting_eft">EFT to verify{awaitingCount ? ` (${awaitingCount})` : ""}</SelectItem>
              <SelectItem value="issued">Issued</SelectItem>
              <SelectItem value="paid">Paid</SelectItem>
              <SelectItem value="overdue">Overdue</SelectItem>
              <SelectItem value="void">Void</SelectItem>
              <SelectItem value="draft">Draft</SelectItem>
            </SelectContent>
          </Select>
          {awaitingCount > 0 && statusFilter !== "awaiting_eft" && (
            <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => setStatusFilter("awaiting_eft")}>
              {awaitingCount} EFT proof{awaitingCount === 1 ? "" : "s"} awaiting approval
            </Button>
          )}
          <div className="text-[11px] text-muted-foreground ml-auto">{filtered.length} shown</div>
        </div>

        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-xs">Invoice #</TableHead>
                <TableHead className="text-xs">Club</TableHead>
                <TableHead className="text-xs">Plan</TableHead>
                <TableHead className="text-xs text-right">Members</TableHead>
                <TableHead className="text-xs text-right">Total</TableHead>
                <TableHead className="text-xs">Issued</TableHead>
                <TableHead className="text-xs">Due</TableHead>
                <TableHead className="text-xs">Paid</TableHead>
                <TableHead className="text-xs">Status</TableHead>
                <TableHead className="text-xs">EFT proof</TableHead>
                <TableHead className="text-xs">Email</TableHead>
                <TableHead className="text-xs w-[80px]"></TableHead>
              </TableRow>
            </TableHeader>

            <TableBody>
              {isLoading ? (
                <TableRow><TableCell colSpan={12} className="text-center text-muted-foreground py-6">Loading…</TableCell></TableRow>
              ) : filtered.length === 0 ? (
                <TableRow><TableCell colSpan={12} className="text-center text-muted-foreground py-6">No invoices found</TableCell></TableRow>
              ) : (
                filtered.map((inv) => (
                  <TableRow key={inv.id}>
                    <TableCell className="font-mono text-xs">{inv.invoice_number}</TableCell>
                    <TableCell className="text-xs">
                      <div className="font-medium">{inv.clubs?.name || "—"}</div>
                      {inv.clubs?.subdomain && <div className="text-[10px] text-muted-foreground">{inv.clubs.subdomain}</div>}
                    </TableCell>
                    <TableCell className="text-xs">{inv.plan_name}</TableCell>
                    <TableCell className="text-xs text-right">{inv.member_count}</TableCell>
                    <TableCell className="text-xs text-right font-semibold">{fmtCcy(Number(inv.total), inv.currency)}</TableCell>
                    <TableCell className="text-xs">{fmtDate(inv.issued_at)}</TableCell>
                    <TableCell className="text-xs">{fmtDate(inv.due_date)}</TableCell>
                    <TableCell className="text-xs">{fmtDate(inv.paid_at)}</TableCell>
                    <TableCell>
                      {isAwaitingEft(inv) ? (
                        <Badge className="bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300" variant="secondary">
                          EFT to verify
                        </Badge>
                      ) : (
                        <Badge className={statusBadge(inv.status)} variant="secondary">{inv.status}</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-[11px]">
                      {inv.eft_proof_path ? (
                        <div className="space-y-1">
                          <button className="text-primary hover:underline" onClick={() => openProof(inv.eft_proof_path)}>
                            View proof
                          </button>
                          <div className="text-[10px] text-muted-foreground">
                            {fmtDate(inv.eft_proof_uploaded_at)}
                            {inv.eft_review_status && inv.eft_review_status !== "pending" ? ` · ${inv.eft_review_status}` : ""}
                          </div>
                          {isAwaitingEft(inv) && (
                            <div className="flex gap-1">
                              <Button
                                size="sm"
                                className="h-6 text-[10px] px-2"
                                disabled={reviewEft.isPending}
                                onClick={() => {
                                  if (confirm(`Confirm the EFT for ${inv.invoice_number} was received and mark it paid?`))
                                    reviewEft.mutate({ id: inv.id, approve: true });
                                }}
                              >
                                Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-6 text-[10px] px-2"
                                disabled={reviewEft.isPending}
                                onClick={() => {
                                  const note = prompt("Reason for rejecting this proof of payment?") || "";
                                  if (note !== null && note !== "") reviewEft.mutate({ id: inv.id, approve: false, note });
                                }}
                              >
                                Reject
                              </Button>
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-[11px]">
                      {inv.email_sent_at ? (
                        <span className="text-emerald-600">sent {fmtDate(inv.email_sent_at)}</span>
                      ) : (
                        <span className="text-muted-foreground">{inv.email_status || "—"}</span>
                      )}
                    </TableCell>

                    <TableCell className="text-right whitespace-nowrap space-x-1">
                      {inv.status !== "paid" && inv.status !== "void" && inv.status !== "cancelled" && (
                        <Button
                          size="sm"
                          className="h-7 text-[11px] px-2"
                          disabled={reviewEft.isPending}
                          title="The money is in the bank: mark this invoice paid without a proof of payment"
                          onClick={() => {
                            if (confirm(`Mark ${inv.invoice_number} (${inv.clubs?.name ?? "club"}) as paid? Only do this once the money is in the bank account. The club's payment reminder disappears.`))
                              reviewEft.mutate({ id: inv.id, approve: true, note: "Payment received in bank account — marked paid by platform admin" });
                          }}
                        >
                          Mark paid
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px] px-2"
                        disabled={resendingId === inv.id || inv.status === 'void'}
                        onClick={() => resendInvoice.mutate(inv.id)}
                        title="Resend invoice email to club billing address"
                      >
                        {resendingId === inv.id ? "…" : (inv.email_sent_at ? "Resend" : "Send")}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </Card>
    </div>
  );
}

