import { format } from "date-fns";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { previousFinancialYear, thisFinancialYear } from "@/lib/finance/financial-year";

export interface Period { preset: string; from: string; to: string }
export const ALL_DATES: Period = { preset: "all", from: "", to: "" };

export function presetPeriod(preset: string, fyEndMonth: number, now: Date = new Date()): Period {
  const f = (d: Date) => format(d, "yyyy-MM-dd");
  if (preset === "this_fy") return { preset, ...thisFinancialYear(fyEndMonth, now) };
  if (preset === "prev_fy") return { preset, ...previousFinancialYear(fyEndMonth, now) };
  if (preset === "this_month") return { preset, from: f(new Date(now.getFullYear(), now.getMonth(), 1)), to: f(new Date(now.getFullYear(), now.getMonth() + 1, 0)) };
  if (preset === "last_month") return { preset, from: f(new Date(now.getFullYear(), now.getMonth() - 1, 1)), to: f(new Date(now.getFullYear(), now.getMonth(), 0)) };
  if (preset === "last_three_months") return { preset, from: f(new Date(now.getFullYear(), now.getMonth() - 2, 1)), to: f(now) };
  return ALL_DATES;
}

/** Quick period choice plus From / To dates for finance reports. */
export function PeriodPicker({ value, onChange, fyEndMonth }: { value: Period; onChange: (p: Period) => void; fyEndMonth: number }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={value.preset} onValueChange={p => onChange(p === "custom" ? { ...value, preset: p } : presetPeriod(p, fyEndMonth))}>
        <SelectTrigger className="w-[170px] h-8 text-xs" aria-label="Period"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All dates</SelectItem>
          <SelectItem value="this_fy">This Financial Year</SelectItem>
          <SelectItem value="prev_fy">Previous Financial Year</SelectItem>
          <SelectItem value="this_month">This Month</SelectItem>
          <SelectItem value="last_month">Last Month</SelectItem>
          <SelectItem value="last_three_months">Last Three Months</SelectItem>
          <SelectItem value="custom">Custom</SelectItem>
        </SelectContent>
      </Select>
      <Label className="text-[10px] text-muted-foreground">From</Label>
      <Input type="date" aria-label="From date" value={value.from} onChange={e => onChange({ ...value, preset: "custom", from: e.target.value })} className="h-8 text-xs w-[140px]" />
      <Label className="text-[10px] text-muted-foreground">To</Label>
      <Input type="date" aria-label="To date" value={value.to} onChange={e => onChange({ ...value, preset: "custom", to: e.target.value })} className="h-8 text-xs w-[140px]" />
    </div>
  );
}
