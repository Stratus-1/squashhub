import { isActiveCommsMember } from "./comms-active-members.ts";

/** Read-only club-scoped captain projection shared by Members and campaign delivery. */
export function captainIdsForTeams(teams: any[], registrations: any[], clubId: string, year: number): Set<string> {
  const active = teams.filter(t => t.club_id === clubId && !t.archived_at && (t.season_year ?? year) >= year);
  const teamIds = new Set(active.map(t => t.id));
  return new Set([
    ...active.map(t => t.captain_member_id),
    ...registrations.filter(r => r.is_captain === true && teamIds.has(r.league_id)).map(r => r.club_member_id),
  ].filter(Boolean));
}

export async function loadClubLeagueCaptainIds(client: any, clubId: string): Promise<Set<string>> {
  const year = Number(new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'Africa/Johannesburg' }).format(new Date()));
  const teams: any[] = [];
  for (let from = 0; ; ) {
    const { data, error } = await client.from('leagues')
      .select('id,club_id,captain_member_id,season_year,archived_at').eq('club_id', clubId)
      .is('archived_at', null).or(`season_year.gte.${year},season_year.is.null`)
      .order('id').range(from, from + 999);
    if (error) throw error;
    if (!data?.length) break;
    teams.push(...data); from += data.length;
  }
  const registrations: any[] = [];
  for (let start = 0; start < teams.length; start += 100) {
    const ids = teams.slice(start, start + 100).map(t => t.id);
    for (let from = 0; ; ) {
      const { data, error } = await client.from('member_league_registrations')
        .select('id,league_id,club_member_id,is_captain').in('league_id', ids).eq('is_captain', true)
        .order('id').range(from, from + 999);
      if (error) throw error;
      if (!data?.length) break;
      registrations.push(...data); from += data.length;
    }
  }
  return captainIdsForTeams(teams, registrations, clubId, year);
}

export function isLeagueCaptainRecipient(member: any, ids: Set<string>): boolean {
  return !!member && ids.has(member.id) && isActiveCommsMember(member) && !member.is_pending_approval &&
    ["member", "admin", "captain", "temporary"].includes(member.role);
}
