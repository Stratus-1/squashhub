import { ReactNode, useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Club, useFeeCategories, useUpdateClub } from "@/hooks/use-club";
import { useClubCurrency } from "@/hooks/use-currency";
import { useBookingCategoryRules, useSaveBookingCategoryRules } from "@/hooks/use-booking-category-rules";
import { clubBooksThroughGobook } from "@/lib/bookings/gobook-change";
import {
  CategoryRule, LATE_CANCEL_LABEL, LateCancelMode, RuleField, emptyRule, ruleFollowsStandard, standardRules, clubLateCancelMode,
} from "@/lib/bookings/category-rules";
import { EditLock, useEditLock } from "./setup/EditLock";
import { DefaultCreditNote } from "./CreditBookingCrossRef";
import { hourlyLightFeeFromSlot, lightFeePerSlot } from "@/lib/bookings/light-fee-display";

const yesNo = (v: boolean) => (v ? "Yes" : "No");
const cellCls = "h-7 w-full min-w-[4.5rem] rounded-md border border-input bg-background px-1.5 text-xs text-foreground disabled:opacity-100";
const tableCls = "w-full lg:w-auto border-collapse text-xs [&_th]:!text-[12px] [&_td]:!text-[12px] [&_input]:!text-[12px] [&_select]:!text-[12px] [&_span]:!text-[12px]";
const changedCls = "!border-warning/50 !bg-warning/10 font-semibold";
// Colour the effective choice, including inherited values; keep labels as the non-colour cue.
const boolTone = (value: boolean) => value
  ? "!border-success/40 !bg-success/10"
  : "!border-destructive/35 !bg-destructive/10";
const cancelTone = (mode: LateCancelMode) => mode === "allowed"
  ? boolTone(true) : mode === "not_allowed" ? boolTone(false) : "!border-warning/50 !bg-warning/10";
const differs = (value: number | null, standard: number) => value !== null && value !== standard;

type Std = { max_per_day: number; max_peak_per_day: number; peak_limit_off_same_day: boolean; booking_limit_off_same_day: boolean; advance_days: number; back_to_back_blocked: boolean; allow_simultaneous_court_bookings: boolean; light_fee_per_hour: number; min_booking_balance: number | null; solo_allowed: boolean; peak_cancel_restrict_enabled: boolean; peak_penalties_enabled: boolean; peak_late_cancel_allowed: boolean; peak_late_cancel_fee: number; peak_no_show_fee: number };
const stdOf = (club: Club): Std => {
  const s = standardRules(club);
  return { max_per_day: s.max_per_day, max_peak_per_day: s.max_peak_per_day, peak_limit_off_same_day: s.peak_limit_off_same_day, booking_limit_off_same_day: s.booking_limit_off_same_day, advance_days: s.advance_days, back_to_back_blocked: s.back_to_back_blocked, allow_simultaneous_court_bookings: !!(club as any).allow_simultaneous_court_bookings, light_fee_per_hour: s.peak_light_fee_per_hour, min_booking_balance: s.min_booking_balance, solo_allowed: s.solo_allowed, peak_cancel_restrict_enabled: !!(club as any).peak_cancel_restrict_enabled, peak_penalties_enabled: !!(club as any).peak_penalties_enabled, peak_late_cancel_allowed: !!(club as any).peak_late_cancel_allowed, peak_late_cancel_fee: s.late_cancel_penalty, peak_no_show_fee: s.no_show_penalty };
};

/** Yes / No choice for a membership type; blank follows the club standard. */
function BoolCell({ value, standard, onChange, label }: { value: boolean | null; standard: boolean; onChange: (v: boolean | null) => void; label: string }) {
  return (
    <select aria-label={label} className={cn(cellCls, boolTone(value ?? standard), value !== null && value !== standard && "font-semibold")} value={value === null ? "" : value ? "y" : "n"}
      onChange={(e) => onChange(e.target.value === "" ? null : e.target.value === "y")}>
      <option value="">= {yesNo(standard)}</option>
      <option value="y">Yes</option>
      <option value="n">No</option>
    </select>
  );
}

/** Number for a membership type; empty follows the club standard (shown as the placeholder). */
function NumCell({ value, standard, onChange, label, min, max, prefix }: { value: number | null; standard: number; onChange: (v: number | null) => void; label: string; min: number; max: number; prefix?: string }) {
  return (
    <input type="number" inputMode="numeric" aria-label={label} min={min} max={max} step={1}
      className={cn(cellCls, differs(value, standard) && changedCls)} placeholder={`= ${prefix ?? ""}${standard}`} value={value ?? ""}
      onChange={(e) => {
        if (e.target.value === "") return onChange(null);
        const n = Math.round(Number(e.target.value));
        onChange(Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null);
      }} />
  );
}

/** Per-slot money amount; empty follows the club standard and zero means free. Stored hourly. */
function MoneyCell({ value, standard, onChange, label, prefix, slotMinutes }: { value: number | null; standard: number; onChange: (v: number | null) => void; label: string; prefix: string; slotMinutes: number }) {
  const displayed = value === null ? null : lightFeePerSlot(value, slotMinutes);
  return (
    <input type="number" inputMode="decimal" aria-label={label} min={0} max={100000} step={0.01}
      className={cn(cellCls, "min-w-[5rem]", differs(value, standard) && changedCls)} placeholder={`= ${prefix}${lightFeePerSlot(standard, slotMinutes)}`} value={displayed ?? ""}
      onChange={(e) => {
        if (e.target.value === "") return onChange(null);
        const n = Number(e.target.value);
        onChange(Number.isFinite(n) ? hourlyLightFeeFromSlot(Math.min(100000, Math.max(0, n)), slotMinutes) : null);
      }} />
  );
}

/** Minimum-balance choice: inherit, explicitly no minimum, or this type's own amount. */
function MinBalanceCell({ amount, disabled, standard, onChange, label, prefix }: {
  amount: number | null; disabled: boolean | null; standard: number | null; label: string; prefix: string;
  onChange: (next: { amount: number | null; disabled: boolean | null }) => void;
}) {
  const mode = disabled === true ? "off" : amount !== null ? "amount" : "";
  const different = mode === "off" ? standard !== null : amount !== null && amount !== standard;
  return (
    <div className="min-w-[10rem] space-y-1">
      <select aria-label={`${label} choice`} className={cn(cellCls, different && changedCls)} value={mode}
        onChange={(e) => {
          if (e.target.value === "off") onChange({ amount: null, disabled: true });
          else if (e.target.value === "amount") onChange({ amount: standard ?? 0, disabled: null });
          else onChange({ amount: null, disabled: null });
        }}>
        <option value="">= {standard === null ? "No minimum" : `${prefix}${standard}`}</option>
        <option value="off">No minimum</option>
        <option value="amount">Own amount</option>
      </select>
      {mode === "amount" && (
        <input type="number" inputMode="decimal" aria-label={`${label} amount`} min={0} max={100000} step={0.01}
          className={cn(cellCls, "min-w-[5rem]", different && changedCls)} value={amount ?? ""}
          onChange={(e) => {
            const n = Number(e.target.value);
            onChange({ amount: Number.isFinite(n) ? Math.round(Math.min(100000, Math.max(0, n)) * 100) / 100 : 0, disabled: null });
          }} />
      )}
    </div>
  );
}

const Th = ({ children, className }: { children: ReactNode; className?: string }) => (
  <th className={cn("px-1.5 py-1.5 text-center align-middle lg:max-w-[7rem] text-xs font-semibold leading-tight text-muted-foreground", className)}>{children}</th>
);
const Td = ({ children, className }: { children: ReactNode; className?: string }) => <td className={cn("px-1.5 py-1 align-middle lg:w-[5rem] first:lg:w-auto", className)}>{children}</td>;

/**
 * Rules per membership type: one table for peak hours and one for normal hours.
 * The Club standard row is the club's saved rule; a membership type stores only what differs.
 */
export function BookingCategoryRulesMatrix({ club, children }: { club: Club; children?: ReactNode }) {
  const c = club as any;
  const gobook = clubBooksThroughGobook(c);
  const lighting = !!c.lights_integration_enabled;
  const { symbol } = useClubCurrency();
  const { data: categories = [] } = useFeeCategories(club.id);
  const { data: saved = [] } = useBookingCategoryRules(gobook ? undefined : club.id);
  const updateClub = useUpdateClub();
  const saveRules = useSaveBookingCategoryRules(club.id);


  const types = useMemo(
    () => (categories as any[]).filter((f) => f.active !== false && !f.visitor_pass_kind && !f.is_non_playing),
    [categories],
  );
  const fromSaved = () => Object.fromEntries(types.map((t) => [t.id, { ...emptyRule(t.id), ...(saved.find((r) => r.fee_category_id === t.id) || {}) }])) as Record<string, CategoryRule>;
  const [std, setStd] = useState<Std>(() => stdOf(club));
  const lateMode = clubLateCancelMode(std);
  const [rows, setRows] = useState<Record<string, CategoryRule>>(fromSaved);
  const reset = () => { setStd(stdOf(club)); setRows(fromSaved()); };
  const lock = useEditLock(reset);
  const savedKey = JSON.stringify(saved) + types.map((t) => t.id).join(",") + JSON.stringify(stdOf(club));
  useEffect(() => { if (!lock.editing) reset(); }, [club.id, savedKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (id: string, field: RuleField, value: any) => setRows((p) => ({ ...p, [id]: { ...(p[id] || emptyRule(id)), [field]: value } }));
  const row = (id: string) => rows[id] || emptyRule(id);

  const onSave = async () => {
    try {
      const before = stdOf(club);
      if (JSON.stringify(before) !== JSON.stringify(std)) {
        await updateClub.mutateAsync({
          id: club.id,
          max_bookings_per_day: std.max_per_day,
          max_peak_bookings_per_day: std.max_peak_per_day,
          peak_limit_off_same_day: std.peak_limit_off_same_day,
          booking_limit_off_same_day: std.booking_limit_off_same_day,
          booking_days_ahead: std.advance_days,
          block_back_to_back_bookings: std.back_to_back_blocked,
          allow_simultaneous_court_bookings: std.allow_simultaneous_court_bookings,
          light_fee_per_hour: std.light_fee_per_hour,
          min_booking_balance: std.min_booking_balance,
          allow_solo_bookings: std.solo_allowed,
          peak_cancel_restrict_enabled: std.peak_cancel_restrict_enabled,
          peak_penalties_enabled: std.peak_penalties_enabled,
          peak_late_cancel_allowed: std.peak_late_cancel_allowed,
          peak_late_cancel_fee: std.peak_late_cancel_fee,
          peak_no_show_fee: std.peak_no_show_fee,
          ...(std.solo_allowed ? { require_visitor_for_member_booking: false } : {}),
        } as any);
      }
      if (!gobook) await saveRules.mutateAsync(types.map((t) => row(t.id)));
      toast.success("Booking rules saved");
      lock.done();
    } catch (e: any) { toast.error(e.message || "Failed to save"); }
  };

  const stdNum = (field: "max_per_day" | "max_peak_per_day" | "advance_days", label: string, min: number, max: number) => (
    <input type="number" inputMode="numeric" aria-label={`Club standard: ${label}`} min={min} max={max} step={1} className={cellCls}
      value={std[field]} onChange={(e) => setStd((p) => ({ ...p, [field]: Math.min(max, Math.max(min, parseInt(e.target.value) || min)) }))} />
  );
  const stdBool = (field: "peak_limit_off_same_day" | "booking_limit_off_same_day" | "back_to_back_blocked" | "solo_allowed" | "peak_penalties_enabled", label: string) => (
    <select aria-label={`Club standard: ${label}`} className={cn(cellCls, boolTone(std[field]))} value={std[field] ? "y" : "n"}
      onChange={(e) => setStd((p) => ({ ...p, [field]: e.target.value === "y" }))}>
      <option value="y">Yes</option>
      <option value="n">No</option>
    </select>
  );
  const slotMinutes = Number(c.booking_slot_minutes ?? 30);
  const stdMoney = (label: string, field: "light_fee_per_hour" | "peak_late_cancel_fee" | "peak_no_show_fee" = "light_fee_per_hour") => {
    const isLight = field === "light_fee_per_hour";
    return (
      <input type="number" inputMode="decimal" aria-label={`Club standard: ${label}`} min={0} max={100000} step={0.01} className={cn(cellCls, "min-w-[5rem]")}
        value={isLight ? lightFeePerSlot(std[field], slotMinutes) : std[field]} onChange={(e) => {
          const n = Number(e.target.value);
          const amount = Number.isFinite(n) ? Math.round(Math.min(100000, Math.max(0, n)) * 100) / 100 : 0;
          setStd((p) => ({ ...p, [field]: isLight ? hourlyLightFeeFromSlot(amount, slotMinutes) : amount }));
        }} />
    );
  };
  const stdMinBalance = () => (
    <div className="flex min-w-[10rem] items-center gap-1">
      <select aria-label="Club standard: minimum balance mode" className={cellCls} value={std.min_booking_balance === null ? "off" : "amount"}
        onChange={(e) => setStd((p) => ({ ...p, min_booking_balance: e.target.value === "off" ? null : (p.min_booking_balance ?? 20) }))}>
        <option value="amount">Amount</option>
        <option value="off">No minimum</option>
      </select>
      {std.min_booking_balance !== null && (
        <input type="number" inputMode="decimal" aria-label="Club standard: minimum balance amount" min={0} max={100000} step={0.01}
          className={cn(cellCls, "min-w-[5rem]")} value={std.min_booking_balance}
          onChange={(e) => {
            const n = Number(e.target.value);
            setStd((p) => ({ ...p, min_booking_balance: Number.isFinite(n) ? Math.round(Math.min(100000, Math.max(0, n)) * 100) / 100 : 0 }));
          }} />
      )}
    </div>
  );
  const typeRows = gobook ? [] : types;
  const nameCell = (t: any) => (
    <Td className="whitespace-nowrap text-xs font-medium">
      {t.name}
      {!ruleFollowsStandard(row(t.id)) && lock.editing && (
        <Button type="button" variant="link" size="sm" className="ml-1 h-auto p-0 text-[10px]" onClick={() => setRows((p) => ({ ...p, [t.id]: emptyRule(t.id) }))}>
          Back to standard
        </Button>
      )}
    </Td>
  );
  const fixed = (text: string) => <span className={cn("text-xs", text === "Yes" || text === "No"
    ? cn("inline-block rounded-md border px-1.5 py-1", boolTone(text === "Yes"))
    : "text-muted-foreground")}>{text}</span>;

  return (
    <Card className="space-y-4 p-4" data-testid="booking-category-rules">
      <EditLock editing={lock.editing} onEdit={lock.edit} onCancel={lock.cancel} onSave={onSave}
        saving={updateClub.isPending || saveRules.isPending} title="rules per membership type">
        <div>
          <h3 className="text-sm font-semibold">Rules per membership type</h3>
          <p className="text-[11px] text-muted-foreground">
            The <b>Club standard</b> row applies to everybody. Change a membership type only where it differs; an empty cell
            (shown with “=”) follows the standard. Green = Yes; red = No. Amber amounts differ from the standard; cancellation choices use green for Allowed, amber for With penalty and red for Not allowed. The membership type of the member who makes
            the booking decides; the opponent's type never blocks a booking. When light fees are split, each player pays for half the time at his own rate.
          </p>
        </div>

        <div className="space-y-3 rounded-lg border bg-muted/30 p-3" data-testid="same-time-court-rule">
          <label className="flex items-start gap-2 text-xs">
            <input
              type="checkbox"
              className="mt-0.5"
              aria-label="Allow same-time bookings on different courts"
              checked={std.allow_simultaneous_court_bookings}
              onChange={(e) => setStd((p) => ({ ...p, allow_simultaneous_court_bookings: e.target.checked }))}
            />
            <span>
              <b>Allow same-time bookings on different courts</b>
              <span className="block text-[11px] text-muted-foreground">
                A member can book one court for himself and another for his children at the same time. Each court must be free.
                Daily and peak limits, account checks and normal fees still apply. This changes SquashHub bookings only, not GoBook's rules.
              </span>
            </span>
          </label>
          <div className="flex flex-wrap items-center gap-2 border-t pt-3">
            <div className="min-w-0 flex-1">
              <h4 className="text-xs font-semibold">Minimum balance to book — peak and normal hours</h4>
              <p className="text-[11px] text-muted-foreground">
                Club standard for all bookings. Membership-type overrides below still apply.
              </p>
            </div>
            {stdMinBalance()}
          </div>
        </div>

        {gobook && (
          <label className="flex items-start gap-2 rounded-lg border bg-muted/30 p-3 text-xs">
            <input type="checkbox" checked readOnly disabled className="mt-0.5" aria-label="Apply GoBook rules" />
            <span>
              <b>Apply GoBook rules</b>
              <span className="block text-[11px] text-muted-foreground">
                This club books through GoBook. A member may try any booking and GoBook accepts or refuses it, so rules per
                membership type are not used here. Only the club standard below is still checked before a booking is sent to GoBook.
              </span>
            </span>
          </label>
        )}

        <div className="space-y-1">
          <h4 className="text-center text-base font-extrabold uppercase tracking-wide">PEAK HOURS</h4>
          <div className="overflow-x-auto rounded-lg border">
            <table className={tableCls} data-testid="peak-rules-table">
              <thead className="bg-muted/50">
                <tr>
                  <Th>Membership type</Th>
                  <Th>May book in peak</Th>
                  <Th>Solo bookings allowed</Th>
                  <Th>Peak games per day</Th>
                  <Th>No limit same day</Th>
                  {lighting && <Th>Light fee / slot</Th>}
                  <Th>Cancel in the last slot before</Th>
                  {lighting && <Th>Charge penalty fees</Th>}
                  {lighting && <Th>Late-cancel penalty</Th>}
                  {lighting && <Th>No-show penalty</Th>}
                </tr>
              </thead>
              <tbody>
                <tr className="border-t bg-muted/30">
                  <Td className="whitespace-nowrap text-xs font-semibold">Club standard</Td>
                  <Td>{fixed("Yes")}</Td>
                  <Td>{stdBool("solo_allowed", "solo bookings allowed")}</Td>
                  <Td>{stdNum("max_peak_per_day", "peak games per day", 1, 20)}</Td>
                  <Td>{stdBool("peak_limit_off_same_day", "peak hours: no limit same day")}</Td>
                  {lighting && <Td>{stdMoney("peak light fee per slot")}</Td>}
                  <Td>
                    <select aria-label="Club standard: cancel in the last slot before" className={cn(cellCls, cancelTone(lateMode))} value={lateMode}
                      onChange={(e) => setStd((p) => ({ ...p, peak_cancel_restrict_enabled: e.target.value !== "allowed", peak_late_cancel_allowed: e.target.value === "penalty", ...(e.target.value === "penalty" ? { peak_penalties_enabled: true } : {}) }))}>
                      <option value="allowed">Allowed</option>
                      {lighting && <option value="penalty">With penalty</option>}
                      <option value="not_allowed">Not allowed</option>
                    </select>
                  </Td>
                  {lighting && <Td>{stdBool("peak_penalties_enabled", "charge penalty fees")}</Td>}
                  {lighting && <Td>{stdMoney("late-cancel penalty", "peak_late_cancel_fee")}</Td>}
                  {lighting && <Td>{stdMoney("no-show penalty", "peak_no_show_fee")}</Td>}
                </tr>
                {typeRows.map((t) => {
                  const r = row(t.id);
                  const peakOff = r.peak_allowed === false;
                  return (
                    <tr key={t.id} className="border-t">
                      {nameCell(t)}
                      <Td><BoolCell label={`${t.name}: may book in peak`} value={r.peak_allowed} standard onChange={(v) => set(t.id, "peak_allowed", v)} /></Td>
                      <Td><BoolCell label={`${t.name}: solo bookings allowed`} value={r.allow_solo_bookings} standard={std.solo_allowed} onChange={(v) => set(t.id, "allow_solo_bookings", v)} /></Td>
                      <Td>{peakOff ? fixed("–") : <NumCell label={`${t.name}: peak games per day`} value={r.max_peak_per_day} standard={std.max_peak_per_day} min={1} max={20} onChange={(v) => set(t.id, "max_peak_per_day", v)} />}</Td>
                      <Td>{peakOff ? fixed("–") : <BoolCell label={`${t.name}: peak hours: no limit same day`} value={r.peak_limit_off_same_day} standard={std.peak_limit_off_same_day} onChange={(v) => set(t.id, "peak_limit_off_same_day", v)} />}</Td>
                      {lighting && <Td><MoneyCell label={`${t.name}: peak light fee per slot`} value={r.peak_light_fee_per_hour} standard={std.light_fee_per_hour} prefix={symbol} slotMinutes={slotMinutes} onChange={(v) => set(t.id, "peak_light_fee_per_hour", v)} /></Td>}
                      <Td>
                        <select aria-label={`${t.name}: cancel in the last slot before`} className={cn(cellCls, cancelTone(r.late_cancel_mode ?? lateMode), r.late_cancel_mode !== null && r.late_cancel_mode !== lateMode && "font-semibold")}
                          value={r.late_cancel_mode ?? ""} onChange={(e) => set(t.id, "late_cancel_mode", (e.target.value || null) as LateCancelMode | null)}>
                          <option value="">= {LATE_CANCEL_LABEL[lateMode]}</option>
                          <option value="allowed">Allowed</option>
                          {lighting && <option value="penalty">With penalty</option>}
                          <option value="not_allowed">Not allowed</option>
                        </select>
                      </Td>
                      {lighting && <Td>{fixed(yesNo(std.peak_penalties_enabled))}</Td>}
                      {lighting && <Td><NumCell label={`${t.name}: late-cancel penalty`} value={r.late_cancel_penalty} standard={std.peak_late_cancel_fee} prefix={symbol} min={0} max={100000} onChange={(v) => set(t.id, "late_cancel_penalty", v)} /></Td>}
                      {lighting && <Td><NumCell label={`${t.name}: no-show penalty`} value={r.no_show_penalty} standard={std.peak_no_show_fee} prefix={symbol} min={0} max={100000} onChange={(v) => set(t.id, "no_show_penalty", v)} /></Td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-[10px] text-muted-foreground">
            The club standard for late cancellations{lighting ? " and penalty amounts" : ""} is set in the Club standard row above; an amount entered there applies to every
            membership type until you change one here. Charge penalty fees is the club-wide switch; amounts alone do not turn charges on. Late means the last {c.booking_slot_minutes ?? 30}-minute slot before the booking. Off-peak bookings are not affected; new penalties are never backdated. Light fees are entered per {slotMinutes}-minute slot and apply to both periods and every type until changed; charging still follows actual usage. A member who may not book in peak can still play when a member who may book makes the booking. The solo-booking choice is shared with normal hours.
          </p>
        </div>

        <div className="space-y-1">
          <h4 className="text-center text-base font-extrabold uppercase tracking-wide">NORMAL HOURS</h4>
          <div className="overflow-x-auto rounded-lg border">
            <table className={tableCls} data-testid="normal-rules-table">
              <thead className="bg-muted/50">
                <tr>
                  <Th>Membership type</Th>
                  <Th>May book</Th>
                  <Th>Solo bookings allowed</Th>
                  <Th>Games per day (total)</Th>
                  <Th>No limit same day</Th>
                  <Th>Days ahead he can see and book</Th>
                  <Th>No back-to-back slots</Th>
                  {lighting && <Th>Light fee / slot</Th>}
                  <Th>Minimum balance override (peak &amp; normal)</Th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-t bg-muted/30">
                  <Td className="whitespace-nowrap text-xs font-semibold">Club standard</Td>
                  <Td>{fixed("Yes")}</Td>
                  <Td>{stdBool("solo_allowed", "solo bookings allowed")}</Td>
                  <Td>{stdNum("max_per_day", "games per day", 1, 20)}</Td>
                  <Td>{stdBool("booking_limit_off_same_day", "normal hours: no limit same day")}</Td>
                  <Td>{stdNum("advance_days", "days ahead", 1, 60)}</Td>
                  <Td>{stdBool("back_to_back_blocked", "no back-to-back slots")}</Td>
                  {lighting && <Td>{stdMoney("normal light fee per slot")}</Td>}
                  <Td>{fixed(std.min_booking_balance === null ? "No minimum" : `${symbol}${std.min_booking_balance}`)}</Td>
                </tr>
                {typeRows.map((t) => {
                  const r = row(t.id);
                  return (
                    <tr key={t.id} className="border-t">
                      {nameCell(t)}
                      <Td><BoolCell label={`${t.name}: may book in normal hours`} value={r.book_allowed} standard onChange={(v) => set(t.id, "book_allowed", v)} /></Td>
                      <Td><BoolCell label={`${t.name}: solo bookings allowed`} value={r.allow_solo_bookings} standard={std.solo_allowed} onChange={(v) => set(t.id, "allow_solo_bookings", v)} /></Td>
                      <Td><NumCell label={`${t.name}: games per day`} value={r.max_per_day} standard={std.max_per_day} min={1} max={20} onChange={(v) => set(t.id, "max_per_day", v)} /></Td>
                      <Td><BoolCell label={`${t.name}: normal hours: no limit same day`} value={r.booking_limit_off_same_day} standard={std.booking_limit_off_same_day} onChange={(v) => set(t.id, "booking_limit_off_same_day", v)} /></Td>
                      <Td><NumCell label={`${t.name}: days ahead`} value={r.advance_days} standard={std.advance_days} min={1} max={60} onChange={(v) => set(t.id, "advance_days", v)} /></Td>
                      <Td><BoolCell label={`${t.name}: no back-to-back slots`} value={r.back_to_back_blocked} standard={std.back_to_back_blocked} onChange={(v) => set(t.id, "back_to_back_blocked", v)} /></Td>
                      {lighting && <Td><MoneyCell label={`${t.name}: normal light fee per slot`} value={r.normal_light_fee_per_hour} standard={std.light_fee_per_hour} prefix={symbol} slotMinutes={slotMinutes} onChange={(v) => set(t.id, "normal_light_fee_per_hour", v)} /></Td>}
                      <Td><MinBalanceCell label={`${t.name}: minimum balance`} amount={r.min_booking_balance} disabled={r.min_booking_balance_disabled} standard={std.min_booking_balance} prefix={symbol}
                        onChange={({ amount, disabled }) => setRows((p) => ({ ...p, [t.id]: { ...row(t.id), min_booking_balance: amount, min_booking_balance_disabled: disabled } }))} /></Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-[10px] text-muted-foreground">
            Games per day counts peak and normal hours together. No limit same day lifts only this total daily cap for bookings made for today;
            the separate peak-hour limit still applies unless its own same-day choice is Yes. Days ahead counts today (7 = today and the next six days). Admins and people
            with the unlimited-bookings permission are not limited; events, league and tournament games are not affected. Solo = Yes permits a booking with no opponent or visitor.
            Minimum balance is checked together with approved credit and recurring-payment allowances; No minimum is different from requiring R0.
          </p>
          <DefaultCreditNote clubId={club.id} />
        </div>

        {children}
      </EditLock>
    </Card>
  );
}
