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

// The member and the person paying for them each see only the arrangements under their own
// login, so the server stops a second one being started on top of an active one they cannot see.
export async function activeUnderAnotherLogin(
  // deno-lint-ignore no-explicit-any
  admin: any,
  memberId: string,
  callerId: string,
): Promise<boolean> {
  const { data } = await admin.from("stitch_mandates").select("id")
    .eq("club_member_id", memberId).eq("status", "active").neq("user_id", callerId).limit(1);
  return !!data?.length;
}

// Once-off card payments: pay-fees access covers the member's fees and account balance only,
// never tournament entries, visitor fees or other purposes.
export function delegatePurposeAllowed(purpose: unknown): boolean {
  return purpose === "fee" || purpose === "topup";
}

export async function callerMayPayOnceOff(
  admin: { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown }> },
  member: { id: string; user_id: string | null },
  callerId: string | null | undefined,
  purpose: unknown,
): Promise<boolean> {
  if (!callerId) return false;
  if (member.user_id === callerId) return true;
  return delegatePurposeAllowed(purpose) && await callerMayPayFor(admin, member, callerId);
}
