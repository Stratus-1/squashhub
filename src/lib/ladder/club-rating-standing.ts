/** A member's place on the club rating list (pure). Men and Ladies are ranked separately unless the club runs one mixed ladder. */
export type RatedMember = { id: string; rating: number; gender?: string | null };

const groupOf = (g?: string | null) => {
  const s = (g || "").toLowerCase();
  return s.startsWith("l") || s.startsWith("f") || s.startsWith("w") ? "ladies" : s.startsWith("m") ? "men" : "unknown";
};

export function clubRatingStanding(rows: readonly RatedMember[], memberId: string, mixed = false): { rank: number; rating: number; total: number } | null {
  const me = rows.find((r) => r.id === memberId);
  if (!me || !Number.isFinite(me.rating)) return null;
  const peers = mixed ? rows : rows.filter((r) => groupOf(r.gender) === groupOf(me.gender));
  return { rank: peers.filter((r) => r.rating > me.rating).length + 1, rating: me.rating, total: peers.length };
}
