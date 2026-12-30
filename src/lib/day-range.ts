const show = (date: string, year: boolean) => new Date(`${date.slice(0, 10)}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}) });

/** "26 Dec to 18 Jan 2027": the year only where it is not this year's. */
export function dayRange(start?: string | null, end?: string | null, now = new Date()): string {
  const year = String(now.getFullYear());
  const [from, to] = [start || end, end || start];
  if (!from || !to) return "";
  if (from.slice(0, 10) === to.slice(0, 10)) return show(from, from.slice(0, 4) !== year);
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  return `${sameMonth ? Number(from.slice(8, 10)) : show(from, from.slice(0, 4) !== to.slice(0, 4) && from.slice(0, 4) !== year)} to ${show(to, to.slice(0, 4) !== year)}`;
}
