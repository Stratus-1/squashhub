import { describe, expect, it } from 'vitest';
import { captainIdsForTeams, isLeagueCaptainRecipient, loadClubLeagueCaptainIds } from '../../supabase/functions/_shared/league-captains';
import { isActiveCommsMember } from '../../supabase/functions/_shared/comms-active-members';
const team = { id: 'team', club_id: 'club', season_year: 2026, archived_at: null, captain_member_id: 'direct' };
const reg = { league_id: 'team', club_member_id: 'registered', is_captain: true };
describe('club league captains', () => {
  it('includes both appointment sources once, without requiring a captain role', () => {
    expect([...captainIdsForTeams([team], [reg, reg], 'club', 2026)]).toEqual(['direct', 'registered']);
  });
  it('excludes other clubs, archived teams and past seasons', () => {
    for (const change of [{ club_id: 'other' }, { archived_at: '2026-01-01' }, { season_year: 2025 }]) {
      expect(captainIdsForTeams([{ ...team, ...change }], [reg], 'club', 2026).size).toBe(0);
    }
  });
  it('includes future and undated current teams, not ordinary players', () => {
    expect(captainIdsForTeams([{ ...team, season_year: 2027 }], [{ ...reg, is_captain: false }], 'club', 2026).has('registered')).toBe(false);
    expect(captainIdsForTeams([{ ...team, season_year: null }], [], 'club', 2026).has('direct')).toBe(true);
  });
  it('drops removed appointments', () => {
    expect(captainIdsForTeams([{ ...team, captain_member_id: null }], [{ ...reg, is_captain: false }], 'club', 2026).size).toBe(0);
  });
  it('campaigns exclude suspended and resigned captains', () => {
    const ids = captainIdsForTeams([team], [reg], 'club', 2026);
    const members = [
      { id: 'direct', status: 'active', suspension_status: 'warning' },
      { id: 'registered', status: 'active', suspension_status: 'suspended' },
      { id: 'direct', status: 'resigned', suspension_status: 'active' },
    ];
    expect(members.filter(m => ids.has(m.id) && isActiveCommsMember(m))).toEqual([members[0]]);
  });
  it.each(['visitor', 'staff'])('excludes %s records from captain campaigns', role => {
    expect(isLeagueCaptainRecipient({ id: 'direct', role, status: 'active', suspension_status: 'active' }, new Set(['direct']))).toBe(false);
  });
  it('excludes pending applications and non-appointed members', () => {
    const member = { id: 'direct', role: 'member', status: 'active', suspension_status: 'active' };
    expect(isLeagueCaptainRecipient(member, new Set(['direct']))).toBe(true);
    expect(isLeagueCaptainRecipient({ ...member, is_pending_approval: true }, new Set(['direct']))).toBe(false);
    expect(isLeagueCaptainRecipient(member, new Set())).toBe(false);
    expect(isLeagueCaptainRecipient(null, new Set(['direct']))).toBe(false);
  });
  it('reads all pages even with a lower response cap and scopes registrations to those teams', async () => {
    const currentTeam = { ...team, season_year: Number(new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'Africa/Johannesburg' }).format(new Date())) };
    const seen: any[] = [];
    const fake: any = { from: (table: string) => {
      const query: any = { select: () => query, eq: () => query, is: () => query, or: () => query, order: () => query,
        in: (_key: string, ids: string[]) => { seen.push(ids); return query; },
        range: async (from: number) => ({ data: from === 0 ? table === 'leagues' ? [currentTeam] : [{ id: 'registration', ...reg }] : [] }) };
      return query;
    } };
    expect([...await loadClubLeagueCaptainIds(fake, 'club')]).toEqual(['direct', 'registered']);
    expect(seen).toEqual([['team'], ['team']]);
  });
  it('fails rather than treating a failed lookup as no captains', async () => {
    const query: any = { select: () => query, eq: () => query, is: () => query, or: () => query, order: () => query, range: async () => ({ error: new Error('failed') }) };
    await expect(loadClubLeagueCaptainIds({ from: () => query }, 'club')).rejects.toThrow('failed');
  });
});
