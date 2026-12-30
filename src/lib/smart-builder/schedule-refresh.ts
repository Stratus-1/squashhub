/** Explicit numbered rounds supersede the legacy aggregate "Rounds" block, per category. */
export function refreshedStages<T extends { name?: string; phase?: string; unit?: string; mode?: string; date?: string; from?: string; to?: string; courtIds?: string[]; extraDays?: any[] }>(stages: readonly T[]): T[] {
  const explicit = new Set(stages.filter((s) => (s.phase ?? "main") === "main" && /^Round\s+\d+$/i.test(s.name ?? "")).map((s) => s.unit ?? ""));
  return stages.filter((s) => !((s.phase ?? "main") === "main" && /^Rounds$/i.test(s.name ?? "") && explicit.has(s.unit ?? "")))
    .map((s) => s.mode === "play_by" || s.mode === "later" ? { ...s, date: "", from: "", to: "", courtIds: [], extraDays: [] } : s);
}

/** Only unstarted, member-less plan reservations can be retired. Match-linked bookings stay protected. */
export function removeCourtBlockFromStages<T extends { id: string; name?: string; phase?: string; courtBlocks?: any[] }>(stages: T[], stageId: string, index: number): T[] {
  const target = stages.find(s => s.id === stageId);
  return stages.map(s => target && (s.id === stageId || ((target.phase ?? "main") === "main" && (s.phase ?? "main") === "main" && !!target.name && s.name === target.name))
    ? { ...s, courtBlocks: s.courtBlocks?.filter((_, i) => i !== index) } : s);
}

/** Only unstarted, member-less plan reservations can be retired. Match-linked bookings stay protected. */
export function obsoleteReservationIds(rows: any[], slots: { externalId: string; date: string; start: string; end: string; courtId: number }[], linked: Set<string>, now: string): string[] {
  return rows.filter((r) => !r.user_id && !r.club_member_id && !linked.has(r.id) && `${r.date}T${r.start_time}` > now && !slots.some((s) => s.externalId === r.external_id && s.date === r.date && s.start === r.start_time && s.end === r.end_time && s.courtId === Number(r.court_id))).map((r) => r.id);
}