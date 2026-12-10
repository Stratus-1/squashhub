/** Legacy court relays retain member access and recognize the existing club-admin authority. */
export async function canOperateLegacyCourt(admin: any, userId: string, clubId: string): Promise<boolean> {
  const { data: isAdmin, error: adminError } = await admin.rpc("is_club_admin", {
    _user_id: userId,
    _club_id: clubId,
  });
  if (adminError) throw adminError;
  if (isAdmin) return true;
  const { data: membership, error } = await admin.from("club_members")
    .select("id").eq("club_id", clubId).eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return !!membership;
}