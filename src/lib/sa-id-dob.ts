/**
 * Date of birth (YYYY-MM-DD) from a South African ID number or just its first 6 digits (YYMMDD).
 * Mirror of DB `_sa_id_dob`: a two-digit year after the current year means the 1900s.
 */
export function dobFromSaId(id: string | null | undefined, today: Date = new Date()): string | null {
  const s = String(id || "").trim();
  if (!/^\d{6,13}$/.test(s)) return null;
  const yy = Number(s.slice(0, 2));
  const mm = Number(s.slice(2, 4));
  const dd = Number(s.slice(4, 6));
  const year = (yy > today.getFullYear() % 100 ? 1900 : 2000) + yy;
  const d = new Date(Date.UTC(year, mm - 1, dd));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== mm - 1 || d.getUTCDate() !== dd) return null;
  const iso = d.toISOString().slice(0, 10);
  return iso > today.toISOString().slice(0, 10) ? null : iso;
}
