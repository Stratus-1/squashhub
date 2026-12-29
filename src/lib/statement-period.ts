export type StatementPeriod = "this-month" | "previous-month" | "full";

export function statementPeriod(value: string | null): StatementPeriod {
  return value === "previous-month" || value === "full" ? value : "this-month";
}

// Statements use the club's South African calendar, including around midnight.
export function monthKey(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-ZA", {
    timeZone: "Africa/Johannesburg", year: "numeric", month: "2-digit",
  }).formatToParts(date);
  return `${parts.find(p => p.type === "year")!.value}-${parts.find(p => p.type === "month")!.value}`;
}

export function filterStatementPeriod<T extends { date: string }>(
  lines: T[], period: StatementPeriod, now = new Date(),
): T[] {
  if (period === "full") return lines;
  const [year, month] = monthKey(now).split("-").map(Number);
  const target = period === "previous-month"
    ? monthKey(new Date(Date.UTC(year, month - 2, 15)))
    : monthKey(now);
  // Filter only AFTER the full-history running balances have been calculated.
  return lines.filter(line => {
    const date = new Date(line.date);
    if (!Number.isFinite(date.getTime())) return false;
    const key = monthKey(date);
    // "This month" also keeps lines dated ahead (a renewal fee raised on its 1 January renewal
    // date), so the lines shown always end on the account's actual balance.
    return period === "this-month" ? key >= target : key === target;
  });
}