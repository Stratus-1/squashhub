// Who may start a recurring payment for a member: the member's own login, or a login the
// member gave "pay my fees" access to (member_account_delegations, checked by the database).
export function mayPayFor(memberUserId: string | null | undefined, callerId: string | null | undefined, isDelegate: boolean): boolean {
  if (!callerId) return false;
  return memberUserId === callerId || isDelegate === true;
}

export async function callerMayPayFor(
  admin: { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown }> },
  member: { id: string; user_id: string | null },
  callerId: string,
): Promise<boolean> {
  if (member.user_id === callerId) return true;
  const { data } = await admin.rpc("member_is_delegate_of", { p_grantor: member.id, p_user: callerId });
  return mayPayFor(member.user_id, callerId, data === true);
}
