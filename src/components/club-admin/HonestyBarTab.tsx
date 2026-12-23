import { OrderProcessSwitch } from "@/components/bar/OrderProcessSwitch";
import { useHasPermission } from "@/hooks/use-club-permissions";
import { Checkbox } from "@/components/ui/checkbox";
import { useHasCapability } from "@/hooks/use-club-capabilities";
import { kitFormFrom, kitOptionsFrom, type KitFitDraft } from "@/lib/shop/kit-editor";
import { shopSpecial, specialError } from "@/lib/shop/special-price";
import { useBarTips } from "@/hooks/use-bar-tips";
import { BarStaffPay } from "@/components/bar/BarStaffPay";
import { StaffTips } from "@/components/bar/StaffTips";
import { MemberDebitSwitches } from "@/components/club-admin/bar/MemberDebitSwitches";
import { CounterBookingsSwitch } from "@/components/club-admin/bar/CounterBookingsSwitch";
import { CounterReceiptSwitch } from "@/components/club-admin/bar/CounterReceiptSwitch";
import { useBarImageLibrary, suggestLibraryImages } from "@/lib/bar-image-library";
import { showBarChargeError } from "@/lib/bar-charge-toast";
import { useAccountChargePreview } from "@/hooks/use-account-charge-preview";
import { AccountChargeWarning } from "@/components/bar/AccountChargeWarning";
import { useMemo, useRef, useState } from "react";
import { fromExt } from "@/lib/supabase-ext";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { SetupSteps, SetupStepNav, type SetupStep } from "./setup/SetupSteps";
import { toast } from "sonner";
import { Plus, Trash2, Pencil, Package, ImageIcon, AlertTriangle, PackagePlus, FileText, X, Upload, Sparkles, Loader2, QrCode, ScanBarcode, Search } from "lucide-react";
import { BarQrLabelsDialog } from "./BarQrLabelsDialog";
import { ProductScanDialog } from "@/components/bar/ProductScanDialog";
import { CounterModeCard } from "@/components/bar/CounterModeCard";
import { StockLevelsTab } from "./bar/StockLevelsTab";
import { StockMovementReport } from "./bar/StockMovementReport";
import { CostingTab } from "./bar/CostingTab";
import { bundleCosts, perContainer } from "@/lib/bar-costing";
import { OpenTabsTab } from "./bar/OpenTabsTab";
import { ClosedTabsTab } from "./bar/ClosedTabsTab";
import { CashUpsReport } from "./bar/CashUpsReport";
import { ClosedOrdersTab } from "./bar/ClosedOrdersTab";
import { BarMenuQrDialog } from "@/components/BarMenuQrDialog";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useClubMembers, useUpdateClub, Club } from "@/hooks/use-club";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { format } from "date-fns";
import { useClubCurrency } from "@/hooks/use-currency";
import {
  BAR_CATEGORY_EMOJI,
  barProductEmoji,
  categoriesForDivision,
  useBarCategories,
  useBarDivisions,
} from "@/lib/bar-categories";
import {
  DEFAULT_TOTS_PER_BOTTLE, WEEKDAYS, formatStock, limitingStockLabel, splitUnits, validitySummary, unitsPerSale,
  type InventoryItem, type SpecialComponent,
} from "@/lib/bar-inventory";
import { CategoryManagerDialog } from "./bar/CategoryManagerDialog";
import { ImportItemsDialog } from "./bar/ImportItemsDialog";
import { ComponentPicker } from "./bar/ComponentPicker";
import { categoryLabel } from "@/lib/bar-categories";
import { StockItemPicker } from "./bar/StockItemPicker";
import { PurchaseInvoiceFiles } from "./bar/PurchaseInvoiceFiles";
import { PurchaseOtherLines } from "./bar/PurchaseOtherLines";
import { buildOtherLinesJournal, otherLineAmount, touchedOtherLines, validateOtherLines, type OtherLineInput } from "@/lib/bar/invoice-other-lines";
import { postJournal } from "@/lib/post-journal";
import { useFinancialAccess } from "@/hooks/use-financial-access";
import { useClubGLAccounts } from "@/hooks/use-club-gl-accounts";
import { saveWithInvoiceFiles, openInvoiceFile, type InvoiceFile } from "@/lib/bar-invoice-files";

const SPECIAL_TIME_OPTIONS = Array.from({ length: 96 }, (_, index) =>
  `${String(Math.floor(index / 4)).padStart(2, "0")}:${String((index % 4) * 15).padStart(2, "0")}`,
);

interface BarItem {
  id: string;
  club_id: string;
  name: string;
  price: number;
  category: string;
  division?: string;
  active: boolean;
  sort_order: number;
  image_url?: string | null;
  stock_qty: number;
  low_stock_threshold: number;
  cost_price: number;
  avg_unit_cost?: number | null;
  barcode?: string | null;
  item_kind?: "stock" | "option" | "special" | "made_to_order" | null;
  stock_parent_id?: string | null;
  consume_units?: number | null;
  unit_yield?: number | null;
  unit_label?: string | null;
  stock_unit_label?: string | null;
  stock_units?: number | null;
  sellable?: boolean | null;
  product_group?: string | null;
  variant_label?: string | null;
  archived_at?: string | null;
  valid_from?: string | null;
  valid_to?: string | null;
  valid_days?: number[] | null;
  valid_start_time?: string | null;
  valid_end_time?: string | null;
  allow_negative_stock?: boolean | null;
}

interface BarTabEntry {
  id: string;
  club_id: string;
  club_member_id: string;
  bar_item_id: string;
  quantity: number;
  unit_price: number;
  total: number;
  settled: boolean;
  created_at: string;
  bar_items?: { name: string; category: string };
  club_members?: { name: string };
}

export function HonestyBarTab({ club, clubId }: { club: Club; clubId: string }) {
  const { format: money } = useClubCurrency();
  // Finer Bar permissions (a whole "Bar / POS" grant includes every part).
  const canStock = useHasPermission("bar.stock");
  const canStaff = useHasPermission("bar.staff");
  const canPayroll = useHasPermission("finance.payroll");
  const qc = useQueryClient();
  const { data: tipConfig } = useBarTips(clubId);
  const updateClub = useUpdateClub();
  const { data: members = [] } = useClubMembers(clubId);

  const { data: items = [], isLoading: itemsLoading } = useQuery({
    queryKey: ["bar-items", clubId],
    queryFn: async () => {
      const { data, error } = await fromExt("bar_items")
        .select("*")
        .eq("club_id", clubId)
        .order("sort_order")
        .order("name");
      if (error) throw error;
      return data as BarItem[];
    },
  });


  const { data: madeToOrderSold = [] } = useQuery({
    queryKey: ["bar-made-to-order-sold", clubId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("bar_made_to_order_sold" as any, { _club_id: clubId });
      if (error) throw error;
      return (data ?? []) as { bar_item_id: string; sold_qty: number }[];
    },
    enabled: !!clubId,
  });

  const { data: stockPurchases = [] } = useQuery({
    queryKey: ["bar-stock-purchases", clubId],
    queryFn: async () => {
      const { data, error } = await fromExt("bar_stock_purchases")
        .select("*, bar_items:bar_item_id(name, category)")
        .eq("club_id", clubId)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data as any[];
    },
  });

  // Bar switches save through a bar-scoped server function so members with
  // Bar rights (not only full admins) can change them — and nothing else.
  const [barSaving, setBarSaving] = useState(false);
  const setBarSwitch = async (key: string, value: boolean) => {
    setBarSaving(true);
    try {
      const { error } = await supabase.rpc("set_club_bar_switch" as any, { _club_id: club.id, _key: key, _value: value });
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ["club"] });
      await qc.invalidateQueries({ queryKey: ["my-club"] });
      await qc.invalidateQueries();
    } finally {
      setBarSaving(false);
    }
  };

  const toggleBarEnabled = async () => {
    try {
      await setBarSwitch("honesty_bar_enabled", !club.honesty_bar_enabled);
      toast.success(club.honesty_bar_enabled ? "Self-service bar disabled" : "Self-service bar enabled");
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const enabled = !!club.honesty_bar_enabled;
  const [step, setStep] = useState("items");
  const [report, setReport] = useState("closed-tabs");
  const reportOptions = [
    { id: "closed-tabs", label: "Sales statistics" },
    { id: "closed-orders", label: "Closed tabs" },
    ...(tipConfig?.enabled ? [{ id: "staff-tips", label: "Staff tips" }] : []),
    { id: "open-tabs", label: "Open tabs" },
    { id: "cash-ups", label: "Cash-ups" },
    { id: "stock-movements", label: "Stock movements" },
  ];
  const showReport = (id: string) => step === "reports" && report === id;
  const [qrOpen, setQrOpen] = useState(false);
  const [menuQrOpen, setMenuQrOpen] = useState(false);
  const [qrItemId, setQrItemId] = useState<string | null>(null);
  const openQrLabels = (itemId?: string) => {
    setQrItemId(itemId || null);
    setQrOpen(true);
  };

  const barSteps: SetupStep[] = [
    { id: "items", label: "Items & prices", description: "List everything on sale at the bar with its selling price and current stock — this is the menu customers see when they scan.", complete: items.length > 0 },
    { id: "stock-purchases", label: "Stock purchases", description: "Record supplier invoices so stock levels and bar cost of sales stay accurate.", complete: stockPurchases.length > 0 },
    { id: "stock-levels", label: "Stock levels", description: "See stock on hand on any date and run a stock take to find differences.", complete: items.length > 0 },
    { id: "costing", label: "Costing & margins", description: "Optional average-cost tracking with cost of sales, gross profit and margin.", complete: false },
    { id: "staff", label: "Staff", description: "Staff pay, unpaid tips and on-demand month-end payroll review and processing.", complete: false },
    { id: "reports", label: "Reports", description: "", complete: enabled },
  ].filter((s) => s.id === "stock-purchases" ? canStock : s.id === "staff" ? (canStaff || canPayroll) : true);



  return (
    <div className="space-y-6 mt-4">
      {canStaff && <CounterModeCard clubId={clubId} />}
      <Card className="p-4 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
          <div className="min-w-0">
            <h3 className="font-semibold">Self-service Bar &amp; POS</h3>
            <p className="text-sm text-muted-foreground">
              Let members and visitors buy from the bar without staff assistance. Share one Menu QR for the full
              product list, or print individual Product QR labels for quick item-by-item purchases. Visitors can
              select items and pay by card; members can also charge purchases to their member account.
              Turn it off to set up products and stock without opening the bar to customers.
            </p>
            <p className="text-xs mt-2">
              Status:{" "}
              <span className={enabled ? "text-emerald-600 font-medium" : "text-muted-foreground font-medium"}>
                {enabled
                  ? "Self-service purchasing is live for members and visitors"
                  : "Self-service purchasing is off (admin setup mode)"}
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
            <Switch
              checked={enabled}
              onCheckedChange={toggleBarEnabled}
            />
          </div>
        </div>

        {/* Which checkout options customers may use at this club */}
        <div className="mt-3 pt-3 border-t grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { key: "bar_account_tab_enabled", label: "Add to member account", hint: "Members charge to their tab", defaultOff: false },
            { key: "bar_pay_online_enabled", label: "Pay with card online", hint: "Card checkout via your gateway", defaultOff: false },
            { key: "bar_card_swipe_enabled", label: "Swipe card at the club", hint: "Order sent to the club card machine", defaultOff: false },
            { key: "bar_cash_enabled", label: "Cash at the bar", hint: "Guests can settle their tab in cash", defaultOff: true },
          ].map((opt) => (
            <div key={opt.key} className="flex items-start justify-between gap-2 rounded-md border p-2">
              <div className="min-w-0">
                <p className="text-xs font-medium leading-tight">{opt.label}</p>
                <p className="text-[11px] text-muted-foreground leading-tight">{opt.hint}</p>
              </div>
              <Switch
                disabled={barSaving}
                checked={opt.defaultOff ? (club as any)?.[opt.key] === true : (club as any)?.[opt.key] !== false}
                onCheckedChange={async (v) => {
                  try {
                    await setBarSwitch(opt.key, v);
                    toast.success(`${opt.label} ${v ? "switched on" : "switched off"}`);
                  } catch (err: any) {
                    toast.error(err?.message || `Could not change "${opt.label}"`);
                  }
                }}
              />
            </div>
          ))}
        </div>
        {clubId && <OrderProcessSwitch clubId={clubId} />}
        <div className="mt-3 border-t pt-3 grid sm:grid-cols-2 gap-3">
          {([['tips_enabled', 'Enable tips', tipConfig?.enabled], ['cash_up_enabled', 'Enable cash-up', tipConfig?.cash_up_enabled]] as const).map(([key, label, checked]) => <div key={key} className="flex items-center justify-between gap-3">
            <Label htmlFor={key}>{label}</Label><Switch id={key} checked={checked === true} disabled={barSaving || !tipConfig} onCheckedChange={async value => {
              setBarSaving(true);
              try {
                const { error } = await supabase.rpc("bar_set_tip_switch" as any, { _club_id: clubId, _key: key, _value: value });
                if (error) throw error;
                await qc.invalidateQueries({ queryKey: ["bar-tip-config", clubId] });
                toast.success(`${label} ${value ? "switched on" : "switched off"}`);
              } catch (e) { toast.error(e instanceof Error ? e.message : "Could not save setting"); }
              finally { setBarSaving(false); }
            }} />
          </div>)}
        </div>
        {clubId && <MemberDebitSwitches clubId={clubId} showMemberLimits={(club as any)?.bar_account_tab_enabled !== false} />}
        {clubId && <CounterBookingsSwitch clubId={clubId} />}
        {clubId && <CounterReceiptSwitch clubId={clubId} />}
      </Card>


      <SetupSteps steps={barSteps} value={step} onChange={setStep} />


      {step === "items" && (
        <div className="space-y-4">
          <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-semibold text-sm">Scan-to-pay QR codes</h3>
              <p className="text-xs text-muted-foreground">
                <span className="font-medium text-foreground">Menu QR</span> — one code (poster or screen) that opens
                your full bar/shop menu with the payment options enabled above.{" "}
                <span className="font-medium text-foreground">Product QR labels</span> — a club-specific sticker per
                product so a customer scans straight to that item and buys it in a tap.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => setMenuQrOpen(true)}>
                <QrCode className="w-3.5 h-3.5 mr-1" /> Menu QR
              </Button>
              <Button size="sm" variant="outline" onClick={() => openQrLabels()}>
                <QrCode className="w-3.5 h-3.5 mr-1" /> Product QR labels
              </Button>
              <Button size="sm" variant="outline" onClick={() => setMenuQrOpen(true)}>
                <FileText className="w-3.5 h-3.5 mr-1" /> Poster (PDF)
              </Button>
            </div>
          </Card>
          {enabled && <AdminAddCharge clubId={clubId} items={items} members={members} />}
          <ItemManager clubId={clubId} items={items} soldCounts={new Map(madeToOrderSold.map(row => [row.bar_item_id, Number(row.sold_qty)]))} loading={itemsLoading} onQrLabels={openQrLabels} />
        </div>
      )}

      <BarMenuQrDialog
        open={menuQrOpen}
        onOpenChange={setMenuQrOpen}
        clubId={clubId}
        clubName={club.name}
        subdomain={(club as any).subdomain}
        posterClub={club}
      />

      <BarQrLabelsDialog
        open={qrOpen}
        onOpenChange={setQrOpen}
        clubId={clubId}
        clubName={club.name}
        subdomain={(club as any).subdomain}
        items={items}
        focusItemId={qrItemId}
      />



      {canStock && step === "stock-purchases" && (
        <div className="space-y-4">
          <PurchaseInvoice clubId={clubId} items={items} />

          <Card className="p-6 space-y-4">
            <h3 className="font-semibold">Recent Stock Purchases</h3>
            <p className="text-sm text-muted-foreground">Recorded supplier invoices and stock restocking.</p>

            {stockPurchases.length === 0 ? (
              <p className="text-sm text-muted-foreground">No stock purchases recorded yet.</p>
            ) : (
              <div className="space-y-2">
                {stockPurchases.slice(0, 20).map((p: any) => (
                  <div key={p.id} className="flex items-center justify-between rounded-lg border p-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium truncate">{p.supplier || "Supplier"} {p.invoice_number ? `#${p.invoice_number}` : ""}</p>
                      <p className="text-xs text-muted-foreground truncate">
                        {p.quantity}× {p.bar_items?.name || "Item"} @ {money(Number(p.unit_cost))} · {format(new Date(p.created_at), "dd MMM yyyy")}
                        {p.payment_method ? ` · ${p.payment_method}` : ""}
                      </p>
                      {(p.invoice_files as InvoiceFile[] | undefined)?.map((file, index) => (
                        <Button key={file.path} variant="link" size="sm" className="h-auto max-w-full p-0 text-xs" title={file.name} onClick={() => openInvoiceFile(file).catch(error => toast.error(error.message || "Could not open invoice"))}>
                          <FileText className="mr-1 h-3 w-3 shrink-0" />View invoice{p.invoice_files.length > 1 ? ` ${index + 1}` : ""}
                        </Button>
                      ))}
                    </div>
                    <Badge variant="secondary" className="text-xs">{money(Number(p.total_cost))}</Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {step === "stock-levels" && <StockLevelsTab clubId={clubId} />}

      {step === "costing" && <CostingTab clubId={clubId} />}

      {(canStaff || canPayroll) && step === "staff" && <BarStaffPay clubId={clubId} />}

      {step === "reports" && <div className="flex flex-wrap gap-1" role="group" aria-label="Choose report">{reportOptions.map(r => <Button key={r.id} size="sm" variant={report === r.id ? "default" : "outline"} aria-pressed={report === r.id} onClick={() => setReport(r.id)}>{r.label}</Button>)}</div>}
      {showReport("open-tabs") && <OpenTabsTab clubId={clubId} />}
      {showReport("cash-ups") && <CashUpsReport clubId={clubId} />}
      {showReport("stock-movements") && <StockMovementReport clubId={clubId} />}
      {showReport("closed-tabs") && <ClosedTabsTab clubId={clubId} />}
      {showReport("staff-tips") && tipConfig?.enabled && <StaffTips clubId={clubId} />}

      {showReport("closed-orders") && <ClosedOrdersTab clubId={clubId} />}

      <SetupStepNav steps={barSteps} value={step} onChange={setStep} />

    </div>
  );
}


// Nelspruit's T-shirt sizes and measurement charts as the starting point; clubs edit as needed.
const DEFAULT_KIT_FITS: KitFitDraft[] = [
  { key: "mens", label: "Men's", sizes: "XS, S, M, L, XL, 2XL, 3XL, 4XL, 5XL", chart: [["XS", 49.7, 99.4, 68.1, 20.9], ["S", 53.7, 107.4, 72.1, 22.9], ["M", 56.4, 112.8, 74.3, 23.7], ["L", 59.4, 118.8, 76.3, 24.8], ["XL", 63.1, 126.2, 78.7, 25.7], ["2XL", 67.5, 135.0, 80.5, 27.9], ["3XL", 73.6, 147.2, 86.4, 29.4], ["4XL", 75.5, 151.0, 83.9, 29.9], ["5XL", 80.2, 160.4, 86.4, 30.9]] },
  { key: "ladies", label: "Ladies'", sizes: "S, M, L, XL, 2XL, 3XL, 4XL", chart: [["S", 48.8, 97.6, 67.5, 17.3], ["M", 51.3, 102.6, 69.8, 17.2], ["L", 54.9, 109.8, 72.1, 19.4], ["XL", 59.8, 119.6, 74.9, 19.5], ["2XL", 64.3, 128.6, 77.2, 20.6], ["3XL", 67.4, 134.8, 78.6, 21.5], ["4XL", 70.5, 141.0, 81.1, 24.2]] },
];

/* ─── Item Manager: products, variants, selling options, specials ─── */
type ItemKind = "stock" | "option" | "special" | "made_to_order";
interface ComponentLine { component_item_id: string; quantity: string }

const emptyForm = (division = "bar", category = "") => ({
  name: "", price: "", category, division, image_url: "", low_stock_threshold: "5", cost_price: "",
  opening_stock: "0", open_units: "0", barcode: "",
  item_kind: "stock" as ItemKind, unit_yield: "1", unit_label: "tot", stock_unit_label: "bottle", stock_measure: "count" as "count" | "bottle" | "volume", opening_litres: "0", sellable: true,
  product_group: "", variant_label: "", stock_parent_id: "", consume_units: "1",
  valid_from: "", valid_to: "", valid_days: [] as number[], valid_start_time: "", valid_end_time: "",
  allow_negative: "default" as "default" | "allow" | "block",
  kit_on: false, kit_note: "", kit_back_name: true, kit_fits: [] as KitFitDraft[], kit_raw: null as Record<string, unknown> | null,
  special_price: "", special_until: "",
});

function ItemManager({ clubId, items: allItems, soldCounts, loading, onQrLabels }: { clubId: string; items: BarItem[]; soldCounts: Map<string, number>; loading: boolean; onQrLabels?: (itemId?: string) => void }) {
  const { format: money, symbol: cur } = useClubCurrency();
  const qc = useQueryClient();
  const canPrices = useHasPermission("bar.prices");
  const kitEnabled = useHasCapability("club_kit", clubId);
  const [adding, setAdding] = useState(false);
  const [editItem, setEditItem] = useState<BarItem | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [search, setSearch] = useState("");
  const [barcodeScanOpen, setBarcodeScanOpen] = useState(false);
  const [catManagerOpen, setCatManagerOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const { data: customCategories = [] } = useBarCategories(clubId);
  const { data: costingSettings } = useQuery({
    queryKey: ["bar-costing-settings-list", clubId],
    queryFn: async () => {
      const { data, error } = await fromExt("club_bar_settings")
        .select("costing_enabled")
        .eq("club_id", clubId)
        .maybeSingle();
      if (error) throw error;
      return data as { costing_enabled: boolean | null } | null;
    },
    enabled: !!clubId,
  });
  const costingOn = !!costingSettings?.costing_enabled;
  const { divisions } = useBarDivisions(clubId);
  const [form, setForm] = useState(emptyForm());
  const [components, setComponents] = useState<ComponentLine[]>([]);
  // Search narrows the list below (display only — saving, counts and stock are untouched).
  const items = useMemo(() => {
    const base = allItems.filter(i => showArchived || !i.archived_at);
    const terms = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length === 0) return base;
    return base.filter(i => {
      const hay = [
        i.name,
        categoryLabel(customCategories, i.category),
        i.category,
        i.product_group ?? "",
        i.variant_label ?? "",
        i.division ?? "",
        i.barcode ?? "",
      ].join(" ").toLowerCase();
      return terms.every(t => hay.includes(t));
    });
  }, [allItems, showArchived, search, customCategories]);
  const liveItems = allItems.filter(i => !i.archived_at);
  const stockItems = liveItems.filter(i => (i.item_kind || "stock") === "stock" && (i.division || "bar") === (form.division || "bar"));
  const formCategories = categoriesForDivision(customCategories, form.division);
  const yieldN = Math.max(1, parseInt(form.unit_yield) || 1);

  const { data: allComponents = [] } = useQuery({
    queryKey: ["bar-special-components", clubId],
    queryFn: async () => {
      const { data, error } = await fromExt("bar_special_components").select("special_item_id, component_item_id, quantity").eq("club_id", clubId);
      if (error) throw error;
      return data as SpecialComponent[];
    },
  });

  const resetForm = () => {
    const div = divisions[0]?.key || "bar";
    setForm(emptyForm(div, categoriesForDivision(customCategories, div)[0]?.value || "other"));
    setComponents([]);
  };

  const openEdit = (item: BarItem) => {
    setEditItem(item);
    const y = Math.max(1, item.unit_yield || 1);
    const { whole, open } = splitUnits(item.stock_units ?? item.stock_qty, y);
    setForm({
      ...emptyForm(item.division || "bar", item.category),
      name: item.name, price: String(item.price), image_url: item.image_url || "",
      low_stock_threshold: String(item.low_stock_threshold), cost_price: item.cost_price ? String(item.cost_price) : "",
      opening_stock: String(whole), open_units: String(open), barcode: item.barcode ?? "",
      item_kind: (item.item_kind || "stock") as ItemKind, unit_yield: String(y),
      unit_label: item.unit_label || "tot", stock_unit_label: item.stock_unit_label || "bottle",
      stock_measure: ((item as { stock_measure?: string }).stock_measure as "count" | "bottle" | "volume") || (y > 1 ? "bottle" : "count"),
      opening_litres: String((item.stock_units ?? 0) / y),
      sellable: item.sellable !== false, product_group: item.product_group || "", variant_label: item.variant_label || "",
      stock_parent_id: item.stock_parent_id || "", consume_units: String(item.consume_units || 1),
      valid_from: item.valid_from || "", valid_to: item.valid_to || "", valid_days: item.valid_days || [],
      valid_start_time: (item.valid_start_time || "").slice(0, 5), valid_end_time: (item.valid_end_time || "").slice(0, 5),
      allow_negative: item.allow_negative_stock === true ? "allow" : item.allow_negative_stock === false ? "block" : "default",
      ...kitFormFrom((item as { order_options?: unknown }).order_options),
      special_price: shopSpecial((item as { order_options?: unknown }).order_options)?.price.toString() ?? "",
      special_until: shopSpecial((item as { order_options?: unknown }).order_options)?.until ?? "",
    });
    setComponents(allComponents.filter(c => c.special_item_id === item.id)
      .map(c => ({ component_item_id: c.component_item_id, quantity: String(c.quantity) })));
  };

  const buildPayload = () => {
    const base: Record<string, unknown> = {
      name: form.name.trim(), price: parseFloat(form.price) || 0, category: form.category, division: form.division,
      image_url: form.image_url.trim() || null, low_stock_threshold: parseInt(form.low_stock_threshold) || 0,
      cost_price: parseFloat(form.cost_price) || 0, barcode: form.barcode.trim() || null,
      item_kind: form.item_kind, product_group: form.product_group.trim() || null, variant_label: form.variant_label.trim() || null,
      stock_parent_id: null, consume_units: 1, unit_yield: 1, sellable: true,
      valid_from: null, valid_to: null, valid_days: null, valid_start_time: null, valid_end_time: null,
      allow_negative_stock: form.allow_negative === "allow" ? true : form.allow_negative === "block" ? false : null,
    };
    if (form.item_kind === "stock") {
      Object.assign(base, {
        unit_yield: yieldN, sellable: form.sellable,
        unit_label: yieldN > 1 ? form.unit_label.trim() || "tot" : null,
        stock_unit_label: yieldN > 1 ? form.stock_unit_label.trim() || "bottle" : null,
        stock_measure: form.stock_measure === "volume" ? "volume" : yieldN > 1 ? "bottle" : "count",
        stock_units: form.stock_measure === "volume"
          ? Math.max(0, Math.round((parseFloat(form.opening_litres) || 0) * yieldN))
          : (parseInt(form.opening_stock) || 0) * yieldN + (yieldN > 1 ? Math.min(yieldN - 1, parseInt(form.open_units) || 0) : 0),
      });
    } else if (form.item_kind === "option") {
      Object.assign(base, { stock_parent_id: form.stock_parent_id || null, consume_units: Math.max(1, parseInt(form.consume_units) || 1) });
    } else if (form.item_kind === "special") {
      Object.assign(base, {
        valid_from: form.valid_from || null, valid_to: form.valid_to || null,
        valid_days: form.valid_days.length ? form.valid_days : null,
        valid_start_time: form.valid_start_time || null, valid_end_time: form.valid_end_time || null,
      });
    }
    // Club Kit: only touch order_options when the club uses Club Kit, so
    // other clubs' items are never changed; existing size charts are kept.
    if (kitEnabled) {
      const options = form.item_kind === "made_to_order" && form.kit_on ? kitOptionsFrom(form) : null;
      base.order_options = options ? { ...options, special: form.special_price && form.special_until ? { price: Number(form.special_price), until: form.special_until } : null } : null;
    }
    return base;
  };

  const saveComponents = async (specialId: string) => {
    const wanted = components.filter(c => c.component_item_id && parseInt(c.quantity) > 0);
    const { error: delErr } = await fromExt("bar_special_components").delete().eq("special_item_id", specialId);
    if (delErr) throw delErr;
    if (wanted.length) {
      const merged = new Map<string, number>();
      wanted.forEach(c => merged.set(c.component_item_id, (merged.get(c.component_item_id) || 0) + parseInt(c.quantity)));
      const { error } = await fromExt("bar_special_components").insert(
        [...merged].map(([component_item_id, quantity]) => ({ club_id: clubId, special_item_id: specialId, component_item_id, quantity })),
      );
      if (error) throw error;
    }
  };

  const handleSave = async () => {
    if (!form.name.trim()) return toast.error("Give the item a name");
    if (kitEnabled && form.kit_on) {
      const error = specialError(Number(form.price), form.special_price, form.special_until);
      if (error) return toast.error(error);
    }
    if (form.item_kind !== "stock" || form.sellable) { if (!form.price) return toast.error("Enter a selling price"); }
    if (form.item_kind === "option" && !form.stock_parent_id) return toast.error("Choose the stock product this option sells from");
    if (form.item_kind === "special" && !components.some(c => c.component_item_id && parseInt(c.quantity) > 0))
      return toast.error("Add at least one component to the special");
    try {
      const payload = buildPayload();
      let id = editItem?.id;
      if (editItem) {
        const { error } = await fromExt("bar_items").update(payload).eq("id", editItem.id);
        if (error) throw error;
      } else {
        const { data, error } = await fromExt("bar_items").insert({ ...payload, club_id: clubId, sort_order: allItems.length }).select("id").single();
        if (error) throw error;
        id = (data as any).id;
      }
      if (form.item_kind === "special" && id) await saveComponents(id);
      toast.success(editItem ? "Item updated" : "Item added");
      setAdding(false); setEditItem(null); resetForm();
      qc.invalidateQueries({ queryKey: ["bar-items"] });
      qc.invalidateQueries({ queryKey: ["bar-special-components", clubId] });
    } catch (e: any) {
      toast.error(e?.message || "Could not save item");
    }
  };

  /** Items with sales or purchase history can't be deleted — archive them instead. */
  const handleDelete = async (item: BarItem) => {
    if (!confirm(`Remove "${item.name}"? Items with sales history are archived instead so records stay intact.`)) return;
    const { error } = await fromExt("bar_items").delete().eq("id", item.id);
    if (!error) { toast.success("Item removed"); qc.invalidateQueries({ queryKey: ["bar-items"] }); return; }
    const { error: e2 } = await fromExt("bar_items").update({ archived_at: new Date().toISOString(), active: false }).eq("id", item.id);
    if (e2) toast.error(e2.message);
    else { toast.success("Item archived — its sales history is kept"); qc.invalidateQueries({ queryKey: ["bar-items"] }); }
  };

  const handleRestore = async (item: BarItem) => {
    const { error } = await fromExt("bar_items").update({ archived_at: null, active: true }).eq("id", item.id);
    if (error) toast.error(error.message); else qc.invalidateQueries({ queryKey: ["bar-items"] });
  };

  const handleToggleActive = async (id: string, active: boolean) => {
    const { error } = await fromExt("bar_items").update({ active: !active }).eq("id", id);
    if (error) toast.error(error.message);
    else qc.invalidateQueries({ queryKey: ["bar-items"] });
  };

  const byId = new Map(allItems.map(i => [i.id, i as unknown as InventoryItem]));
  // Special components come from the same division as the special — a Spirits
  // (bar) special must never offer shop products like racquets or shoes.
  const componentChoices = liveItems.filter(i => (i.item_kind || "stock") !== "special" && i.id !== editItem?.id
    && (i.division || "bar") === (form.division || "bar"));
  const specials = items.filter(i => i.item_kind === "special");

  /** Plain-language description of what one sale of a special consumes for a component line. */
  const componentHint = (componentId: string, qty: number): string => {
    const ci = byId.get(componentId);
    if (!ci || qty <= 0) return "";
    const root = ci.stock_parent_id ? byId.get(ci.stock_parent_id) : ci;
    if (!root) return "";
    const units = qty * unitsPerSale(ci);
    const label = root.unit_label || "unit";
    const measure = (root as { stock_measure?: string }).stock_measure;
    if (measure === "volume") {
      const serv = ci.item_kind === "option" ? ` (${qty} serving${qty > 1 ? "s" : ""})` : "";
      return `Uses ${units} ml = ${(units / 1000).toFixed(2)} L of ${root.name}${serv}`;
    }
    if ((root.unit_yield || 1) > 1) {
      const warn = ci.item_kind !== "option" ? " — whole bottles; pick the Single option to count tots" : "";
      return `Uses ${units} ${label}${units > 1 ? "s" : ""} of ${root.name} (${root.unit_yield} per ${root.stock_unit_label || "bottle"})${warn}`;
    }
    return `Uses ${units} × ${root.name}`;
  };
  const recipeSummary = (specialId: string) =>
    allComponents.filter(c => c.special_item_id === specialId)
      .map(c => componentHint(c.component_item_id, c.quantity).replace(/^Uses /, "").replace(/ —.*$/, ""))
      .filter(Boolean).join(" + ") || "No components yet";
  const draftBundleCosts = bundleCosts(components.map(component => ({ component_item_id: component.component_item_id, quantity: Number(component.quantity) })), allItems);

  const itemForm = (
    <div className="space-y-3">
      <div>
        <Label className="text-xs">What is this?</Label>
        <Select value={form.item_kind} onValueChange={v => setForm(p => ({ ...p, item_kind: v as ItemKind }))} disabled={!!editItem}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="stock">Product — holds stock (beer, Buddy, balls, shoes, a spirit bottle)</SelectItem>
            <SelectItem value="option">Selling option — sold from a product's stock (Single / Double tot)</SelectItem>
            <SelectItem value="special">Special / combo — a bundle of products at one price</SelectItem>
            <SelectItem value="made_to_order">Made to order — food you prepare (burgers, chips); no stock levels</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div>
          <Label className="text-xs">Name</Label>
          <Input value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))}
            placeholder={form.item_kind === "special" ? "e.g. Friday Night Special" : form.item_kind === "option" ? "e.g. Klipdrift · Double" : "e.g. Castle Lite"} />
        </div>
        <div>
          <Label className="text-xs">Sell price ({cur}){form.item_kind === "stock" && !form.sellable ? " — not sold directly" : ""}</Label>
          <Input type="number" min={0} step={0.5} value={form.price} onChange={e => setForm(p => ({ ...p, price: e.target.value }))} placeholder="0.00" />
        </div>
        {kitEnabled && form.item_kind === "made_to_order" && form.kit_on && <>
          <div>
            <Label className="text-xs" htmlFor="shop-special-price">Special price ({cur})</Label>
            <Input id="shop-special-price" type="number" min={0} step={0.01} value={form.special_price} onChange={e => setForm(p => ({ ...p, special_price: e.target.value }))} />
          </div>
          <div>
            <Label className="text-xs" htmlFor="shop-special-until">Special ends on (inclusive)</Label>
            <Input id="shop-special-until" type="date" value={form.special_until} onChange={e => setForm(p => ({ ...p, special_until: e.target.value }))} />
          </div>
        </>}
        <div>
          <Label className="text-xs">Division</Label>
          <Select value={form.division} onValueChange={div => setForm(p => {
            const cats = categoriesForDivision(customCategories, div);
            return { ...p, division: div, category: cats.some(c => c.value === p.category) ? p.category : cats[0]?.value || "other" };
          })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{divisions.map(d => <SelectItem key={d.key} value={d.key}>{d.label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs">Category</Label>
          <Select value={form.category} onValueChange={v => setForm(p => ({
            ...p, category: v,
            // Restaurant food is prepared to order — default to the no-stock kind.
            item_kind: !editItem && v === "restaurant" ? "made_to_order" : p.item_kind,
          }))}>
            <SelectTrigger><SelectValue placeholder="Choose" /></SelectTrigger>
            <SelectContent>{formCategories.map(c => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>

      {form.item_kind === "stock" && (
        <div className="rounded-md border p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium">Sold by measure (e.g. spirits by the tot)</p>
              <p className="text-[11px] text-muted-foreground">Leave at 1 for items sold one-for-one.</p>
            </div>
            <Button type="button" size="sm" variant="outline" className="h-7 text-xs"
              onClick={() => setForm(p => ({ ...p, stock_measure: "bottle", unit_yield: String(DEFAULT_TOTS_PER_BOTTLE), unit_label: "tot", stock_unit_label: "bottle", sellable: false }))}>
              Spirit (bottle → tots)
            </Button>
            <Button type="button" size="sm" variant="outline" className="h-7 text-xs"
              onClick={() => setForm(p => ({ ...p, stock_measure: "volume", unit_yield: "1000", unit_label: "ml", stock_unit_label: "litre", sellable: false }))}>
              Bulk mixer (litres)
            </Button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <Label className="text-[11px]">Measures per {form.stock_unit_label || "unit"}</Label>
              <Input type="number" min={1} max={1000} value={form.unit_yield} onChange={e => setForm(p => ({ ...p, unit_yield: e.target.value }))} />
            </div>
            {yieldN > 1 && (
              <>
                <div>
                  <Label className="text-[11px]">Stock unit</Label>
                  <Input value={form.stock_unit_label} onChange={e => setForm(p => ({ ...p, stock_unit_label: e.target.value }))} />
                </div>
                <div>
                  <Label className="text-[11px]">Measure</Label>
                  <Input value={form.unit_label} onChange={e => setForm(p => ({ ...p, unit_label: e.target.value }))} />
                </div>
              </>
            )}
          </div>
          <div className="flex items-center justify-between">
            <Label className="text-xs">Sell this product directly (e.g. by the whole {form.stock_unit_label || "item"})</Label>
            <Switch checked={form.sellable} onCheckedChange={v => setForm(p => ({ ...p, sellable: v }))} />
          </div>
          {yieldN > 1 && form.stock_measure !== "volume" && (
            <p className="text-[11px] text-muted-foreground">Set tots per bottle for this spirit (e.g. 28 or 30). After saving, add Single (1) / Double (2) as "Selling option" items.</p>
          )}
          {form.stock_measure === "volume" && (
            <p className="text-[11px] text-muted-foreground">Stock is kept in litres (any bottle size). After saving, add a "Selling option" such as Glass that uses e.g. 250 ml (= 4 servings per litre).</p>
          )}
        </div>
      )}

      {form.item_kind !== "made_to_order" && (
        <div>
          <Label className="text-xs">When stock runs out</Label>
          <Select value={form.allow_negative} onValueChange={v => setForm(p => ({ ...p, allow_negative: v as "default" | "allow" | "block" }))}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="default">Club default (Stock levels page setting)</SelectItem>
              <SelectItem value="allow">Always allow — this item may sell below zero</SelectItem>
              <SelectItem value="block">Always block — never sell this item below zero</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-[11px] text-muted-foreground mt-1">
            Overrides the club-wide "Allow selling below zero" switch for this item only.
          </p>
        </div>
      )}


      {form.item_kind === "stock" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div className={form.stock_measure === "volume" ? "hidden" : ""}>
            <Label className="text-xs">{editItem ? "Stock on hand" : "Opening stock"} ({yieldN > 1 ? `full ${form.stock_unit_label}s` : "units"})</Label>
            <Input type="number" min={0} value={form.opening_stock} onChange={e => setForm(p => ({ ...p, opening_stock: e.target.value }))} />
          </div>
          {form.stock_measure === "volume" ? (
            <div>
              <Label className="text-xs">Litres on hand (e.g. 5.5)</Label>
              <Input type="number" min={0} step={0.1} value={form.opening_litres} onChange={e => setForm(p => ({ ...p, opening_litres: e.target.value }))} />
            </div>
          ) : yieldN > 1 ? (
            <div>
              <Label className="text-xs">+ open {form.stock_unit_label} ({form.unit_label}s left, 0–{yieldN - 1})</Label>
              <Input type="number" min={0} max={yieldN - 1} value={form.open_units} onChange={e => setForm(p => ({ ...p, open_units: e.target.value }))} />
            </div>
          ) : (
            <div>
              <Label className="text-xs">Min stock level</Label>
              <Input type="number" min={0} value={form.low_stock_threshold} onChange={e => setForm(p => ({ ...p, low_stock_threshold: e.target.value }))} />
            </div>
          )}
          <div>
            <Label className="text-xs">Cost price per {yieldN > 1 ? form.stock_unit_label : "unit"} ({cur})</Label>
            <Input type="number" min={0} step={0.01} value={form.cost_price} onChange={e => setForm(p => ({ ...p, cost_price: e.target.value }))} placeholder="0.00" />
          </div>
          <div>
            <Label className="text-xs" htmlFor="item-average-cost">Average cost price per {yieldN > 1 ? form.stock_unit_label : "unit"} ({cur})</Label>
            <Input id="item-average-cost" readOnly aria-readonly="true"
              value={perContainer(editItem?.avg_unit_cost, editItem?.unit_yield || 1)?.toFixed(2) ?? ""}
              placeholder="Not recorded" className="bg-muted tabular-nums" />
          </div>
          <div>
            <Label className="text-xs">Product barcode (optional)</Label>
            <div className="flex gap-1.5">
              <Input value={form.barcode} onChange={e => setForm(p => ({ ...p, barcode: e.target.value }))} inputMode="numeric" className="flex-1" />
              <Button type="button" variant="outline" size="icon" title="Scan barcode with camera" onClick={() => setBarcodeScanOpen(true)}>
                <ScanBarcode className="w-4 h-4" />
              </Button>
            </div>
          </div>
          <div>
            <Label className="text-xs">Variant of (optional)</Label>
            <Input value={form.product_group} onChange={e => setForm(p => ({ ...p, product_group: e.target.value }))} placeholder="e.g. Asics Gel Court Hunter" />
          </div>
          <div>
            <Label className="text-xs">Variant (size / model / colour)</Label>
            <Input value={form.variant_label} onChange={e => setForm(p => ({ ...p, variant_label: e.target.value }))} placeholder="e.g. UK 9" />
          </div>
        </div>
      )}

      {kitEnabled && form.item_kind === "made_to_order" && (
        <div className="rounded-md border p-2.5 space-y-2">
          <label className="flex items-center gap-2 text-xs font-medium">
            <Checkbox checked={form.kit_on} onCheckedChange={v => setForm(p => ({ ...p, kit_on: !!v, kit_fits: p.kit_fits.length ? p.kit_fits : DEFAULT_KIT_FITS, kit_note: p.kit_note || "Club logo on the front, your name on the back." }))} />
            Club Kit item — members choose fit, size and name in the Club shop
          </label>
          {form.kit_on && (
            <>
              <div>
                <Label className="text-xs">Short description</Label>
                <Input value={form.kit_note} onChange={e => setForm(p => ({ ...p, kit_note: e.target.value }))} placeholder="Club logo on the front, your name on the back." />
              </div>
              <label className="flex items-center gap-2 text-xs">
                <Checkbox checked={form.kit_back_name} onCheckedChange={v => setForm(p => ({ ...p, kit_back_name: !!v }))} />
                Ask for a name on the back
              </label>
              {form.kit_fits.map((f, i) => (
                <div key={i} className="grid grid-cols-[1fr_2fr_auto] gap-2 items-end">
                  <div>
                    <Label className="text-xs">Fit</Label>
                    <Input value={f.label} onChange={e => setForm(p => ({ ...p, kit_fits: p.kit_fits.map((x, j) => j === i ? { ...x, label: e.target.value } : x) }))} placeholder="Men's" />
                  </div>
                  <div>
                    <Label className="text-xs">Sizes (comma separated)</Label>
                    <Input value={f.sizes} onChange={e => setForm(p => ({ ...p, kit_fits: p.kit_fits.map((x, j) => j === i ? { ...x, sizes: e.target.value } : x) }))} placeholder="S, M, L, XL" />
                  </div>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setForm(p => ({ ...p, kit_fits: p.kit_fits.filter((_, j) => j !== i) }))}>Remove</Button>
                </div>
              ))}
              <Button type="button" variant="outline" size="sm" onClick={() => setForm(p => ({ ...p, kit_fits: [...p.kit_fits, { key: "", label: "", sizes: "" }] }))}>Add fit</Button>
              <p className="text-[11px] text-muted-foreground">Orders go on the member's bar tab. Download the printer list from Club shop → Club orders.</p>
            </>
          )}
        </div>
      )}

      {form.item_kind === "made_to_order" && (
        <div>
          <Label className="text-xs">Cost price per serving ({cur})</Label>
          <Input type="number" min={0} step={0.01} value={form.cost_price} onChange={e => setForm(p => ({ ...p, cost_price: e.target.value }))} placeholder="0.00" />
          <p className="text-[11px] text-muted-foreground mt-1">
            What one serving roughly costs you to make. Used on the income statement for cost of sales — leaving it 0 shows those sales as provisional.
          </p>
        </div>
      )}

      {form.item_kind === "option" && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-md border p-2.5">
          <div className="sm:col-span-3">
            <Label className="text-xs">Sells from product</Label>
            <Select value={form.stock_parent_id} onValueChange={v => {
              const parent = stockItems.find(i => i.id === v);
              setForm(p => ({ ...p, stock_parent_id: v, product_group: p.product_group || parent?.name.replace(/\s*\d+\s*ml$/i, "") || "",
                division: parent?.division || p.division, category: parent?.category || p.category }));
            }}>
              <SelectTrigger><SelectValue placeholder="Choose the stock product" /></SelectTrigger>
              <SelectContent>{stockItems.map(i => <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Uses ({stockItems.find(i => i.id === form.stock_parent_id)?.unit_label || "units"})</Label>
            <Input type="number" min={1} value={form.consume_units} onChange={e => setForm(p => ({ ...p, consume_units: e.target.value }))} />
            {stockItems.find(i => i.id === form.stock_parent_id)?.unit_label === "ml" && (
              <p className="text-[10px] text-muted-foreground mt-0.5">= {(1000 / Math.max(1, parseInt(form.consume_units) || 1)).toFixed(1)} servings per litre</p>
            )}
          </div>
          <div>
            <Label className="text-xs">Button label</Label>
            <Input value={form.variant_label} onChange={e => setForm(p => ({ ...p, variant_label: e.target.value }))} placeholder="Single / Double" />
          </div>
          <div>
            <Label className="text-xs">Shown as</Label>
            <Input value={form.product_group} onChange={e => setForm(p => ({ ...p, product_group: e.target.value }))} placeholder="Klipdrift Brandy" />
          </div>
        </div>
      )}

      {form.item_kind === "special" && (
        <div className="space-y-2 rounded-md border p-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div><Label htmlFor="bundle-current-cost" className="text-xs">Calculated bundle cost ({cur})</Label>
              <Input id="bundle-current-cost" readOnly value={draftBundleCosts.current?.toFixed(2) ?? ""} placeholder="Component cost missing" className="bg-muted tabular-nums" /></div>
            <div><Label htmlFor="bundle-average-cost" className="text-xs">Average bundle cost ({cur})</Label>
              <Input id="bundle-average-cost" readOnly value={draftBundleCosts.average?.toFixed(2) ?? ""} placeholder="Component average missing" className="bg-muted tabular-nums" /></div>
          </div>
          <p className="text-xs font-medium">Components (stock is deducted from these when the special is sold)</p>
          <p className="text-[11px] text-muted-foreground">The special holds no stock of its own. For spirits pick the tot option (e.g. "Klipdrift · Single") and enter the number of tots; for mixers pick the glass/serving option or a can.</p>
          {components.map((c, idx) => (
            <div key={idx} className="space-y-0.5">
            <div className="grid grid-cols-[1fr_70px_32px] gap-2">
              <ComponentPicker
                items={componentChoices}
                value={c.component_item_id}
                onChange={v => setComponents(prev => prev.map((x, i) => i === idx ? { ...x, component_item_id: v } : x))}
                placeholder="Product or option"
                categoryLabel={v => categoryLabel(customCategories, v)}
                categoryEmoji={v => BAR_CATEGORY_EMOJI[v || ""] || "📦"}
              />
              <Input type="number" min={1} className="h-8 text-xs" aria-label="Quantity per sale" value={c.quantity} onChange={e => setComponents(prev => prev.map((x, i) => i === idx ? { ...x, quantity: e.target.value } : x))} />
              <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Remove component" onClick={() => setComponents(prev => prev.filter((_, i) => i !== idx))}><X className="w-3 h-3" /></Button>
            </div>
            {c.component_item_id && <p className="text-[10px] text-muted-foreground">{componentHint(c.component_item_id, parseInt(c.quantity) || 0)}</p>}
            </div>
          ))}
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setComponents(prev => [...prev, { component_item_id: "", quantity: "1" }])}>
            <Plus className="w-3 h-3 mr-1" />Add component
          </Button>
          <p className="text-xs font-medium pt-2">When is it available? (leave blank for always)</p>
          <div className="grid grid-cols-2 gap-2">
            <div><Label className="text-[11px]">From date</Label><Input type="date" value={form.valid_from} onChange={e => setForm(p => ({ ...p, valid_from: e.target.value }))} /></div>
            <div><Label className="text-[11px]">To date</Label><Input type="date" value={form.valid_to} onChange={e => setForm(p => ({ ...p, valid_to: e.target.value }))} /></div>
            {(["valid_start_time", "valid_end_time"] as const).map((field, index) => {
              const label = index === 0 ? "From time" : "To time";
              const currentTime = form[field].slice(0, 5);
              return (
                <div key={field} className="min-w-0">
                  <Label htmlFor={`special-${field}`} className="text-[11px]">{label}</Label>
                  <Select value={currentTime || "any"} onValueChange={value => setForm(p => ({ ...p, [field]: value === "any" ? "" : value }))}>
                    <SelectTrigger id={`special-${field}`} aria-label={label}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="any">Any time</SelectItem>
                      {currentTime && !SPECIAL_TIME_OPTIONS.includes(currentTime) && <SelectItem value={currentTime}>{currentTime}</SelectItem>}
                      {SPECIAL_TIME_OPTIONS.map(time => <SelectItem key={time} value={time}>{time}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-1">
            {WEEKDAYS.map((d, i) => {
              const on = form.valid_days.includes(i);
              return (
                <Button key={d} type="button" size="sm" variant={on ? "default" : "outline"} className="h-7 px-2 text-xs"
                  onClick={() => setForm(p => ({ ...p, valid_days: on ? p.valid_days.filter(x => x !== i) : [...p.valid_days, i].sort() }))}>{d}</Button>
              );
            })}
          </div>
        </div>
      )}

      <div>
        <Label className="text-xs">Item image</Label>
        <ImageField value={form.image_url} onChange={(url) => setForm(p => ({ ...p, image_url: url }))} clubId={clubId} itemName={form.name} category={form.category} />
      </div>
      <div className="flex gap-2">
        <Button size="sm" onClick={handleSave}>{editItem ? "Save Changes" : form.item_kind === "special" ? "Create special" : "Add Item"}</Button>
        <Button size="sm" variant="outline" onClick={() => { setAdding(false); setEditItem(null); resetForm(); }}>Cancel</Button>
      </div>
      <ProductScanDialog open={barcodeScanOpen} onOpenChange={setBarcodeScanOpen} items={liveItems} onItem={() => {}}
        onCode={(code) => { setForm(p => ({ ...p, barcode: code })); toast.success(`Barcode ${code} captured`); }} />
    </div>
  );

  const kindBadge = (i: BarItem) => {
    const k = i.item_kind || "stock";
    if (k === "special") return <Badge className="text-[10px]">Special · {validitySummary(i as unknown as InventoryItem)}</Badge>;
    if (k === "option") {
      const parent = byId.get(i.stock_parent_id || "");
      return <Badge variant="secondary" className="text-[10px]">{i.consume_units} {parent?.unit_label || "unit"}{(i.consume_units || 1) > 1 ? "s" : ""} of {parent?.name || "?"}</Badge>;
    }
    if (i.variant_label) return <Badge variant="secondary" className="text-[10px]">{i.variant_label}</Badge>;
    return null;
  };

  return (
    <Card className="p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Bar &amp; Shop Items ({search.trim() ? items.length : liveItems.length})</h3>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => setCatManagerOpen(true)}>
            <Package className="w-3.5 h-3.5 mr-1" />Divisions &amp; categories
          </Button>
          {onQrLabels && (
            <Button size="sm" variant="outline" onClick={() => onQrLabels()}>
              <QrCode className="w-3.5 h-3.5 mr-1" />Product QR labels
            </Button>
          )}
          {canPrices && !adding && !editItem && (
            <Button size="sm" variant="outline" onClick={() => { setAdding(true); resetForm(); }}>
              <Plus className="w-3.5 h-3.5 mr-1" />Add Item
            </Button>
          )}
          {canPrices && !adding && !editItem && (
            <Button size="sm" variant="outline" onClick={() => setImportOpen(true)}>
              <Upload className="w-3.5 h-3.5 mr-1" />Import Items
            </Button>
          )}
          {canPrices && !adding && !editItem && (
            <Button size="sm" onClick={() => {
              resetForm();
              setForm(p => ({ ...p, item_kind: "special" }));
              setComponents([{ component_item_id: "", quantity: "1" }]);
              setAdding(true);
            }}>
              <Plus className="w-3.5 h-3.5 mr-1" />Add Special / Bundle
            </Button>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-sm">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search items — name, brand, category…" className="h-9 pl-8" aria-label="Search items" />
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Switch checked={showArchived} onCheckedChange={setShowArchived} className="scale-75" /> Show archived items
        </div>
      </div>

      <ImportItemsDialog clubId={clubId} open={importOpen} onOpenChange={setImportOpen} existing={allItems as any} />

      <CategoryManagerDialog
        clubId={clubId}
        open={catManagerOpen}
        onOpenChange={setCatManagerOpen}
        usedCategories={new Set(liveItems.map(i => i.category))}
        usedDivisions={new Set(allItems.map(i => i.division || "bar"))}
      />

      <Dialog open={canPrices && (!!adding || !!editItem)} onOpenChange={(v) => { if (!v) { setAdding(false); setEditItem(null); resetForm(); } }}>
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{form.item_kind === "special" ? (editItem ? "Edit special / bundle" : "Add special / bundle") : editItem ? "Edit item" : "Add item"}</DialogTitle></DialogHeader>
          {itemForm}
        </DialogContent>
      </Dialog>

      <div className="space-y-1.5 rounded-lg border p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold">⭐ Specials &amp; bundles ({specials.filter(s => !s.archived_at).length})</p>
          <p className="text-[11px] text-muted-foreground">No stock of their own — each sale uses the recipe below</p>
        </div>
        {specials.length === 0 && <p className="text-xs text-muted-foreground">No specials yet — use "Add Special / Bundle" above.</p>}
        {specials.map(s => {
          const cost = bundleCosts(allComponents.filter(component => component.special_item_id === s.id), allItems);
          return (
          <div key={s.id} className="flex items-start sm:items-center gap-2 rounded-md border p-2">
            <div className="flex-1 min-w-0">
              <div className={`text-sm font-medium ${!s.active ? "line-through text-muted-foreground" : ""}`}>{s.name}{s.archived_at ? " (archived)" : ""} · {money(s.price)}</div>
              <div className="text-[11px] text-muted-foreground">{recipeSummary(s.id)}</div>
              <div className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                <span>{cost.current === null ? "Cost: component price missing" : `Cost ${money(cost.current)}`}</span>
                <span>{cost.average === null ? "Average: component average missing" : `Average ${money(cost.average)}`}</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                <span className="text-[10px] text-muted-foreground">{s.active ? "Active" : "Inactive"} · {validitySummary(s as unknown as InventoryItem)}</span>
                {s.stock_qty > 0
                  ? <Badge variant="outline" className="text-[10px]">{s.stock_qty} can be sold{(() => { const l = limitingStockLabel(s as unknown as InventoryItem, byId, allComponents); return l ? ` · ${l}` : ""; })()}</Badge>
                  : <Badge variant="destructive" className="text-[10px] gap-0.5"><AlertTriangle className="w-3 h-3" /> Unavailable</Badge>}
              </div>
            </div>
            {!s.archived_at && (
              <div className="flex items-center gap-0.5 shrink-0">
                <Button variant="ghost" size="icon" className="h-7 w-7" title="Edit special" onClick={() => openEdit(s)}><Pencil className="w-3.5 h-3.5" /></Button>
                <Switch checked={s.active} onCheckedChange={() => handleToggleActive(s.id, s.active)} className="scale-75" aria-label="Active" />
              </div>
            )}
          </div>
        ); })}
      </div>

      {divisions.map(div => {
        // Specials are listed once, in the Specials & bundles box above.
        const divItems = items.filter(i => (i.division || "bar") === div.key && i.item_kind !== "special");
        if (divItems.length === 0) return null;
        const cats = categoriesForDivision(customCategories, div.key);
        const known = new Set(cats.map(c => c.value));
        const groups = [
          ...cats.map(c => ({ value: c.value, label: c.label, list: divItems.filter(i => i.category === c.value) })),
          { value: "_other", label: "Other / archived categories", list: divItems.filter(i => !known.has(i.category)) },
        ].filter(g => g.list.length > 0);
        return (
          <div key={div.key} className="space-y-3">
            <h4 className="text-sm font-semibold border-b pb-1">{div.label}</h4>
            {groups.map(g => (
              <div key={g.value} className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">{BAR_CATEGORY_EMOJI[g.value] || "📦"} {g.label}</p>
                {g.list.map(item => {
                  const kind = item.item_kind || "stock";
                  const isLowStock = kind === "stock" && item.stock_qty > 0 && item.stock_qty <= item.low_stock_threshold;
                  const isOutOfStock = kind !== "made_to_order" && item.stock_qty <= 0;
                  return (
                    <div key={item.id} className="flex items-start sm:items-center gap-2 sm:gap-3 rounded-lg border p-2.5">
                      <div className="w-8 h-8 rounded overflow-hidden bg-muted flex items-center justify-center shrink-0">
                        {item.image_url ? <img src={item.image_url} alt={item.name} className="w-full h-full object-cover" />
                          : <span className="text-sm">{barProductEmoji(item)}</span>}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className={`text-sm font-medium truncate ${!item.active ? "line-through text-muted-foreground" : ""}`}>
                          {item.name}{item.archived_at ? " (archived)" : ""}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                          {(kind !== "stock" || item.sellable !== false)
                            ? <span className="text-xs text-muted-foreground">{money(item.price)}</span>
                            : <span className="text-xs text-muted-foreground">Sold via options only</span>}
                          {item.cost_price > 0 ? <span className="text-xs text-muted-foreground">(cost {money(item.cost_price)})</span>
                            : kind === "stock" && <span className="text-xs font-medium text-destructive">⚠ Enter a cost price</span>}
                          {kind === "stock" && (item.avg_unit_cost != null
                            ? <span className="text-xs text-muted-foreground">(average {money(perContainer(item.avg_unit_cost, item.unit_yield || 1) ?? 0)})</span>
                            : <span className="text-xs text-muted-foreground">{costingOn ? "(average not set yet)" : "(no average — costing off)"}</span>)}
                          {kindBadge(item)}
                          {kind === "made_to_order" ? (
                            <>
                              <Badge variant="outline" className="text-[10px]">Made to order</Badge>
                              <span className="text-xs text-muted-foreground tabular-nums">{soldCounts.get(item.id) ?? 0} sold</span>
                            </>
                          ) : isOutOfStock ? (
                            <Badge variant="destructive" className="text-[10px] gap-0.5"><AlertTriangle className="w-3 h-3" /> {kind === "stock" ? "Out" : "Unavailable"}</Badge>
                          ) : kind === "stock" ? (
                            <Badge variant={isLowStock ? "secondary" : "outline"} className="text-[10px]">
                              {isLowStock && <AlertTriangle className="w-3 h-3 mr-0.5" />}{formatStock(item as unknown as InventoryItem)} in stock
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-[10px]">{item.stock_qty} can be sold{(() => { const l = limitingStockLabel(item as unknown as InventoryItem, byId, allComponents); return l ? ` · ${l}` : ""; })()}</Badge>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        {onQrLabels && !item.archived_at && (
                          <Button variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={() => onQrLabels(item.id)}>
                            <QrCode className="w-3.5 h-3.5 mr-1" /> QR
                          </Button>
                        )}
                        {item.archived_at ? (
                          <Button variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={() => handleRestore(item)}>Restore</Button>
                        ) : (
                          <>
                            <Button variant="ghost" size="icon" className="h-7 w-7" title="Edit item" onClick={() => openEdit(item)}><Pencil className="w-3.5 h-3.5" /></Button>
                            <Switch checked={item.active} onCheckedChange={() => handleToggleActive(item.id, item.active)} className="scale-75" />
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" title="Remove or archive" onClick={() => handleDelete(item)}><Trash2 className="w-3.5 h-3.5" /></Button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        );
      })}
      {items.filter(i => !divisions.some(d => d.key === (i.division || "bar"))).length > 0 && (
        <p className="text-xs text-muted-foreground">
          Some items belong to an archived division — restore the division under "Divisions &amp; categories" to see them.
        </p>
      )}
      {liveItems.length === 0 && !loading && <p className="text-sm text-muted-foreground">No items yet — add your first item above.</p>}
      {search.trim() && items.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No items match "{search.trim()}" — try a shorter word, or switch on "Show archived items".
        </p>
      )}
    </Card>
  );
}

/* ─── Purchase Invoice ─── */
interface InvoiceLine {
  bar_item_id: string;
  quantity: string;
  unit_cost: string;
}

function PurchaseInvoice({ clubId, items }: { clubId: string; items: BarItem[] }) {
  const { format: money, symbol: cur } = useClubCurrency();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [supplier, setSupplier] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [lines, setLines] = useState<InvoiceLine[]>([{ bar_item_id: "", quantity: "1", unit_cost: "" }]);
  const [submitting, setSubmitting] = useState(false);
  const [otherLines, setOtherLines] = useState<OtherLineInput[]>([]);
  const { canChange: canPostLedger } = useFinancialAccess(clubId);
  const { data: glAccounts = [] } = useClubGLAccounts(canPostLedger ? clubId : undefined);

  /** Only real stock lines can be bought in — specials and option rows are left out. */
  const [invoiceFiles, setInvoiceFiles] = useState<File[]>([]);
  const stockItems = useMemo(
    () => items.filter(i => !i.archived_at && (i.item_kind || "stock") === "stock"),
    [items],
  );

  const addLine = () => setLines(prev => [...prev, { bar_item_id: "", quantity: "1", unit_cost: "" }]);
  const removeLine = (idx: number) => setLines(prev => prev.filter((_, i) => i !== idx));
  const updateLine = (idx: number, field: keyof InvoiceLine, value: string) => {
    setLines(prev => prev.map((l, i) => i === idx ? { ...l, [field]: value } : l));
  };

  const stockTotal = lines.reduce((sum, l) => {
    const qty = parseFloat(l.quantity) || 0;
    const cost = parseFloat(l.unit_cost) || 0;
    return sum + qty * cost;
  }, 0);
  const otherTotal = canPostLedger ? otherLines.reduce((sum, l) => sum + otherLineAmount(l), 0) : 0;
  const invoiceTotal = stockTotal + otherTotal;

  const handleSubmit = async () => {
    const validLines = lines.filter(l => l.bar_item_id && parseFloat(l.quantity) > 0);
    if (validLines.length === 0) { toast.error("Add at least one item line"); return; }
    const otherError = canPostLedger ? validateOtherLines(otherLines) : null;
    if (otherError) { toast.error(otherError); return; }
    const other = canPostLedger
      ? buildOtherLinesJournal(otherLines, { paymentMethod, supplier, invoiceNumber, customAccounts: glAccounts })
      : { lines: [], total: 0, description: "" };

    setSubmitting(true);
    try {
      const supplierNote = [
        supplier ? `Supplier: ${supplier}` : null,
        invoiceNumber ? `Inv #${invoiceNumber}` : null,
        paymentMethod ? `Paid: ${paymentMethod}` : null,
      ].filter(Boolean).join(" | ");

      const purchases = validLines.map(l => {
        const it = items.find(i => i.id === l.bar_item_id) as (BarItem & { stock_measure?: string }) | undefined;
        const isVol = it?.stock_measure === "volume";
        const q = parseFloat(l.quantity) || 0;
        return {
        club_id: clubId,
        bar_item_id: l.bar_item_id,
        quantity: isVol ? Math.max(1, Math.ceil(q)) : parseInt(l.quantity),
        quantity_units: isVol ? Math.max(1, Math.round(q * Math.max(1, it?.unit_yield || 1000))) : null,
        unit_cost: parseFloat(l.unit_cost) || 0,
        total_cost: q * (parseFloat(l.unit_cost) || 0),
        supplier: supplier.trim() || null,
        supplier_note: supplierNote || null,
        invoice_number: invoiceNumber.trim() || null,
        invoice_date: invoiceDate,
        payment_method: paymentMethod,
      }; });

      await saveWithInvoiceFiles(clubId, invoiceFiles, async attachments => {
        const { error } = await fromExt("bar_stock_purchases").insert(purchases.map(p => ({ ...p, invoice_files: attachments })));
        if (error) throw error;
      });

      // Non-stock items (cleaning materials etc.) on the same invoice: one balanced expense posting.
      if (other.lines.length > 0) {
        try {
          const ref = await postJournal(clubId, other.lines, { description: other.description });
          const { error: dErr } = await (supabase as any).rpc("set_journal_entry_date", { _club_id: clubId, _ref: ref, _date: invoiceDate });
          if (dErr) toast.error(`Other items recorded, but the invoice date could not be set: ${dErr.message}`);
        } catch (e: any) {
          toast.error(`Stock was recorded, but the other items were not (${e?.message || "error"}). Record them in Finance → Enter Transaction; don't re-enter the stock.`, { duration: 15000 });
        }
      }

      qc.invalidateQueries({ queryKey: ["club-journal-entries", clubId] });
      qc.invalidateQueries({ queryKey: ["income-statement", clubId] });
      toast.success(`Invoice recorded — ${money(invoiceTotal)} across ${validLines.length} item(s)${other.lines.length ? ` + ${touchedOtherLines(otherLines).length} other item(s)` : ""}`);
      setOpen(false);
      setInvoiceNumber("");
      setSupplier("");
      setInvoiceDate(format(new Date(), "yyyy-MM-dd"));
      setPaymentMethod("cash");
      setInvoiceFiles([]);
      setLines([{ bar_item_id: "", quantity: "1", unit_cost: "" }]);
      setOtherLines([]);
      qc.invalidateQueries({ queryKey: ["bar-items"] });
      qc.invalidateQueries({ queryKey: ["bar-stock-purchases", clubId] });
    } catch (err: any) {
      toast.error(err.message || "Failed to record purchase");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Card className="p-6 space-y-2">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-semibold">Record Stock Purchase</h3>
            <p className="text-sm text-muted-foreground">Log a supplier invoice to add stock and record the expense.</p>
          </div>
          <Button size="sm" onClick={() => setOpen(true)}>
            <FileText className="w-3.5 h-3.5 mr-1" />New Invoice
          </Button>
        </div>
      </Card>

      <Dialog open={open} onOpenChange={value => { if (!submitting) setOpen(value); }}>
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Record Purchase Invoice</DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            {/* Supplier */}
            <div>
              <Label className="text-xs">Supplier</Label>
              <Input
                value={supplier}
                onChange={e => setSupplier(e.target.value)}
                placeholder="e.g. Makro, SAB, Coca-Cola"
                maxLength={120}
              />
            </div>
            {/* Invoice header */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Label className="text-xs">Invoice Number</Label>
                <Input
                  value={invoiceNumber}
                  onChange={e => setInvoiceNumber(e.target.value)}
                  placeholder="e.g. INV-2026-001"
                />
              </div>
              <div>
                <Label className="text-xs">Invoice Date</Label>
                <Input
                  type="date"
                  value={invoiceDate}
                  onChange={e => setInvoiceDate(e.target.value)}
                />
              </div>
              <div>
                <Label className="text-xs">Payment Method</Label>
                <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="card">Card</SelectItem>
                    <SelectItem value="eft">EFT</SelectItem>
                    <SelectItem value="account">Account</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <PurchaseInvoiceFiles files={invoiceFiles} onChange={setInvoiceFiles} disabled={submitting} />

            {/* Line items */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <Label className="text-xs font-semibold">Line Items</Label>
                <Button size="sm" variant="outline" onClick={addLine} className="h-6 text-xs">
                  <Plus className="w-3 h-3 mr-1" />Add Line
                </Button>
              </div>
              <div className="space-y-2">
                {lines.map((line, idx) => {
                  const selectedItem = items.find(i => i.id === line.bar_item_id);
                  const lineTotal = (parseInt(line.quantity) || 0) * (parseFloat(line.unit_cost) || 0);
                  return (
                    <div key={idx} className="space-y-1">
                    <div className="grid grid-cols-[1fr_80px_100px_60px_30px] gap-2 items-end">
                      <div>
                        {idx === 0 && <Label className="text-[10px] text-muted-foreground">Item</Label>}
                        <StockItemPicker
                          clubId={clubId}
                          items={stockItems}
                          value={line.bar_item_id}
                          onChange={v => {
                            updateLine(idx, "bar_item_id", v);
                            const item = items.find(i => i.id === v);
                            if (item?.cost_price) updateLine(idx, "unit_cost", String(item.cost_price));
                          }}
                        />
                      </div>
                      <div>
                        {idx === 0 && <Label className="text-[10px] text-muted-foreground">Qty</Label>}
                        <Input
                          type="number" min={0.1} step="any" className="h-8 text-xs"
                          value={line.quantity}
                          onChange={e => updateLine(idx, "quantity", e.target.value)}
                        />
                      </div>
                      <div>
                        {idx === 0 && <Label className="text-[10px] text-muted-foreground">Cost ({cur})</Label>}
                        <Input
                          type="number" min={0} step={0.01} className="h-8 text-xs"
                          value={line.unit_cost}
                          onChange={e => updateLine(idx, "unit_cost", e.target.value)}
                          placeholder="0.00"
                        />
                      </div>
                      <div className="text-xs text-right font-medium pb-1">
                        {idx === 0 && <Label className="text-[10px] text-muted-foreground block">Total</Label>}
                        {money(lineTotal)}
                      </div>
                      <div>
                        {lines.length > 1 && (
                          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => removeLine(idx)}>
                            <X className="w-3 h-3" />
                          </Button>
                        )}
                      </div>
                    </div>
                    {(() => {
                      const y = selectedItem?.unit_yield || 1;
                      const c = parseFloat(line.unit_cost) || 0;
                      if (y <= 1 || (selectedItem as { stock_measure?: string } | undefined)?.stock_measure === "volume" || c <= 0) return null;
                      const unit = selectedItem?.unit_label || "tot";
                      const per = c / y;
                      return (
                        <p className="text-[11px] text-muted-foreground -mt-1">
                          Cost per {unit}: {money(c)} ÷ {y} = <span className="font-medium text-foreground">{money(per)}</span>
                          {" · "}double {money(per * 2)}
                        </p>
                      );
                    })()}
                    </div>
                  );
                })}
              </div>
            </div>

            {canPostLedger && (
              <PurchaseOtherLines lines={otherLines} onChange={setOtherLines} customAccounts={glAccounts} money={money} disabled={submitting} />
            )}

            {/* Invoice total */}
            <div className="flex flex-col items-end border-t pt-3">
              {otherTotal > 0 && <span className="text-xs text-muted-foreground">Stock {money(stockTotal)} · Other items {money(otherTotal)}</span>}
              <span className="text-sm font-semibold">Invoice Total: {money(invoiceTotal)}</span>
            </div>

            <Button className="w-full" onClick={handleSubmit} disabled={submitting}>
              <PackagePlus className="w-4 h-4 mr-1.5" />
              {submitting ? "Recording..." : "Record Purchase"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/* ─── Admin Add Charge ─── */
function AdminAddCharge({ clubId, items, members }: { clubId: string; items: BarItem[]; members: any[] }) {
  const { format: money } = useClubCurrency();
  const qc = useQueryClient();
  const [memberId, setMemberId] = useState("");
  const [itemId, setItemId] = useState("");
  const [quantity, setQuantity] = useState(1);

  const activeItems = items.filter(i => i.active);
  const selectedItem = activeItems.find(i => i.id === itemId);
  const chargePreview = useAccountChargePreview(memberId || null,
    selectedItem ? [{ division: (selectedItem as any).division, total: selectedItem.price * quantity }] : []);

  const handleAdd = async () => {
    if (!memberId || !itemId || !selectedItem) return;
    const total = selectedItem.price * quantity;
    const { error } = await fromExt("bar_tab_entries").insert({
      club_id: clubId,
      club_member_id: memberId,
      bar_item_id: itemId,
      quantity,
      unit_price: selectedItem.price,
      total,
    });
    if (error) showBarChargeError(error, "Could not add the charge");
    else {
      toast.success("Charge added");
      setMemberId("");
      setItemId("");
      setQuantity(1);
      qc.invalidateQueries({ queryKey: ["bar-tab-recent"] });
      qc.invalidateQueries({ queryKey: ["bar-account-charge-preview"] });
    }
  };

  return (
    <Card className="p-6 space-y-4">
      <h3 className="font-semibold">Add Charge for Member</h3>
      <p className="text-sm text-muted-foreground">Manually log a bar item on behalf of a member.</p>
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <Select value={memberId} onValueChange={setMemberId}>
          <SelectTrigger><SelectValue placeholder="Select member" /></SelectTrigger>
          <SelectContent>
            {members.map(m => (
              <SelectItem key={m.id} value={m.id}>
                {m.name || m.profiles?.name || m.email || "Unknown"}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={itemId} onValueChange={setItemId}>
          <SelectTrigger><SelectValue placeholder="Select item" /></SelectTrigger>
          <SelectContent>
            {activeItems.map(i => (
              <SelectItem key={i.id} value={i.id}>
                {i.name} — {money(i.price)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          type="number"
          min={1}
          value={quantity}
          onChange={e => setQuantity(parseInt(e.target.value) || 1)}
          placeholder="Qty"
        />
        <Button onClick={handleAdd} disabled={!memberId || !itemId || chargePreview.blocked}>
          Add Charge{selectedItem ? ` (${money(selectedItem.price * quantity)})` : ""}
        </Button>
      </div>
      <AccountChargeWarning show={chargePreview.blocked} />
    </Card>
  );
}

/* ─── Image Field with upload + AI generate ─── */
function ImageField({
  value, onChange, clubId, itemName, category,
}: {
  value: string;
  onChange: (url: string) => void;
  clubId: string;
  itemName: string;
  category: string;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [generating, setGenerating] = useState(false);

  const handleUpload = async (file: File) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { toast.error("Image must be under 5MB"); return; }
    setUploading(true);
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const path = `${clubId}/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from("bar-items").upload(path, file, {
        contentType: file.type, upsert: false,
      });
      if (error) throw error;
      const { data } = supabase.storage.from("bar-items").getPublicUrl(path);
      onChange(data.publicUrl);
      toast.success("Image uploaded");
    } catch (err: any) {
      toast.error(err.message || "Upload failed");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleGenerate = async () => {
    if (!itemName.trim()) { toast.error("Enter an item name first"); return; }
    setGenerating(true);
    try {
      const { data, error } = await supabase.functions.invoke("generate-bar-item-image", {
        body: { name: itemName.trim(), category, clubId },
      });
      if (error) throw error;
      if (!data?.url) throw new Error("No image returned");
      onChange(data.url);
      toast.success("Image generated");
    } catch (err: any) {
      toast.error(err.message || "Generation failed");
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <div className="w-14 h-14 rounded border bg-muted flex items-center justify-center overflow-hidden shrink-0">
          {value ? (
            <img src={value} alt="" className="w-full h-full object-cover" />
          ) : (
            <ImageIcon className="w-5 h-5 text-muted-foreground" />
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button type="button" size="sm" variant="outline" onClick={() => fileRef.current?.click()} disabled={uploading}>
            {uploading ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Upload className="w-3.5 h-3.5 mr-1" />}
            Upload
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={handleGenerate} disabled={generating || !itemName.trim()}>
            {generating ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 mr-1" />}
            Generate with AI
          </Button>
          {value && (
            <Button type="button" size="sm" variant="ghost" onClick={() => onChange("")}>
              <X className="w-3.5 h-3.5 mr-1" /> Remove
            </Button>
          )}
        </div>
      </div>
      <LibrarySuggestions name={itemName} category={category} value={value} onPick={onChange} />
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="…or paste an image URL"
        className="text-xs h-8"
      />
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) handleUpload(f); }}
      />
    </div>
  );
}

/** Offer matching photos from the shared SquashHub product library as the name is typed. */
function LibrarySuggestions({ name, category, value, onPick }: {
  name: string; category: string; value: string; onPick: (url: string) => void;
}) {
  const { data: lib = [] } = useBarImageLibrary(name.trim().length > 1);
  const matches = useMemo(() => suggestLibraryImages(lib, name, category), [lib, name, category]);
  if (!matches.length) return null;
  return (
    <div className="space-y-1">
      <p className="text-[11px] text-muted-foreground">Matching photos from the SquashHub library — tap to use:</p>
      <div className="flex flex-wrap gap-1.5">
        {matches.map(m => (
          <button
            key={m.id}
            type="button"
            title={m.label}
            aria-label={`Use library photo: ${m.label}`}
            onClick={() => onPick(m.image_url)}
            className={`w-12 h-12 rounded border overflow-hidden ${value === m.image_url ? "ring-2 ring-primary" : "hover:ring-2 hover:ring-primary/50"}`}
          >
            <img src={m.image_url} alt={m.label} className="w-full h-full object-cover" loading="lazy" />
          </button>
        ))}
      </div>
    </div>
  );
}
