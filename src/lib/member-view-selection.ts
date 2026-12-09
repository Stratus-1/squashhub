/** Only a login's own linked profiles may survive reopening the app. */
export function restoredMemberId(stored: string | null, selfId: string | null, linked: readonly { id: string }[]): string | null {
  return stored && linked.some((m) => m.id === stored) ? stored : selfId;
}

/** Members view permission enables the eye/read-only inspection, never full admin rights. */
export function canInspectAnyMember(isFullAdmin: boolean, hasMembersView: boolean): boolean {
  return isFullAdmin || hasMembersView;
}
