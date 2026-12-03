import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Date of birth as Day / Month / Year lists, so nobody has to page back through a
 * calendar month by month. `value` is YYYY-MM-DD, or "" until all three are chosen.
 */
export function BirthDateInput({ value, onChange, disabled, id, className }: {
  value: string; onChange: (value: string) => void; disabled?: boolean; id?: string; className?: string;
}) {
  const [y, setY] = useState(""); const [m, setM] = useState(""); const [d, setD] = useState("");

  useEffect(() => {
    const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || "");
    if (parts) { setY(parts[1]); setM(String(Number(parts[2]))); setD(String(Number(parts[3]))); }
    else if (!value && y && m && d) { setY(""); setM(""); setD(""); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const thisYear = new Date().getFullYear();
  const daysInMonth = m ? new Date(Number(y) || 2000, Number(m), 0).getDate() : 31;

  const update = (ny: string, nm: string, nd: string) => {
    const max = nm ? new Date(Number(ny) || 2000, Number(nm), 0).getDate() : 31;
    if (nd && Number(nd) > max) nd = String(max);
    setY(ny); setM(nm); setD(nd);
    onChange(ny && nm && nd ? `${ny}-${pad(Number(nm))}-${pad(Number(nd))}` : "");
  };

  const cls = "h-9 min-w-0 rounded-md border border-input bg-background px-2 text-sm text-foreground disabled:cursor-not-allowed disabled:opacity-50";
  return (
    <div className={cn("flex gap-2", className)} data-testid="birth-date-input">
      <select id={id} aria-label="Day of birth" className={cn(cls, "w-[4.5rem]")} value={d} disabled={disabled} onChange={e => update(y, m, e.target.value)}>
        <option value="">Day</option>
        {Array.from({ length: daysInMonth }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
      </select>
      <select aria-label="Month of birth" className={cn(cls, "flex-1")} value={m} disabled={disabled} onChange={e => update(y, e.target.value, d)}>
        <option value="">Month</option>
        {MONTHS.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
      </select>
      <select aria-label="Year of birth" className={cn(cls, "w-[5.5rem]")} value={y} disabled={disabled} onChange={e => update(e.target.value, m, d)}>
        <option value="">Year</option>
        {Array.from({ length: 111 }, (_, i) => <option key={i} value={thisYear - i}>{thisYear - i}</option>)}
      </select>
    </div>
  );
}
