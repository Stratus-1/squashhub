/** Recheck current tournament policy, never the setting captured when mail was queued. */
export interface DrawEmailContext {
  type: string;
  clubId?: string | null;
  body?: string;
  url?: string;
  data?: { champ_id?: string } | null;
}

export interface DrawEmailTournament {
  beta_lifecycle?: { draw_notify?: unknown } | null;
}

export async function drawEmailAllowed(
  context: DrawEmailContext,
  lookup: (target: { id?: string; name?: string; clubId?: string | null }) => Promise<DrawEmailTournament[]>,
): Promise<boolean> {
  if (context.type !== "tournament_round_draw") return true;
  const id = context.data?.champ_id || context.url?.match(/\/club-champs\/([0-9a-f-]{36})(?:[/?#]|$)/i)?.[1];
  // Older draw rows used /tournaments and omitted champ_id. Resolve the exact
  // tournament name within its club, not the recipient's latest notification.
  const name = !id ? context.body?.match(/^(.+?) — Round\b/)?.[1] : undefined;
  if (!id && (!name || !context.clubId)) return false;
  const tournaments = await lookup({ id, name, clubId: context.clubId });
  if (tournaments.length !== 1) return false;
  const mode = tournaments[0].beta_lifecycle?.draw_notify;
  return mode === true || mode === "prompt" || mode === "auto";
}

export async function checkDrawEmailPolicy(client: any, context: DrawEmailContext): Promise<boolean> {
  return drawEmailAllowed(context, async ({ id, name, clubId }) => {
    let query = client.from("tournaments").select("beta_lifecycle");
    if (clubId) query = query.eq("club_id", clubId);
    query = id ? query.eq("id", id) : query.eq("name", name);
    const { data, error } = await query.limit(2);
    if (error) throw error;
    return data || [];
  });
}