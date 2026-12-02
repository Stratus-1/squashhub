/** Fixture list search: case-insensitive match on any player or partner name; an empty search keeps every game. */
export function fixtureHasPlayer(names: ReadonlyArray<string | null | undefined>, query: string): boolean {
  const search = query.trim().toLocaleLowerCase();
  if (!search) return true;
  return names.some((n) => (n ?? "").toLocaleLowerCase().includes(search));
}
