// Free court lights: after the normal light fee was charged for a finished session,
// let the database decide which of those charges the club carries (fee category,
// office bearer or per-member choice) and post the matching credit + club expense.
// The database function is idempotent per charge, so a retry can never credit twice.
// deno-lint-ignore no-explicit-any
export async function sponsorFreeLights(supabase: any, sessionId: string, bookingId: string | null | undefined, chargedAt: Date) {
  if (!sessionId || !bookingId) return;
  try {
    const since = new Date(chargedAt.getTime() - 2 * 60 * 1000).toISOString();
    const { data, error } = await supabase
      .from("member_credit_transactions")
      .select("id")
      .eq("reference", bookingId)
      .eq("type", "credit")
      .eq("method", "system")
      .eq("status", "confirmed")
      .gte("created_at", since);
    if (error) throw error;
    const ids = (data ?? []).map((r: { id: string }) => r.id);
    if (ids.length === 0) return;
    const { error: rpcError } = await supabase.rpc("free_lights_sponsor", { _session: sessionId, _charge_ids: ids });
    if (rpcError) throw rpcError;
  } catch (e) {
    // Never block switching the lights off; the charge stays on the account for an admin to review.
    console.error("free court lights sponsorship failed", (e as Error)?.message ?? e);
  }
}
