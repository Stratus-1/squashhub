/** Display-only seed projection. Saved fixtures freeze their category's existing seed order. */
export function preDrawEntryOrder<T extends { group_number?: number; club_member_id?: string; partner_member_id?: string | null; order_index?: number }>(
  entries: T[],
  answers: { categories?: string[]; originalStructure?: { _unit_keys?: string[] }; seedOrder?: Record<string, string[]> } | null | undefined,
  matches: { group_number?: number }[],
): Array<T & { setupRanked?: boolean }> {
  return entries.map((entry) => {
    const group = Number(entry.group_number);
    if (matches.some((m) => Number(m.group_number) === group)) return entry;
    const key = answers?.originalStructure?._unit_keys?.[group - 1] ?? answers?.categories?.[group - 1];
    const order = key ? answers?.seedOrder?.[key] : undefined;
    if (!order?.length) return entry;
    const positions = [entry.club_member_id, entry.partner_member_id].map((id) => id ? order.indexOf(id) : -1).filter((i) => i >= 0);
    return { ...entry, setupRanked: true, order_index: positions.length ? Math.min(...positions) : order.length + (entry.order_index ?? 0) };
  });
}