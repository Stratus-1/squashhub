import { ClubCurrencyScope } from "@/contexts/ClubCurrencyScope";
import { getCurrencyOption } from "@/lib/currency";
import { showBarChargeError } from "@/lib/bar-charge-toast";
import { useBarTips } from "@/hooks/use-bar-tips";
import { TipEditor } from "@/components/bar/TipEditor";
import { StaffTips } from "@/components/bar/StaffTips";
import { CashUp } from "@/components/bar/CashUp";
import { ShiftStartDialog, type CounterShiftStatus } from "@/components/bar/ShiftStartDialog";
import { PaymentMethodConfirm, PAY_METHOD_STYLE, type CounterPayMethod } from "@/components/bar/PaymentMethodConfirm";
import { CounterClubUseDialog } from "@/components/bar/CounterClubUseDialog";
import { CounterBookingsButton } from "@/components/bar/CounterBookingsDialog";
import { ShiftSummary, ShiftTabs, useShiftOverview } from "@/components/bar/ShiftOverview";
import { emptyTip, tipQuote, type TipChoice } from "@/lib/bar/tips";
import { printTabReceipt } from "@/lib/bar/tab-receipt";
/**
 * Bar Counter mode — `/s/:code/counter` (device unlocked with a staff PIN, no login)
 * or `/bar/counter`, which resolves the club menu and enters the same PIN flow.
 *
 * One screen for the person behind the counter: see every open tab with its
 * running total, open new tabs, add rounds and settle by cash, card machine or
 * — for members — straight onto the member's account. Tabs opened for a member
 * from the counter (member search) charge without a code: the unlocked staff
 * PIN session is the authority. Other tabs still need the member's own code.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useClubContext } from "@/contexts/ClubContext";
import { useMyClub } from "@/hooks/use-club";
import { useBarAutoRefresh } from "@/hooks/use-bar-auto-refresh";
import { useCounterAutoUpdate } from "@/hooks/use-counter-auto-update";
import { SEO } from "@/components/SEO";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { BarCounterOrders } from "@/components/bar/BarCounterOrders";
import { BarOpenAndAlerts, playPing } from "@/components/bar/BarOpenAndAlerts";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { BarOtpDialog } from "@/components/bar/BarOtpDialog";
import { ProductScanDialog } from "@/components/bar/ProductScanDialog";
import { cancelTabCardPayment, cancelTabCardMessage } from "@/lib/bar/cancel-tab-card-payment";
import { sortAndFilterOpenTabs } from "@/lib/bar/open-tabs";
import { appOrderDuplicates } from "@/lib/bar/app-order-duplicates";
import { toast } from "sonner";
import { Loader2, Lock, Plus, Minus, Receipt, Banknote, CreditCard, RefreshCw, ArrowLeft, UserCheck, ScanBarcode, CheckCircle2, Smartphone, QrCode, LogOut, XCircle, Wallet, Gift, Search, X, Printer } from "lucide-react";
import { formatDistanceToNowStrict } from "date-fns";
import { QRCodeSVG } from "qrcode.react";
import { BAR_CATEGORY_EMOJI, barProductEmoji, categoryLabel, useBarCategories, useBarDivisions } from "@/lib/bar-categories";

interface CounterItem { id: string; name: string; price: number; category?: string | null; division?: string | null; item_kind?: string | null; barcode?: string | null; image_url?: string | null; avg_unit_cost?: number | null; cost_price?: number | null; unit_yield?: number | null }
interface CounterTab {
  tab_id: string;
  token: string;
  guest_name: string;
  status: string;
  settled_method?: string | null;
  opened_at: string;
  operator?: string | null;
  opened_source?: string;
  club_member_id?: string | null;
  total: number;
  subtotal?: number;
  tip?: number;
  lines: { sale_id?: string; paid?: boolean; is_reversal?: boolean; reversed?: boolean; name: string | null; quantity: number; total: number }[];
}

interface Board {
  currency_code?: string | null;
  tip_staff_id?: string;
  club_id: string;
  club_name: string;
  cash_enabled: boolean;
  card_enabled: boolean;
  account_enabled?: boolean;
  online_enabled?: boolean;
  payment_gateway?: string;
  venue_code?: string | null;
  items: CounterItem[];
  tabs: CounterTab[];
}

const tokenKey = (code: string) => `sh.barcounter.token.${code}`;
const operatorKey = (code: string) => `sh.barcounter.operator.${code}`;
const serversKey = (code: string) => `sh.barcounter.servers.${code}`;
interface CounterServer { token: string; operator: string }

function storedServers(code?: string): CounterServer[] {
  if (!code) return [];
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(serversKey(code)) ?? "[]");
    if (Array.isArray(saved)) return saved.filter((s): s is CounterServer => typeof s?.token === "string" && typeof s?.operator === "string" && Boolean(s.operator.trim()));
  } catch { /* Invalid local preferences never confer serving authority. */ }
  return [];
}

export default function BarCounter() {
  const { code } = useParams<{ code?: string }>();
  // ClubContext only knows the club when we're on a club subdomain; signed-in
  // staff on the main host need their own club instead (this used to read a
  // non-existent `activeClub`, which left the page empty).
  const { club: contextClub } = useClubContext() as any;
  const { data: myClub } = useMyClub();

  const qc = useQueryClient();

  const [token, setToken] = useState<string | null>(() => (code ? localStorage.getItem(tokenKey(code)) : null));
  const [operator, setOperator] = useState<string | null>(() => (code ? localStorage.getItem(operatorKey(code)) : null));
  const [dupConfirm, setDupConfirm] = useState<{ names: string[]; resolve: (ok: boolean) => void } | null>(null);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [switchPin, setSwitchPin] = useState("");
  const [servers, setServers] = useState<CounterServer[]>(() => storedServers(code));
  const [endShiftOpen, setEndShiftOpen] = useState(false);
  const [endingTokens, setEndingTokens] = useState<string[]>([]);
  const [endingShift, setEndingShift] = useState(false);
  const [pin, setPin] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [removeLine, setRemoveLine] = useState<{ saleId: string; label: string; total: number } | null>(null);
  const [removeReason, setRemoveReason] = useState("");
  const [removing, setRemoving] = useState(false);
  async function removeTabLine() {
    if (!removeLine || !removeReason.trim()) return;
    setRemoving(true);
    try {
      const { error } = await (supabase as any).rpc("bar_counter_remove_tab_item", { _sale_id: removeLine.saleId, _reason: removeReason.trim(), _token: token });
      if (error) throw error;
      toast.success("Minus line added — stock returned");
      setRemoveLine(null); setRemoveReason("");
      await refetch();
    } catch (e: any) {
      toast.error(e?.message || "Could not remove the item");
    } finally {
      setRemoving(false);
    }
  }
  const [division, setDivision] = useState("bar");
  const [category, setCategory] = useState<string | null>(null);
  const [itemSearch, setItemSearch] = useState("");
  const [tabSearch, setTabSearch] = useState("");
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newTabKind, setNewTabKind] = useState<"member" | "visitor">("member");
  const [memberQuery, setMemberQuery] = useState("");
  const [memberResults, setMemberResults] = useState<{ id: string; display_name: string; member_number: string | number | null }[]>([]);
  const [memberSearching, setMemberSearching] = useState(false);
  const [busy, setBusy] = useState(false);
  const [memberOpen, setMemberOpen] = useState(false);
  const [onlineOpen, setOnlineOpen] = useState(false);
  const [memberNumber, setMemberNumber] = useState("");
  const [identifying, setIdentifying] = useState(false);
  const [identified, setIdentified] = useState<{ id: string; display_name: string } | null>(null);
  const [pinOpen, setPinOpen] = useState(false);
  const [menuQrOpen, setMenuQrOpen] = useState(false);
  const navigate = useNavigate();
  const [scanOpen, setScanOpen] = useState(false);
  const [scannedItem, setScannedItem] = useState<CounterItem | null>(null);
  const [scanQty, setScanQty] = useState(1);
  const [settled, setSettled] = useState<{
    tab: CounterTab;
    method: "member_account" | "cash" | "terminal";
    memberName?: string;
  } | null>(null);
  const [printAsk, setPrintAsk] = useState(false);



  const clubId: string | null = code ? null : (contextClub?.id ?? (myClub as any)?.club?.id ?? null);
  // A SquashHub login is not a serving identity. All entry points must use
  // the personal-PIN session; never fall back to the club-only admin RPC path.
  const enabled = Boolean(code && token);
  const [pane, setPane] = useState<"tabs" | "orders" | "paid">("tabs");
  const [tipChoice, setTipChoice] = useState<TipChoice>(emptyTip);
  const [tipsOpen, setTipsOpen] = useState(false);
  const [cashUpOpen, setCashUpOpen] = useState(false);
  const [clubUseOpen, setClubUseOpen] = useState(false);
  const [settleOpen, setSettleOpen] = useState(false);
  const [payConfirm, setPayConfirm] = useState<CounterPayMethod | null>(null);
  const [topUpOpen, setTopUpOpen] = useState(false);
  const [topUpAmount, setTopUpAmount] = useState("");
  const [topUpBusy, setTopUpBusy] = useState(false);
  const serverChoices = useMemo(() => token && operator && !servers.some(s => s.token === token)
    ? [...servers, { token, operator }] : servers, [servers, token, operator]);
  const servingBusy = busy || unlocking || removing || topUpBusy || Boolean(Object.values(cart).some(q => q > 0)) || settleOpen || memberOpen || onlineOpen || pinOpen || scanOpen || clubUseOpen || cashUpOpen || tipsOpen || topUpOpen || Boolean(settled);

  function saveServers(next: CounterServer[]) {
    setServers(next);
    if (code) localStorage.setItem(serversKey(code), JSON.stringify(next));
  }

  function selectServer(server: CounterServer | null) {
    if (!code) return;
    // Revalidate the selected personal session before displaying serving controls.
    if (server) {
      qc.removeQueries({ queryKey: ["bar-counter-board", server.token, clubId], exact: true });
      qc.removeQueries({ queryKey: ["bar-counter-attendance", server.token], exact: true });
      localStorage.setItem(tokenKey(code), server.token);
      localStorage.setItem(operatorKey(code), server.operator);
    } else {
      localStorage.removeItem(tokenKey(code));
      localStorage.removeItem(operatorKey(code));
    }
    setToken(server?.token ?? null);
    setOperator(server?.operator ?? null);
    setActiveTabId(null);
    setCart({});
    setClubUseOpen(false);
    setTipChoice(emptyTip);
  }

  // The settle dialog belongs to the tab it was opened for — never let it
  // pop up again when a different tab is opened.
  useEffect(() => { setSettleOpen(false); }, [activeTabId]);

  const { data: entryCode, isLoading: entryLoading, error: entryError } = useQuery({
    queryKey: ["bar-counter-entry-code", clubId],
    enabled: !code && !!clubId,
    queryFn: async () => {
      const { data, error } = await supabase.from("qr_short_codes")
        .select("code").eq("club_id", clubId).eq("active", true)
        .is("bar_item_id", null).order("created_at", { ascending: true }).limit(1).maybeSingle();
      if (error) throw error;
      if (!data?.code) throw new Error("Set up the club menu QR code before opening counter mode.");
      return data.code;
    },
  });

  useEffect(() => {
    if (!code && entryCode) navigate(`/s/${encodeURIComponent(entryCode)}/counter`, { replace: true });
  }, [code, entryCode, navigate]);


  const { data: board, isLoading, error: boardError, refetch } = useQuery({
    queryKey: ["bar-counter-board", token, clubId],
    enabled,
    retry: (failureCount, err: any) => {
      // Never retry an auth/session failure — fall back to the PIN screen instead.
      if (/unlock|revok|token|permission/i.test(String(err?.message ?? ""))) return false;
      return failureCount < 2;
    },
    queryFn: async () => {
      const { data, error } = await supabase.rpc("bar_counter_board", {
        _token: token,
        _club_id: clubId,
      } as any);
      if (error) throw error;
      const counter = data as unknown as Board;
      // The PIN venue, not a login's home club, owns the counter currency.
      const { data: venue, error: venueError } = await (supabase as any).rpc("resolve_qr_short_code", { _code: code });
      if (venueError) throw venueError;
      if (!venue?.found || venue.club?.id !== counter.club_id) throw new Error("Could not confirm the counter's club currency. Please reopen the club menu.");
      return { ...counter, currency_code: venue.club.currency_code || "ZAR" };
    },
  });
  // PIN-only devices receive the sellable menu from the authorised counter RPC.
  const { data: tipConfig } = useBarTips(board?.club_id);
  // Club switch (off by default): offer a small printed invoice once a tab is paid.
  const { data: receiptPrompt } = useQuery({
    queryKey: ["bar-counter-receipt-prompt", token],
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("bar_counter_receipt_prompt", { _token: token });
      if (error) throw error;
      return data === true;
    },
  });
  const settledKey = settled ? `${settled.tab.tab_id}:${settled.method}` : null;
  useEffect(() => { setPrintAsk(Boolean(settledKey) && receiptPrompt === true); }, [settledKey, receiptPrompt]);
  const settledAt = useMemo(() => new Date(), [settledKey]); // eslint-disable-line react-hooks/exhaustive-deps
  function printSettled() {
    if (!settled || !board) return;
    printTabReceipt({
      clubName: board.club_name, tabId: settled.tab.tab_id, customer: settled.tab.guest_name, servedBy: operator,
      method: settled.method, memberName: settled.memberName, lines: settled.tab.lines,
      total: settled.tab.total, tip: settled.tab.tip, paidAt: settledAt, money,
    });
  }
  const shift = useShiftOverview(board?.club_id, token);
  const attendance = useQuery({ queryKey: ["bar-counter-attendance", token], enabled: Boolean(token && operator), refetchInterval: 15000, retry: false, queryFn: async () => {
    const { data, error } = await supabase.rpc("bar_counter_shift_status" as any, { _token: token });
    if (error) throw error;
    return data as unknown as CounterShiftStatus;
  }});
  useEffect(() => {
    setTipChoice({ ...emptyTip, staffId: board?.tip_staff_id ?? "" });
  }, [activeTabId, board?.tip_staff_id]);
  useBarAutoRefresh(enabled && !!operator && !boardError, refetch);
  useCounterAutoUpdate(!activeTabId);
  // Single ping when a new tab appears on the board (first load is silent).
  const seenTabs = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!board?.tabs) return;
    const ids = board.tabs.map((t) => t.tab_id);
    if (seenTabs.current === null) { seenTabs.current = new Set(ids); return; }
    const known = seenTabs.current;
    const fresh = ids.some((id) => !known.has(id));
    ids.forEach((id) => known.add(id));
    if (fresh) playPing(1);
  }, [board?.tabs]);
  // Signed-in staff can also see their club's edited category and division labels.
  const { data: orderProcess = false } = useQuery({
    queryKey: ["bar-order-process", board?.club_id],
    enabled: !!board?.club_id,
    refetchInterval: 60000,
    queryFn: async () => {
      if (!board) return false;
      const { data } = await (supabase as any).rpc("bar_order_process_status", { _club_id: board.club_id });
      return data === true;
    },
  });
  const { data: categoryRows = [] } = useBarCategories(code ? undefined : board?.club_id);
  const { divisions: configuredDivisions } = useBarDivisions(code ? undefined : board?.club_id);
  const menuDivisions = useMemo(() => {
    const keys = Array.from(new Set((board?.items ?? []).map(item => item.division || "bar")));
    return keys.map(key => ({ key, label: configuredDivisions.find(d => d.key === key)?.label || (key === "bar" ? "Bar" : key === "shop" ? "Shop" : key.replace(/_/g, " ")) }))
      .sort((a, b) => (a.key === "bar" ? -1 : b.key === "bar" ? 1 : a.key === "shop" ? -1 : b.key === "shop" ? 1 : a.label.localeCompare(b.label)));
  }, [board?.items, configuredDivisions]);
  const activeDivision = menuDivisions.some(d => d.key === division) ? division : menuDivisions[0]?.key;
  const divisionItems = useMemo(() => (board?.items ?? []).filter(item => (item.division || "bar") === activeDivision), [board?.items, activeDivision]);
  const categoryKeys = useMemo(() => {
    const keys = Array.from(new Set(divisionItems.filter(item => item.item_kind !== "special").map(item => item.category || "_other")));
    const ordered = keys.sort((a, b) => categoryLabel(categoryRows, a).localeCompare(categoryLabel(categoryRows, b)));
    return [...(divisionItems.some(item => item.item_kind === "special") ? ["_specials"] : []), ...ordered];
  }, [divisionItems, categoryRows]);
  const activeCategory = category && categoryKeys.includes(category) ? category : categoryKeys[0];
  const visibleItems = useMemo(() => divisionItems.filter(item => {
    if (itemSearch.trim() && !item.name.toLowerCase().includes(itemSearch.trim().toLowerCase())) return false;
    if (itemSearch.trim()) return true;
    if (activeCategory === "_specials") return item.item_kind === "special";
    return item.item_kind !== "special" && (item.category || "_other") === activeCategory;
  }), [divisionItems, itemSearch, activeCategory]);

  // If the stored device token was revoked ("sign out all devices") or expired,
  // drop it so the page returns to the PIN unlock screen automatically.
  useEffect(() => {
    if (!boardError || !code || !token) return;
    if (/unlock|revok|token|permission/i.test(String((boardError as any)?.message ?? ""))) {
      localStorage.removeItem(tokenKey(code));
      localStorage.removeItem(operatorKey(code));
      const remaining = serverChoices.filter(s => s.token !== token);
      saveServers(remaining);
      setOperator(null);
      setToken(null);
      setPin("");
      setActiveTabId(null);
      setCart({});
      toast.error("This device was signed out — enter the counter PIN to unlock it again.");
      qc.removeQueries({ queryKey: ["bar-counter-board", token, clubId], exact: true });
    }
  }, [boardError, code, token, qc, clubId, serverChoices]);

  useEffect(() => {
    if (!activeTabId) setCart({});
  }, [activeTabId]);

  const activeTab = useMemo(
    () => board?.tabs.find((t) => t.tab_id === activeTabId) ?? null,
    [board, activeTabId],
  );
  const visibleTabs = useMemo(
    () => sortAndFilterOpenTabs(board?.tabs ?? [], tabSearch),
    [board?.tabs, tabSearch],
  );
  // Online card payment only works through the gateways the bar checkout supports.
  const onlineAvailable = !!board && board.online_enabled !== false && !!board.venue_code
    && ["stitch", "yoco", "payfast"].includes(board.payment_gateway ?? "");
  const onlineLink = activeTab && board?.venue_code
    ? `${window.location.origin}/s/${board.venue_code}?tab=${activeTab.tab_id}&t=${(activeTab as any).token}`
    : null;
  const cartTotal = useMemo(
    () =>
      Object.entries(cart).reduce((sum, [id, qty]) => {
        const item = board?.items.find((i) => i.id === id);
        return sum + (item ? item.price * qty : 0);
      }, 0),
    [cart, board],
  );

  const cur = getCurrencyOption(board?.currency_code).symbol;
  const money = (n: number) => `${cur}${Number(n || 0).toFixed(2)}`;
  const invalidate = () => qc.invalidateQueries({ queryKey: ["bar-counter-board"] });

  // Each staff member has their own PIN (allocated by the club). The PIN
  // identifies the person — the backend returns their name as `label` — so
  // Each verified PIN keeps its own session and attendance on this counter.
  async function unlockWithPin(rawPin: string) {
    if (!code) return false;
    setUnlocking(true);
    try {
      const { data, error } = await supabase.rpc("bar_counter_unlock", { _code: code, _pin: rawPin } as any);
      if (error) throw error;
      const t = (data as any)?.token as string;
      const who = ((data as any)?.label as string) ?? null;
      if (!t || !who?.trim()) throw new Error("This PIN has no serving name. Ask a club admin to check your staff PIN.");
      saveServers([...serverChoices.filter(s => s.token !== t), { token: t, operator: who }]);
      selectServer({ token: t, operator: who });
      setPin("");
      return true;
    } catch (e: any) {
      toast.error(e.message ?? "Could not unlock this device");
      return false;
    } finally {
      setUnlocking(false);
    }
  }

  async function unlock() {
    await unlockWithPin(pin);
  }

  async function switchServer() {
    const ok = await unlockWithPin(switchPin);
    if (ok) {
      setSwitchPin("");
      setSwitchOpen(false);
      toast.success("Barman added — join the shift to start working");
    }
  }

  // A device that resumes a stored session without a recorded operator asks
  // for a staff PIN again, so the badge never shows a stale name.
  useEffect(() => {
    if (token && !operator && code && !switchOpen) {
      setSwitchOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  async function openTab() {
    if (!newName.trim()) return;
    if (!newPhone.trim()) {
      toast.error("Enter the visitor's cell number");
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc("bar_counter_open_tab", {
        _guest_name: newName.trim(), _token: token, _club_id: clubId,
        _guest_phone: newPhone.trim() || null, _operator: operator,
        _club_member_id: null,
      } as any);
      if (error) throw error;
      setNewName("");
      setNewPhone("");
      await refetch();
      setActiveTabId((data as any)?.tab_id ?? null);
      toast.success("Tab opened");
    } catch (e: any) {
      toast.error(e.message ?? "Could not open the tab");
    } finally {
      setBusy(false);
    }
  }

  // Member tab: the barman picks the member from a search — no name/phone
  // typing, and no verification code later when charging the member's account.
  async function openMemberTab(memberId: string) {
    setBusy(true);
    try {
      const { data, error } = await (supabase as any).rpc("bar_counter_open_tab", {
        _guest_name: "", _token: token, _club_id: clubId,
        _guest_phone: null, _operator: operator, _club_member_id: memberId,
      });
      if (error) throw error;
      setMemberQuery("");
      setMemberResults([]);
      await refetch();
      setActiveTabId((data as any)?.tab_id ?? null);
      toast.success("Member tab opened");
    } catch (e: any) {
      toast.error(e.message ?? "Could not open the tab");
    } finally {
      setBusy(false);
    }
  }

  // Debounced member search while the barman types.
  useEffect(() => {
    if (newTabKind !== "member") return;
    const q = memberQuery.trim();
    if (q.length < 2) { setMemberResults([]); return; }
    let cancelled = false;
    setMemberSearching(true);
    const t = setTimeout(async () => {
      const { data, error } = await (supabase as any).rpc("bar_counter_search_members", {
        _query: q, _token: token, _club_id: clubId,
      });
      if (cancelled) return;
      setMemberSearching(false);
      if (error) { toast.error(error.message); return; }
      setMemberResults((data as any[]) ?? []);
    }, 250);
    return () => { cancelled = true; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memberQuery, newTabKind, token, clubId]);

  /** Member-linked tab: charge the account directly — the staff PIN session is the authority, no member code. */
  async function chargeLinkedMember() {
    if (!activeTab?.club_member_id) return;
    setBusy(true);
    try {
      if (!(await flushCart(activeTab.tab_id))) return;
      const quote = tipConfig?.enabled ? tipQuote((activeTab.subtotal ?? activeTab.total) + cartTotal, tipChoice) : null;
      const { data: res, error } = await (supabase as any).rpc(quote ? "bar_counter_account_with_tip" : "bar_counter_charge_member_account", quote ? {
        _tab_id: activeTab.tab_id, _token: token, _tip: quote.tip, _staff_id: tipChoice.staffId || null,
      } : {
        _tab_id: activeTab.tab_id, _token: token, _club_id: clubId,
      });
      if (error) throw error;
      const { data: fresh } = await supabase.rpc("bar_counter_board", {
        _token: token, _club_id: clubId,
      } as any);
      const latest = (fresh as any)?.tabs?.find((t: CounterTab) => t.tab_id === activeTab.tab_id);
      setSettled({ tab: latest ?? activeTab, method: "member_account", memberName: (res as any)?.member_name ?? activeTab.guest_name });
      setCart({});
      await refetch();
      invalidate();
      toast.success((res as any)?.already ? "Already charged — no second charge recorded" : "Charged to the member's account");
    } catch (e: any) {
      showBarChargeError(e, "Could not charge the member's account");
    } finally {
      setBusy(false);
    }
  }

  /** Post whatever is in the basket onto the tab. Returns false if it failed. */
  async function flushCart(tabId: string): Promise<boolean> {
    const lines = Object.entries(cart)
      .filter(([, q]) => q > 0)
      .map(([bar_item_id, quantity]) => ({ bar_item_id, quantity }));
    if (!lines.length) return true;
    // Warn when the customer already ordered the same item on the app for this tab
    // in the last few minutes, so it isn't rung up twice. Fails open.
    try {
      const { data: recent } = await (supabase as any).rpc("bar_counter_recent_app_orders", { _tab_id: tabId, _token: token, _club_id: clubId, _minutes: 10 });
      const names = appOrderDuplicates(lines, (recent as any[]) ?? []);
      if (names.length && !(await new Promise<boolean>((resolve) => setDupConfirm({ names, resolve })))) return false;
    } catch { /* never block a sale on the warning */ }
    const { error } = await supabase.rpc("bar_counter_add_to_tab", {
       _tab_id: tabId, _lines: lines, _token: token, _club_id: clubId, _operator: operator,
    } as any);
    if (error) {
      showBarChargeError(error, "Could not add the basket to the tab");
      return false;
    }
    setCart({});
    return true;
  }

  async function addRound() {
    if (!activeTabId) return;
    if (!Object.values(cart).some((q) => q > 0)) return;
    setBusy(true);
    try {
      if (await flushCart(activeTabId)) {
        await refetch();
        invalidate();
        toast.success("Added to tab");
        setActiveTabId(null);
      }
    } finally {
      setBusy(false);
    }
  }

  async function settle(method: "cash" | "terminal") {
    if (!activeTab) return;
    setBusy(true);
    try {
      // Never lose a round that was scanned but not yet added to the tab.
      if (!(await flushCart(activeTab.tab_id))) return;
      const quote = tipConfig?.enabled && activeTab.status === "open" ? tipQuote((activeTab.subtotal ?? activeTab.total) + cartTotal, tipChoice) : null;
      const { data: res, error } = await (supabase as any).rpc(quote ? "bar_counter_settle_with_tip" : "bar_counter_settle_tab", quote ? {
        _tab_id: activeTab.tab_id, _method: method, _token: token, _tip: quote.tip, _staff_id: tipChoice.staffId || null,
      } : {
        _tab_id: activeTab.tab_id, _method: method, _token: token, _club_id: clubId,
      } as any);
      if (error) throw error;
      const { data: fresh } = await supabase.rpc("bar_counter_board", {
        _token: token, _club_id: clubId,
      } as any);
      const latest = (fresh as any)?.tabs?.find((t: CounterTab) => t.tab_id === activeTab.tab_id);
      setSettled({ tab: latest ?? activeTab, method });
      setCart({});
      await refetch();
      invalidate();
      toast.success((res as any)?.already ? "Already confirmed — no second payment recorded" : "Payment confirmed — tab settled");
    } catch (e: any) {
      showBarChargeError(e, "Could not settle the tab");
    } finally {
      setBusy(false);
    }
  }





  /** Staff picks the member by number; only the member can approve with their PIN. */
  async function identifyMember() {
    if (!board || !memberNumber.trim()) return;
    setIdentifying(true);
    try {
      const { data, error } = await (supabase as any).rpc("bar_qr_lookup_member", {
        _club_id: board.club_id,
        _number: memberNumber.trim(),
      });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      if (!row?.id) throw new Error("No active member with that number at this club.");
      setIdentified({ id: row.id, display_name: row.display_name });
      setMemberOpen(false);
      setPinOpen(true);
    } catch (e: any) {
      toast.error(e.message ?? "Could not find that member number");
    } finally {
      setIdentifying(false);
    }
  }

  async function chargeMemberAccount({ secret }: { secret: string }) {
    if (!activeTab || !identified) return;
    // Post any scanned-but-not-yet-added round first, so it is billed too.
    if (!(await flushCart(activeTab.tab_id))) throw new Error("Could not add the basket to the tab");
    const quote = tipConfig?.enabled ? tipQuote((activeTab.subtotal ?? activeTab.total) + cartTotal, tipChoice) : null;
    const { error } = await (supabase as any).rpc(quote ? "bar_qr_account_with_tip" : "bar_qr_charge_guest_tab_member", {
      _tab_id: activeTab.tab_id,
      _token: activeTab.token,
      _club_member_id: identified.id,
      _pin: secret,
      ...(quote ? { _tip: quote.tip, _staff_id: tipChoice.staffId || null } : {}),
    });
    if (error) throw new Error(error.message);
    setPinOpen(false);
    setIdentified(null);
    setMemberNumber("");
    setCart({});
    const { data: fresh } = await supabase.rpc("bar_counter_board", {
      _token: token, _club_id: clubId,
    } as any);
    const latest = (fresh as any)?.tabs?.find((t: CounterTab) => t.tab_id === activeTab.tab_id);
    setSettled({ tab: latest ?? activeTab, method: "member_account", memberName: identified.display_name });
    await refetch();
    invalidate();
    toast.success("Charged to the member's account");
  }


  async function confirmTopUp(method: "cash" | "card") {
    if (!activeTab?.club_member_id) return;
    const amount = Math.round(Number(topUpAmount) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) { toast.error("Enter the top-up amount"); return; }
    const verb = method === "cash" ? "cash received" : "card machine payment received — only confirm if the machine showed APPROVED";
    if (!window.confirm(`Confirm ${money(amount)} ${verb} for ${activeTab.guest_name}'s account top-up?`)) return;
    setTopUpBusy(true);
    try {
      const { data, error } = await (supabase as any).rpc("bar_counter_topup_member", {
        _club_member_id: activeTab.club_member_id, _amount: amount, _method: method,
        _request_id: crypto.randomUUID(), _token: token,
      });
      if (error) throw error;
      const feesSettled = Number((data as any)?.fees_settled || 0);
      toast.success(`Topped up ${money(amount)} on ${(data as any)?.member_name ?? activeTab.guest_name}'s account${feesSettled > 0 ? ` — ${money(feesSettled)} went to outstanding fees` : ""}`);
      setTopUpOpen(false);
      invalidate();
    } catch (e: any) {
      toast.error(e?.message ?? "Could not record the top-up");
    } finally {
      setTopUpBusy(false);
    }
  }

  function finishSettled() {
    setSettled(null);
    setActiveTabId(null);
    refetch();
    invalidate();
  }

  async function endShift() {
    if (token) {
      const { error } = await supabase.rpc("bar_counter_end_shift" as any, { _token: token });
      if (error) { toast.error(error.message || "Could not end the shift"); return false; }
    }
    const remaining = serverChoices.filter(s => s.token !== token);
    saveServers(remaining);
    qc.removeQueries({ queryKey: ["bar-counter-board", token, clubId], exact: true });
    qc.removeQueries({ queryKey: ["bar-counter-orders", token, clubId] });
    selectServer(remaining[0] ?? null);
    setPin("");
    setSwitchPin("");
    setSwitchOpen(false);
    setActiveTabId(null);
    setCart({});
    setSettled(null);
    setClubUseOpen(false);
    return true;
  }

  function requestEndShift() {
    // Always confirm whose shift ends, even with a single barman on this device.
    setEndingTokens([]);
    setEndShiftOpen(true);
  }

  async function endSelectedShifts() {
    if (!endingTokens.length || endingShift) return;
    setEndingShift(true);
    let remaining = [...serverChoices];
    try {
      for (const server of serverChoices.filter(s => endingTokens.includes(s.token))) {
        const { error } = await supabase.rpc("bar_counter_end_shift" as any, { _token: server.token });
        if (error) { toast.error(error.message || "Could not end the shift"); return; }
        remaining = remaining.filter(s => s.token !== server.token);
        saveServers(remaining);
        qc.removeQueries({ queryKey: ["bar-counter-board", server.token, clubId], exact: true });
        qc.removeQueries({ queryKey: ["bar-counter-orders", server.token, clubId] });
        setEndingTokens(current => current.filter(t => t !== server.token));
      }
      setEndShiftOpen(false);
      toast.success("Selected working shifts ended");
    } finally {
      if (!remaining.some(s => s.token === token)) selectServer(remaining[0] ?? null);
      setEndingShift(false);
    }
  }

  async function exitCounter() {
    if (serverChoices.length > 1) {
      if (!window.confirm("Exit this counter and end the working time of everyone signed in on this device? Other counters are unaffected.")) return;
      let remaining = [...serverChoices];
      for (const server of serverChoices) {
        const { error } = await supabase.rpc("bar_counter_end_shift" as any, { _token: server.token });
        if (error) { toast.error(error.message || "Could not end the shift"); return; }
        remaining = remaining.filter(s => s.token !== server.token);
        saveServers(remaining);
        qc.removeQueries({ queryKey: ["bar-counter-board", server.token, clubId], exact: true });
        qc.removeQueries({ queryKey: ["bar-counter-orders", server.token, clubId] });
        if (server.token === token) selectServer(remaining[0] ?? null);
      }
    } else if (!await endShift()) return;
    saveServers([]);
    selectServer(null);
    navigate(code ? `/s/${encodeURIComponent(code)}` : "/", { replace: true });
  }




  // ---- Locked device ----------------------------------------------------
  if (!code) {
    return (
      <div className="min-h-[50vh] flex items-center justify-center p-4 text-sm text-muted-foreground">
        {entryError ? (entryError as Error).message : entryLoading || entryCode ? "Opening staff PIN screen…" : "Select a club to use counter mode."}
      </div>
    );
  }

  if (!token || !operator || boardError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <SEO title="Bar counter" description="Staff counter mode" path="/bar/counter" noIndex />
        <Card className="w-full max-w-sm p-6 space-y-4 text-center">
          <Lock className="w-8 h-8 mx-auto text-muted-foreground" />
          <div>
            <h1 className="text-lg font-semibold">Bar counter mode</h1>
            <p className="text-sm text-muted-foreground">Enter your counter PIN to start serving.</p>
          </div>
          <Input
            inputMode="numeric"
            type="password"
            aria-label="Staff counter PIN"
            autoFocus
            value={pin}
            maxLength={8}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
            onKeyDown={(e) => e.key === "Enter" && unlock()}
            className="text-center text-2xl tracking-[0.4em] h-14"
            placeholder="••••"
          />
          <Button className="w-full h-12" disabled={pin.length < 4 || unlocking} onClick={unlock}>
            {unlocking ? <Loader2 className="w-4 h-4 animate-spin" /> : "Unlock counter"}
          </Button>
          <Button variant="outline" className="w-full gap-1.5" onClick={exitCounter}>
            <LogOut className="w-4 h-4" /> Exit counter mode
          </Button>
          <p className="text-[11px] text-muted-foreground">
            This device stays unlocked for 30 days. A club admin can revoke it at any time.
          </p>
        </Card>
      </div>
    );
  }

  if (!enabled) {
    return <div className="p-6 text-sm text-muted-foreground">Select a club to use counter mode.</div>;
  }

  if (boardError && !board) {
    return (
      <div className="min-h-[50vh] flex items-center justify-center p-4">
        <Card className="w-full max-w-sm p-6 space-y-3 text-center">
          <h1 className="text-base font-semibold">Counter mode could not open</h1>
          <p className="text-sm text-muted-foreground">
            {(boardError as any)?.message || "Something went wrong loading the bar counter."}
          </p>
          <Button className="w-full" onClick={() => refetch()}>Try again</Button>
        </Card>
      </div>
    );
  }

  if (isLoading || !board) {
    return (
      <div className="min-h-[50vh] flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="w-5 h-5 animate-spin" /> Loading the bar counter…
      </div>
    );
  }

  if (attendance.isLoading || attendance.error) return <div className="p-6 space-y-3"><p role={attendance.error ? "alert" : undefined} className="text-sm">{attendance.error ? "Could not check your working shift." : "Checking your shift…"}</p><Button onClick={() => attendance.refetch()}>Retry</Button><Button variant="outline" onClick={exitCounter}>Exit counter mode</Button></div>;
  if (attendance.data && !attendance.data.attendance && !cashUpOpen) return <ShiftStartDialog key={token} token={token} status={attendance.data} onStarted={() => { attendance.refetch(); setSwitchOpen(false); }} onExit={serverChoices.length > 1 ? () => { void endShift(); } : exitCounter} />;

  // ---- Board ------------------------------------------------------------
  return (
    <ClubCurrencyScope.Provider value={{ currency_code: board.currency_code }}>
    <div className="min-h-screen bg-background pb-80 xl:pr-80">
      <SEO title="Bar counter" description="Open tabs at the bar counter" path="/bar/counter" noIndex />

      <div className="sticky top-0 z-10 bg-background/95 backdrop-blur border-b px-4 py-3 flex flex-wrap gap-2 items-center justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-base font-semibold leading-tight">
              {board.club_name} · Bar counter
            </h1>
            {operator && (
              <Badge variant="secondary" className="gap-1 whitespace-nowrap">
                <UserCheck className="w-3.5 h-3.5" /> {operator}
              </Badge>
            )}
            {attendance.data?.attendance && <span className="text-xs text-muted-foreground">Paid from {new Date(attendance.data.attendance.paid_start).toLocaleTimeString("en-ZA", { timeZone: "Africa/Johannesburg", hour: "2-digit", minute: "2-digit" })}</span>}
            <Button
              size="sm"
              variant="ghost"
              className="h-6 px-2 text-xs"
              disabled={servingBusy}
              onClick={() => {
                setSwitchPin("");
                setSwitchOpen(true);
              }}
            >
              <Plus className="h-3 w-3 mr-1" /> Add barman
            </Button>
            {serverChoices.length > 1 && <div role="group" aria-label="Serving barman" className="flex flex-wrap gap-1">
              {serverChoices.map(server => <Button key={server.token} size="sm" variant={server.token === token ? "default" : "outline"} disabled={servingBusy} aria-pressed={server.token === token} onClick={() => { if (server.token !== token) selectServer(server); }}>
                <UserCheck className="h-3 w-3 mr-1" />{server.operator}
              </Button>)}
            </div>}
          </div>
          <p className="text-xs text-muted-foreground">
            {board.tabs.length} open tab{board.tabs.length === 1 ? "" : "s"} ·{" "}
            {money(board.tabs.reduce((s, t) => s + Number(t.total || 0), 0))} outstanding
          </p>
        </div>
        <div className="flex items-center gap-1 flex-wrap">
          <Button size="sm" variant="outline" className="gap-1" onClick={() => setClubUseOpen(true)}><Gift className="h-4 w-4" />Club sponsored</Button>
          {clubUseOpen && <CounterClubUseDialog key={token} token={token} operator={operator} items={board.items} onClose={() => setClubUseOpen(false)} />}
          <CounterBookingsButton token={token} operator={operator} />
          <Dialog open={!!removeLine} onOpenChange={(o) => { if (!o && !removing) { setRemoveLine(null); setRemoveReason(""); } }}>
            <DialogContent className="max-w-sm">
              <DialogHeader>
                <DialogTitle>Remove from tab?</DialogTitle>
                <DialogDescription>{removeLine?.label} ({money(removeLine?.total ?? 0)}) stays on the tab with a matching minus line, and the stock goes back. Your name and reason are recorded.</DialogDescription>
              </DialogHeader>
              <Input autoFocus aria-label="Reason for removing" placeholder="Reason, e.g. rang up by mistake" value={removeReason} onChange={(e) => setRemoveReason(e.target.value)} />
              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" disabled={removing} onClick={() => { setRemoveLine(null); setRemoveReason(""); }}>Keep it</Button>
                <Button variant="destructive" className="flex-1" disabled={removing || !removeReason.trim()} onClick={removeTabLine}>
                  {removing ? <Loader2 className="h-4 w-4 animate-spin" /> : "Remove item"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
          <Dialog open={tipsOpen} onOpenChange={setTipsOpen}><DialogContent className="max-w-2xl"><DialogHeader><DialogTitle>Staff tips</DialogTitle></DialogHeader>{tipsOpen && <StaffTips clubId={board.club_id} token={token} />}</DialogContent></Dialog>
          <Dialog open={cashUpOpen} onOpenChange={setCashUpOpen}><DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>Cash-up</DialogTitle></DialogHeader>{cashUpOpen && <CashUp clubId={board.club_id} token={token} tipsEnabled={Boolean(tipConfig?.enabled)} />}</DialogContent></Dialog>
          {tipConfig?.enabled && <Button size="sm" variant="outline" onClick={() => setTipsOpen(true)}>Staff tips</Button>}
          {tipConfig?.cash_up_enabled && <Button size="sm" variant="outline" onClick={() => setCashUpOpen(true)}>Cash-up</Button>}
          {board.venue_code && (
            <Button size="icon" variant="ghost" onClick={() => setMenuQrOpen(true)} aria-label="Show menu QR code" title="Menu QR code">
              <QrCode className="w-4 h-4" />
            </Button>
          )}
          <Button size="icon" variant="ghost" onClick={() => refetch()} aria-label="Refresh">
            <RefreshCw className="w-4 h-4" />
          </Button>
          <Button size="sm" variant="outline" className="gap-1" disabled={servingBusy} onClick={exitCounter}>
            <LogOut className="w-4 h-4" /> Exit counter mode
          </Button>
          {operator && (
            <Button
              size="sm"
              variant="outline"
              disabled={servingBusy}
              onClick={requestEndShift}
            >
              End shift
            </Button>
          )}
        </div>
      </div>

      {(
        <div className="px-4 pt-3 max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-1">
            <Button size="sm" variant={pane === "tabs" ? "default" : "outline"} onClick={() => setPane("tabs")}>Tabs</Button>
            <Button size="sm" variant={pane === "orders" ? "default" : "outline"} onClick={() => setPane("orders")}>Orders</Button>
            <Button size="sm" variant={pane === "paid" ? "default" : "outline"} onClick={() => setPane("paid")}>Paid since cash-up</Button>
          </div>
          {orderProcess && <BarOpenAndAlerts token={token} clubId={clubId} operator={operator} onShowOrders={() => setPane("orders")} />}
        </div>
      )}

      <aside className="hidden xl:block fixed right-4 top-36 w-72 z-30 max-h-[calc(100vh-10rem)] overflow-y-auto"><ShiftSummary data={shift.data} tipsEnabled={Boolean(tipConfig?.enabled)} /></aside>
      {pane === "paid" ? (
        <div className="p-4 space-y-3 max-w-7xl mx-auto">
          <div className="xl:hidden"><ShiftSummary data={shift.data} tipsEnabled={Boolean(tipConfig?.enabled)} /></div>
          <ShiftTabs data={shift.data} loading={shift.isLoading} />
        </div>
      ) : pane === "orders" ? (
        <div className="p-4 max-w-7xl mx-auto">
          <BarCounterOrders token={token} clubId={clubId} />
        </div>
      ) : settled ? (
        <div className="p-4 space-y-4 max-w-7xl mx-auto">
          <Card className="p-6 text-center space-y-3">
            <CheckCircle2 className="w-12 h-12 mx-auto text-green-600" />
            <div>
              <h2 className="text-lg font-semibold">Tab settled</h2>
              <p className="text-sm text-muted-foreground">{settled.tab.guest_name}</p>
            </div>
            <div className="text-3xl font-bold">{money(settled.tab.total)}</div>
            <Badge variant="secondary" className="text-sm capitalize">
              {settled.method === "member_account"
                ? `Charged to ${settled.memberName ?? "member account"}`
                : settled.method === "terminal"
                  ? "Card machine"
                  : "Cash"}
            </Badge>
            {settled.tab.lines.length > 0 && (
              <div className="text-left text-xs space-y-1 pt-2">
                <Separator />
                {settled.tab.lines.map((l, i) => (
                  <div key={i} className="flex justify-between">
                    <span>{l.quantity} × {l.name ?? "Item"}</span>
                    <span>{money(l.total)}</span>
                  </div>
                ))}
              </div>
            )}
          </Card>
          {receiptPrompt && (
            <Button variant="outline" className="w-full h-12" onClick={printSettled}>
              <Printer className="w-4 h-4 mr-2" /> Print invoice
            </Button>
          )}
          <Button className="w-full h-12" onClick={finishSettled}>
            Next customer
          </Button>
          <Dialog open={printAsk} onOpenChange={setPrintAsk}>
            <DialogContent className="max-w-sm">
              <DialogHeader>
                <DialogTitle>Do you want to print an invoice?</DialogTitle>
                <DialogDescription>
                  {settled.tab.guest_name} · {money(settled.tab.total)} · {settled.method === "member_account" ? "charged to member account" : settled.method === "terminal" ? "paid by card" : "paid in cash"}
                </DialogDescription>
              </DialogHeader>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" className="h-12" onClick={() => setPrintAsk(false)}>No</Button>
                <Button className="h-12" onClick={() => { setPrintAsk(false); printSettled(); }}>
                  <Printer className="w-4 h-4 mr-2" /> Yes, print
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      ) : !activeTab ? (
        <div className="p-4 space-y-4 max-w-7xl mx-auto">
          <Card className="p-3 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button" size="sm" className="h-9 gap-1.5"
                variant={newTabKind === "member" ? "default" : "outline"}
                onClick={() => setNewTabKind("member")}
              >
                <UserCheck className="w-4 h-4" /> Member
              </Button>
              <Button
                type="button" size="sm" className="h-9 gap-1.5"
                variant={newTabKind === "visitor" ? "default" : "outline"}
                onClick={() => setNewTabKind("visitor")}
              >
                <Plus className="w-4 h-4" /> Visitor
              </Button>
            </div>
            {newTabKind === "member" ? (
              <div className="space-y-1">
                <Input
                  placeholder="Search for member — name or number"
                  value={memberQuery}
                  onChange={(e) => setMemberQuery(e.target.value)}
                  className="h-11"
                  autoFocus
                />
                {memberSearching && <p className="text-[11px] text-muted-foreground px-1">Searching…</p>}
                {!memberSearching && memberQuery.trim().length >= 2 && memberResults.length === 0 && (
                  <p className="text-[11px] text-muted-foreground px-1">No active member matches — use Visitor for guests.</p>
                )}
                {memberResults.length > 0 && (
                  <div className="divide-y rounded-md border max-h-56 overflow-y-auto">
                    {memberResults.map((m) => (
                      <button
                        key={m.id} type="button" disabled={busy}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-muted/60 disabled:opacity-50"
                        onClick={() => openMemberTab(m.id)}
                      >
                        <span className="font-medium truncate">{m.display_name}</span>
                        {m.member_number != null && (
                          <span className="text-[11px] text-muted-foreground shrink-0">#{m.member_number}</span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row gap-2">
                <Input
                  placeholder="Visitor's name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && openTab()}
                  className="h-11"
                />
                <Input
                  placeholder="Cell number (required)"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && openTab()}
                  inputMode="tel"
                  className="h-11 sm:max-w-[180px]"
                />
                <Button className="h-11 gap-1" disabled={!newName.trim() || !newPhone.trim() || busy} onClick={openTab}>
                  <Plus className="w-4 h-4" /> Tab
                </Button>
              </div>
            )}
          </Card>

          {board.tabs.length > 0 && (
            <div className="relative max-w-md">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <Input
                aria-label="Search open tabs"
                placeholder="Search open tabs by name"
                autoComplete="off"
                value={tabSearch}
                onChange={event => setTabSearch(event.target.value)}
                className="h-10 pl-9 pr-10"
              />
              {tabSearch && (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label="Clear open-tab search"
                  className="absolute right-1 top-1 h-8 w-8"
                  onClick={() => setTabSearch("")}
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>
          )}

          {board.tabs.length === 0 ? (
            <Card className="p-8 text-center text-sm text-muted-foreground">
              No open tabs. Open one above when someone starts drinking.
            </Card>
          ) : visibleTabs.length === 0 ? (
            <Card className="p-8 text-center text-sm text-muted-foreground space-y-2">
              <p>No open tabs match “{tabSearch.trim()}”.</p>
              <Button type="button" variant="outline" size="sm" onClick={() => setTabSearch("")}>Clear search</Button>
            </Card>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-1.5">
              {visibleTabs.map((t) => (
                <Card
                  key={t.tab_id}
                  className={`p-2 flex flex-col gap-0.5 active:scale-[0.98] transition cursor-pointer min-w-0 ${t.status === "closing" ? "border-destructive" : ""}`}
                  onClick={() => setActiveTabId(t.tab_id)}
                  title={(t as any).phone || undefined}
                >
                  <div className="flex items-start justify-between gap-1">
                    <div className="font-semibold text-xs leading-tight truncate">{t.guest_name}</div>
                    <span className={`text-xs font-bold shrink-0 ${t.status === "closing" ? "text-destructive" : ""}`}>{money(t.total)}</span>
                  </div>
                  <div className="text-[10px] text-muted-foreground leading-tight truncate">
                    {t.club_member_id ? "Member" : "Visitor"}
                    {t.opened_source === "in_app" ? " · Self" : ""}
                    {" · "}{formatDistanceToNowStrict(new Date(t.opened_at))} · {t.lines.length} item{t.lines.length === 1 ? "" : "s"}
                  </div>
                  {(t.operator || t.status === "closing") && (
                    <div className="text-[10px] text-muted-foreground leading-tight truncate">
                      {t.operator ?? ""}
                      {t.status === "closing" && (t.settled_method === "terminal" ? " · awaiting card" : t.settled_method === "cash" ? " · awaiting cash" : " · online pending")}
                    </div>
                  )}
                </Card>
              ))}
            </div>
          )}
        </div>
      ) : (

        <div className="p-4 space-y-4 max-w-7xl mx-auto">
          <div className="flex items-center justify-between">
            <Button variant="ghost" size="sm" className="gap-1 -ml-2" onClick={() => setActiveTabId(null)}>
              <ArrowLeft className="w-4 h-4" /> All tabs
            </Button>
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setScanOpen(true)}>
              <ScanBarcode className="w-4 h-4" /> Scan item
            </Button>
          </div>

          <Card className="p-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-semibold">{activeTab.guest_name}</div>
                {(activeTab as any).phone && (
                  <div className="text-[11px] text-muted-foreground">{(activeTab as any).phone}</div>
                )}
              </div>
              <Badge variant="secondary" className="text-sm">{money(activeTab.total)}</Badge>
            </div>
            {activeTab.lines.length > 0 && (
              <>
                <Separator className="my-2" />
                <div className="space-y-1 text-xs">
                  {activeTab.lines.map((l, i) => (
                    <div key={l.sale_id ?? i} className="flex items-center justify-between gap-2">
                      <span className={l.is_reversal ? "text-destructive" : l.reversed ? "line-through text-muted-foreground" : undefined}>{l.is_reversal ? "Removed: " : ""}{l.quantity} × {l.name ?? "Item"}</span>
                      <span className={`flex items-center gap-1 ${l.is_reversal ? "text-destructive" : ""}`}>
                        {money(l.total)}
                        {activeTab.status === "open" && l.sale_id && !l.paid && !l.is_reversal && !l.reversed && (
                          <Button type="button" size="icon" variant="ghost" className="h-6 w-6" disabled={busy}
                            aria-label={`Remove ${l.quantity} × ${l.name ?? "item"} from tab`}
                            onClick={() => setRemoveLine({ saleId: l.sale_id!, label: `${l.quantity} × ${l.name ?? "Item"}`, total: l.total })}>
                            <XCircle className="h-4 w-4" />
                          </Button>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </Card>

          {menuDivisions.length > 1 && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Bar or shop">
              {menuDivisions.map(d => <Button key={d.key} type="button" size="sm" variant={activeDivision === d.key ? "default" : "outline"} aria-pressed={activeDivision === d.key} onClick={() => { setDivision(d.key); setCategory(null); setItemSearch(""); }}>{d.label}</Button>)}
            </div>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2" role="group" aria-label="Product categories">
            {categoryKeys.map(key => (
              <Button key={key} type="button" variant={activeCategory === key ? "default" : "outline"} aria-pressed={activeCategory === key}
                onClick={() => { setCategory(key); setItemSearch(""); }}
                className="h-auto min-h-14 min-w-0 gap-2 px-2 py-2 text-[13px] leading-tight whitespace-normal">
                <span className="text-2xl shrink-0" aria-hidden="true">{key === "_specials" ? "⭐" : BAR_CATEGORY_EMOJI[key] || "📦"}</span>
                <span className="min-w-0 break-words">{key === "_specials" ? "Specials" : key === "_other" ? "Other items" : categoryLabel(categoryRows, key)}</span>
              </Button>
            ))}
          </div>
          <Input aria-label="Search products" placeholder="Search products" value={itemSearch} onChange={e => setItemSearch(e.target.value)} className="h-10" />
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
            {visibleItems.map((item) => {
              const qty = cart[item.id] ?? 0;
              return (
                <Card key={item.id} className={`relative p-1.5 flex flex-col gap-1 ${qty > 0 ? "ring-2 ring-primary" : ""}`}>
                  <Button type="button" variant="ghost" aria-label={`Add ${item.name}`} onClick={() => setCart(c => ({ ...c, [item.id]: (c[item.id] ?? 0) + 1 }))}
                    className="h-auto min-w-0 w-full p-0 flex flex-col items-center gap-1 whitespace-normal hover:bg-accent/50">
                    <span className="w-full h-24 sm:h-28 rounded-md overflow-hidden bg-muted flex items-center justify-center">
                      {item.image_url ? <img src={item.image_url} alt="" className="w-full h-full object-cover" loading="lazy" /> : <span className="text-3xl" aria-hidden="true">{barProductEmoji(item)}</span>}
                    </span>
                    <span className="text-[11px] font-medium leading-tight text-center break-words line-clamp-2 min-h-7 w-full">{item.name}</span>
                    <span className="text-[11px] text-muted-foreground">{money(item.price)}</span>
                  </Button>
                  <div className="flex items-center justify-between mt-auto pt-1">
                    <Button
                      size="icon" variant="outline" className="h-9 w-9" disabled={qty === 0} aria-label={`Remove ${item.name}`}
                      onClick={() => setCart((c) => ({ ...c, [item.id]: Math.max(0, (c[item.id] ?? 0) - 1) }))}
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </Button>
                    <span className="text-sm font-semibold w-6 text-center tabular-nums">{qty}</span>
                    <Button
                      size="icon" variant="outline" className="h-9 w-9" aria-label={`Add ${item.name}`}
                      onClick={() => setCart((c) => ({ ...c, [item.id]: (c[item.id] ?? 0) + 1 }))}
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
          {visibleItems.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{itemSearch ? "No products match your search." : "No products in this category."}</p>}

          <div className="fixed bottom-16 md:bottom-0 left-0 right-0 xl:right-80 z-40 border-t bg-background p-3 space-y-2 max-h-[45vh] overflow-y-auto">
            <div className="max-w-7xl mx-auto space-y-2">
            {tipConfig?.enabled && <Button size="sm" variant="outline" onClick={() => setTipsOpen(true)}>Staff tips / Cash payout</Button>}
            {activeTab.status === "closing" && activeTab.settled_method === "online" && (
              <div className="space-y-2 rounded-md border border-destructive/40 bg-destructive/5 p-2">
                <p className="text-xs">Waiting for an online card payment. If the customer shows you the payment went through, approve it here. If they stopped or it got stuck, cancel it and choose another way to pay.</p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm" className="h-9 shrink-0" disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        // Ask the card provider first — if it already confirms the
                        // payment, no manual approval is needed.
                        const { data: res } = await supabase.functions.invoke("bar-card-verify", {
                          body: { tab_id: activeTab.tab_id, tab_token: (activeTab as any).token },
                        });
                        if ((res as any)?.status === "paid") {
                          toast.success("Payment confirmed by the card provider — tab settled");
                          await refetch();
                          invalidate();
                          return;
                        }
                        const reason = window.prompt(
                          `The card provider has not confirmed this payment yet. Only approve if the customer showed you proof of payment for ${money(activeTab.total)}. Note for the record (optional):`,
                          "Customer showed payment confirmation",
                        );
                        if (reason === null) return;
                        const { data, error } = await (supabase as any).rpc("bar_counter_approve_online", {
                          _tab_id: activeTab.tab_id, _token: token, _club_id: clubId, _reason: reason || null,
                        });
                        if (error) throw error;
                        toast.success((data as any)?.already ? "Already settled — no second payment recorded" : "Payment approved — tab settled");
                        await refetch();
                        invalidate();
                      } catch (e: any) {
                        toast.error(e?.message ?? "Could not approve the payment");
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Approve payment received
                  </Button>
                  <Button
                    size="sm" variant="outline" className="h-9 shrink-0" disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const result = await cancelTabCardPayment(activeTab.tab_id, (activeTab as any).token);
                        toast.success(cancelTabCardMessage[result]);
                        await refetch();
                        invalidate();
                      } catch (e: any) {
                        toast.error(e?.message ?? "Could not cancel the card payment");
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Cancel card payment
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Customer rather paying at the bar? Take the payment here — the online attempt is replaced and their phone shows the tab as paid.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {board.cash_enabled && (
                    <Button
                      size="sm" variant="outline" className="h-9 shrink-0 gap-1.5" disabled={busy}
                      onClick={() => { if (window.confirm(`Confirm ${money(activeTab.total)} cash received instead of the online payment?`)) settle("cash"); }}
                    >
                      <Banknote className="w-4 h-4" /> Paid cash
                    </Button>
                  )}
                  {board.card_enabled && (
                    <Button
                      size="sm" variant="outline" className="h-9 shrink-0 gap-1.5" disabled={busy}
                      onClick={() => { if (window.confirm(`Confirm ${money(activeTab.total)} card machine payment received instead of the online payment? Only confirm if the machine showed APPROVED.`)) settle("terminal"); }}
                    >
                      <CreditCard className="w-4 h-4" /> Swipe at bar
                    </Button>
                  )}
                </div>
              </div>
            )}
            {activeTab.status === "closing" && (activeTab.settled_method === "terminal" || activeTab.settled_method === "cash") && (
              <div className="space-y-2 rounded-md border border-amber-500/60 bg-amber-500/10 p-3" aria-live="polite">
                <p className="text-sm font-semibold">
                  {activeTab.settled_method === "terminal" ? "Awaiting card swipe" : "Awaiting cash"} · {money(activeTab.total)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {activeTab.settled_method === "terminal"
                    ? "Not paid yet. Take the card on the card machine and only confirm once the machine shows APPROVED."
                    : "Not paid yet. Confirm only once you have the cash."}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    className="h-11 gap-2" disabled={busy}
                    onClick={() => {
                      const label = activeTab.settled_method === "terminal" ? "card" : "cash";
                      if (window.confirm(`Confirm ${money(activeTab.total)} ${label} payment received for ${activeTab.guest_name}?`)) {
                        settle(activeTab.settled_method as "terminal" | "cash");
                      }
                    }}
                  >
                    {activeTab.settled_method === "terminal" ? <CreditCard className="w-4 h-4" /> : <Banknote className="w-4 h-4" />}
                    {activeTab.settled_method === "terminal" ? "Confirm card payment received" : "Confirm cash received"}
                  </Button>
                  <Button
                    variant="outline" className="h-11" disabled={busy}
                    onClick={async () => {
                      const reason = window.prompt(activeTab.settled_method === "terminal" ? "Why was it not paid? (e.g. card declined)" : "Why was it not paid?", activeTab.settled_method === "terminal" ? "Card declined" : "");
                      if (reason === null) return;
                      setBusy(true);
                      try {
                        const { error } = await (supabase as any).rpc("bar_counter_reopen_tab", {
                          _tab_id: activeTab.tab_id, _reason: reason, _token: token, _club_id: clubId,
                        });
                        if (error) throw error;
                        toast.success("Not paid — the tab is open again. Nothing was charged.");
                        await refetch();
                        invalidate();
                      } catch (e: any) {
                        toast.error(e?.message ?? "Could not update the tab");
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    {activeTab.settled_method === "terminal" ? "Declined / not paid" : "Not paid"}
                  </Button>
                </div>
              </div>
            )}
            <Button className="w-full h-12 gap-2" disabled={cartTotal <= 0 || busy} onClick={addRound}>
              <Receipt className="w-4 h-4 shrink-0" />
              <span className="truncate">
                Add {money(cartTotal)} to {activeTab.guest_name}'s tab
                {activeTab.total > 0 && (
                  <span className="font-normal opacity-80">
                    {" "}· existing {money(activeTab.total)}
                    {cartTotal > 0 ? ` → ${money(activeTab.total + cartTotal)}` : ""}
                  </span>
                )}
              </span>
            </Button>

            {activeTab.status === "open" && activeTab.club_member_id && (board.cash_enabled || board.card_enabled) && (
              <Button
                variant="outline" className="w-full h-11 gap-2" disabled={busy}
                onClick={() => { setTopUpAmount(""); setTopUpOpen(true); }}
              >
                <Wallet className="w-4 h-4" /> Top-up member account
              </Button>
            )}
            {activeTab.status !== "closing" && (board.cash_enabled || board.card_enabled || board.account_enabled !== false || onlineAvailable) && (
              <Button
                className="w-full h-12 gap-2 bg-accent text-accent-foreground hover:bg-accent/90"
                disabled={busy || activeTab.total <= 0}
                onClick={() => setSettleOpen(true)}
              >
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <span className="truncate">Settle customer's account now · {money(activeTab.total)}</span>
              </Button>
            )}
            {activeTab.status === "open" && activeTab.total <= 0 && (
              <Button
                variant="ghost" className="w-full h-10 gap-2 text-muted-foreground"
                disabled={busy}
                onClick={async () => {
                  if (!window.confirm(`Close ${activeTab.guest_name}'s tab with no charge? Nothing was bought on it.`)) return;
                  setBusy(true);
                  try {
                    const { error } = await (supabase as any).rpc("bar_counter_close_empty_tab", {
                      _tab_id: activeTab.tab_id, _token: token, _club_id: clubId,
                    });
                    if (error) throw error;
                    toast.success("Tab closed — no charge");
                    setActiveTabId(null);
                    await refetch();
                    invalidate();
                  } catch (e: any) {
                    toast.error(e?.message ?? "Could not close the tab");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <XCircle className="w-4 h-4" /> Close tab — no charge
              </Button>
            )}
            {board.online_enabled !== false && !onlineAvailable && (
              <p className="text-[11px] text-muted-foreground text-center">
                Online card payment isn't available at the bar yet for {board.payment_gateway ? board.payment_gateway.toUpperCase() : "this club's payment gateway"}.
              </p>
            )}
            </div>
          </div>

          <Dialog open={onlineOpen} onOpenChange={setOnlineOpen}>
            <DialogContent className="max-w-sm">
              <DialogHeader>
                <DialogTitle>Pay {money(activeTab.total)} online</DialogTitle>
                <DialogDescription className="text-xs">
                  {activeTab.guest_name} scans this code with their phone and pays the tab by card. The tab closes automatically once the payment is confirmed.
                </DialogDescription>
              </DialogHeader>
              {onlineLink && (
                <div className="flex flex-col items-center gap-3 py-2">
                  <div className="rounded-lg bg-background p-3 border"><QRCodeSVG value={onlineLink} size={220} /></div>
                  <Button variant="outline" size="sm" onClick={() => { navigator.clipboard?.writeText(onlineLink); toast.success("Link copied"); }}>Copy link</Button>
                </div>
              )}
              <Button className="w-full" onClick={() => { setOnlineOpen(false); refetch(); }}>Done</Button>
            </DialogContent>
          </Dialog>
          <PaymentMethodConfirm
            method={payConfirm}
            amount={money(activeTab.total)}
            name={activeTab.guest_name}
            onCancel={() => setPayConfirm(null)}
            onConfirm={() => {
              const m = payConfirm; setPayConfirm(null); setSettleOpen(false);
              if (m === "cash") settle("cash");
              else if (m === "card") settle("terminal");
              else if (m === "account") chargeLinkedMember();
            }}
          />
          <Dialog open={settleOpen} onOpenChange={open => { if (!busy) setSettleOpen(open); }}>
            <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>Settle {activeTab.guest_name}'s tab · {money(activeTab.total)}</DialogTitle>
                <DialogDescription className="text-xs">Choose how the customer is paying.</DialogDescription>
              </DialogHeader>
              {tipConfig?.enabled && (
                <TipEditor
                  subtotal={(activeTab.subtotal ?? activeTab.total) + cartTotal}
                  choice={tipChoice}
                  onChange={setTipChoice}
                  staff={tipConfig.staff}
                  disabled={busy}
                  fixedStaff
                />
              )}
              <div className="space-y-2 pt-2">
                {board.cash_enabled && (
                  <Button
                    className={`w-full h-16 gap-3 justify-start text-base font-bold ${PAY_METHOD_STYLE.cash.className}`}
                    disabled={busy || activeTab.total <= 0}
                    onClick={() => setPayConfirm("cash")}
                  >
                    <Banknote className="w-7 h-7" /> Paid CASH at counter
                  </Button>
                )}
                {board.card_enabled && (
                  <Button
                    className={`w-full h-16 gap-3 justify-start text-base font-bold mt-3 ${PAY_METHOD_STYLE.card.className}`}
                    disabled={busy || activeTab.total <= 0}
                    onClick={() => setPayConfirm("card")}
                  >
                    <CreditCard className="w-7 h-7" /> CARD swiped at card machine
                  </Button>
                )}
                {board.account_enabled !== false && (
                  <Button
                    className={`w-full h-16 gap-3 justify-start text-base font-bold mt-3 ${PAY_METHOD_STYLE.account.className}`}
                    disabled={busy || activeTab.total <= 0}
                    onClick={() => {
                      if (activeTab.club_member_id) {
                        setPayConfirm("account");
                      } else {
                        setSettleOpen(false); setMemberNumber(""); setMemberOpen(true);
                      }
                    }}
                  >
                    <UserCheck className="w-7 h-7" /> Charge MEMBER ACCOUNT
                  </Button>
                )}
                {onlineAvailable && (
                  <Button
                    className="w-full h-12 gap-2 justify-start"
                    disabled={busy || activeTab.total <= 0}
                    onClick={async () => {
                      try {
                        const quote = tipConfig?.enabled ? tipQuote((activeTab.subtotal ?? activeTab.total) + cartTotal, tipChoice) : null;
                        if (quote?.tip && !tipConfig?.online_tips_ready) throw new Error("Online tips await payment release; choose cash, card at the bar or member account.");
                        if (!(await flushCart(activeTab.tab_id))) return;
                        if (quote) {
                          const { error } = await supabase.rpc("bar_set_tab_tip" as any, { _tab_id: activeTab.tab_id, _tab_token: activeTab.token, _amount: quote.tip, _staff_id: tipChoice.staffId || null, _counter_token: token });
                          if (error) throw error;
                          await refetch();
                        }
                        setSettleOpen(false);
                        setOnlineOpen(true);
                      } catch (e) { toast.error(e instanceof Error ? e.message : "Could not prepare payment"); }
                    }}
                  >
                    <Smartphone className="w-5 h-5" /> Pay with card online
                  </Button>
                )}
                <Button variant="ghost" className="w-full h-10" disabled={busy} onClick={() => setSettleOpen(false)}>Keep tab open</Button>
              </div>
            </DialogContent>
          </Dialog>
          <Dialog open={topUpOpen} onOpenChange={setTopUpOpen}>
            <DialogContent className="max-w-sm">
              <DialogHeader>
                <DialogTitle>Top up {activeTab.guest_name}'s account</DialogTitle>
                <DialogDescription className="text-xs">
                  Take cash, swipe the card, or let the member pay online, then confirm. It reduces what the member owes (or puts their account in credit) and settles outstanding fees first — the same as an online top-up.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <span className="text-sm text-muted-foreground">R</span>
                  <Input
                    inputMode="decimal" autoFocus value={topUpAmount}
                    onChange={(e) => setTopUpAmount(e.target.value)}
                    placeholder="0.00" aria-label="Top-up amount"
                  />
                </div>
                <div className="grid gap-2 grid-cols-1">
                  {board.cash_enabled && (
                    <Button variant="outline" className="h-11 gap-2" disabled={topUpBusy} onClick={() => confirmTopUp("cash")}>
                      <Banknote className="w-4 h-4" /> Paid cash
                    </Button>
                  )}
                  {board.card_enabled && (
                    <Button className="h-11 gap-2" disabled={topUpBusy} onClick={() => confirmTopUp("card")}>
                      <CreditCard className="w-4 h-4" /> Swipe at bar
                    </Button>
                  )}
                  <div className="rounded-lg border p-3 space-y-2 text-center">
                    <p className="text-xs font-medium flex items-center justify-center gap-1"><Smartphone className="w-3.5 h-3.5" /> Pay online on own phone</p>
                    {Number(topUpAmount) > 0 ? (
                      <>
                        <div className="inline-block rounded bg-background p-2 border">
                          <QRCodeSVG value={`${window.location.origin}/my-account?topup=${(Math.round(Number(topUpAmount) * 100) / 100).toFixed(2)}`} size={160} />
                        </div>
                        <p className="text-[11px] text-muted-foreground">Member scans, signs in and pays by card. It shows on their account automatically — nothing to confirm here.</p>
                      </>
                    ) : (
                      <p className="text-[11px] text-muted-foreground">Enter the amount to show a QR code.</p>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Double-clicks are safe — each confirmation is recorded once.
                </p>
              </div>
            </DialogContent>
          </Dialog>

          <Dialog open={memberOpen} onOpenChange={setMemberOpen}>
            <DialogContent className="max-w-sm">
              <DialogHeader>
                <DialogTitle>Charge to a member account</DialogTitle>
                <DialogDescription className="text-xs">
                  Enter the member's number. They then approve {money(activeTab.total)} with a one-time code sent to their phone by SMS or WhatsApp — staff cannot approve it.
                </DialogDescription>
              </DialogHeader>
              <Input
                inputMode="numeric" autoFocus value={memberNumber}
                onChange={(e) => setMemberNumber(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && identifyMember()}
                className="h-12 text-center text-xl tracking-widest"
                placeholder="Member number"
              />
              <Button className="w-full h-11" disabled={!memberNumber.trim() || identifying} onClick={identifyMember}>
                {identifying ? <Loader2 className="w-4 h-4 animate-spin" /> : "Continue"}
              </Button>
            </DialogContent>
          </Dialog>

          <ProductScanDialog
            open={scanOpen}
            onOpenChange={setScanOpen}
            items={board?.items ?? []}
            onItem={(item) => { setScannedItem(item); setScanQty(1); }}
          />

          <Dialog open={!!scannedItem} onOpenChange={(o) => { if (!o) setScannedItem(null); }}>
            <DialogContent className="max-w-xs">
              <DialogHeader>
                <DialogTitle>{scannedItem?.name}</DialogTitle>
                <DialogDescription>
                  {scannedItem ? money(scannedItem.price) : ""} each — set the quantity to add to {activeTab.guest_name}'s tab.
                </DialogDescription>
              </DialogHeader>
              <div className="flex items-center justify-center gap-3 py-2">
                <Button
                  size="icon" variant="outline" className="h-10 w-10"
                  disabled={scanQty <= 1}
                  onClick={() => setScanQty((q) => Math.max(1, q - 1))}
                >
                  <Minus className="w-4 h-4" />
                </Button>
                <Input
                  type="number"
                  min={1}
                  value={scanQty}
                  onChange={(e) => setScanQty(Math.max(1, parseInt(e.target.value, 10) || 1))}
                  className="w-20 h-12 text-center text-xl font-semibold"
                />
                <Button
                  size="icon" variant="outline" className="h-10 w-10"
                  onClick={() => setScanQty((q) => q + 1)}
                >
                  <Plus className="w-4 h-4" />
                </Button>
              </div>
              <Button
                className="w-full h-11"
                onClick={() => {
                  if (!scannedItem) return;
                  setCart((c) => ({ ...c, [scannedItem.id]: (c[scannedItem.id] ?? 0) + scanQty }));
                  toast.success(`Added ${scanQty} × ${scannedItem.name}`);
                  setScannedItem(null);
                  // Reopen the scanner so the next item can be scanned immediately.
                  setScanOpen(true);
                }}
              >
                Add to tab{scannedItem ? ` — ${money(scannedItem.price * scanQty)}` : ""}
              </Button>
            </DialogContent>
          </Dialog>

          {identified && (
            <BarOtpDialog
              open={pinOpen}
              onOpenChange={(o) => { setPinOpen(o); if (!o) setIdentified(null); }}
              clubMemberId={identified.id}
              memberName={identified.display_name}
              amountLabel={money(activeTab.total)}
              mode="counter"
              counterToken={token}
              tabToken={activeTab.token}
              onVerified={chargeMemberAccount}
            />
          )}
        </div>
      )}

      <Dialog open={endShiftOpen} onOpenChange={open => { if (!endingShift) setEndShiftOpen(open); }}>
        <DialogContent className="max-w-sm" onEscapeKeyDown={e => { if (endingShift) e.preventDefault(); }} onInteractOutside={e => { if (endingShift) e.preventDefault(); }}>
          <DialogHeader><DialogTitle>End whose shift?</DialogTitle><DialogDescription>Select the barmen to clock out on this counter.</DialogDescription></DialogHeader>
          {serverChoices.length > 1 && <label className="flex items-center gap-3 py-2 font-medium">
            <Checkbox aria-label={serverChoices.length === 2 ? "Both barmen" : "All barmen"} disabled={endingShift} checked={endingTokens.length === serverChoices.length ? true : endingTokens.length ? "indeterminate" : false} onCheckedChange={checked => setEndingTokens(checked === true ? serverChoices.map(s => s.token) : [])} />
            {serverChoices.length === 2 ? "Both barmen on this counter" : "All barmen on this counter"}
          </label>}
          <div className="border-t pt-2 space-y-2">
            {serverChoices.map(server => <label key={server.token} className="flex items-center gap-3 py-2 text-sm">
              <Checkbox aria-label={`End shift for ${server.operator}`} disabled={endingShift} checked={endingTokens.includes(server.token)} onCheckedChange={checked => setEndingTokens(current => checked === true ? [...current.filter(t => t !== server.token), server.token] : current.filter(t => t !== server.token))} />
              {server.operator}
            </label>)}
          </div>
          <div className="flex gap-2"><Button variant="outline" disabled={endingShift} onClick={() => setEndShiftOpen(false)}>Cancel</Button><Button className="flex-1" disabled={endingShift || !endingTokens.length} onClick={endSelectedShifts}>{endingShift ? <Loader2 className="h-4 w-4 animate-spin" /> : "End selected shifts"}</Button></div>
        </DialogContent>
      </Dialog>

      <Dialog open={switchOpen} onOpenChange={(o) => { if (o) setSwitchOpen(true); else setSwitchOpen(false); }}>
        <DialogContent className="max-w-sm" onInteractOutside={(e) => e.preventDefault()}>
          <DialogHeader>
            <DialogTitle>{operator ? "Add another barman" : "Who is serving?"}</DialogTitle>
            <DialogDescription>
              Enter the other barman's personal counter PIN to join this shift.
            </DialogDescription>
          </DialogHeader>
          <Input
            inputMode="numeric"
            type="password"
            aria-label="Switch staff counter PIN"
            autoFocus
            value={switchPin}
            maxLength={8}
            onChange={(e) => setSwitchPin(e.target.value.replace(/\D/g, ""))}
            onKeyDown={(e) => e.key === "Enter" && switchServer()}
            placeholder="••••"
            className="h-14 text-center text-2xl tracking-[0.4em]"
          />
          <Button className="w-full h-12" disabled={switchPin.length < 4 || unlocking} onClick={switchServer}>
            {unlocking ? <Loader2 className="w-4 h-4 animate-spin" /> : "Add barman"}
          </Button>
        </DialogContent>
      </Dialog>

      <Dialog open={menuQrOpen} onOpenChange={setMenuQrOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Menu QR code</DialogTitle>
            <DialogDescription className="text-xs">
              Customers scan this to open the {board.club_name} menu on their phone, order and pay. Show it on screen or print it for the counter.
            </DialogDescription>
          </DialogHeader>
          {board.venue_code && (
            <div className="flex flex-col items-center gap-3 py-2">
              <div className="rounded-lg bg-background p-3 border">
                <QRCodeSVG value={`${window.location.origin}/s/${board.venue_code}`} size={220} />
              </div>
              <Button
                variant="outline" size="sm"
                onClick={() => { navigator.clipboard?.writeText(`${window.location.origin}/s/${board.venue_code}`); toast.success("Link copied"); }}
              >
                Copy link
              </Button>
            </div>
          )}
          <Button className="w-full" onClick={() => setMenuQrOpen(false)}>Done</Button>
        </DialogContent>
      </Dialog>
      <Dialog open={!!dupConfirm} onOpenChange={(o) => { if (!o && dupConfirm) { dupConfirm.resolve(false); setDupConfirm(null); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Already ordered on the app</DialogTitle>
            <DialogDescription>
              The customer already ordered {dupConfirm?.names.join(", ")} on the app for this tab in the last 10 minutes. It's already on the tab. Add another one?
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" className="h-12" onClick={() => { dupConfirm?.resolve(false); setDupConfirm(null); }}>No, don't add it</Button>
            <Button className="h-12" onClick={() => { dupConfirm?.resolve(true); setDupConfirm(null); }}>Yes, add another</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
    </ClubCurrencyScope.Provider>
  );
}
