type NameRow = { id: string; name: string | null };
type Result = { data: NameRow[] | null; error: unknown };

/** Never turn a failed lookup into a successful cached "Member" name. */
export async function loadPlayerNames(ids: string[], tournamentId: string | null | undefined,
  tournamentNames: (id: string) => PromiseLike<Result>, memberNames: (ids: string[]) => PromiseLike<Result>) {
  const names = new Map<string, string>();
  const add = (rows: NameRow[] | null) => rows?.forEach(row => {
    if (row.id && row.name?.trim()) names.set(String(row.id), row.name.trim());
  });
  if (tournamentId) {
    const result = await tournamentNames(tournamentId);
    if (result.error) throw result.error;
    add(result.data);
  }
  const remaining = ids.filter(id => !names.has(id));
  for (let i = 0; i < remaining.length; i += 200) {
    const result = await memberNames(remaining.slice(i, i + 200));
    if (result.error) throw result.error;
    add(result.data);
  }
  return names;
}