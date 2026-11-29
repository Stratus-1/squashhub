export type DefaultOpenTab = "bar" | "shop";

/** Only the two built-in divisions can be a club's QR landing tab. */
export function normalizeDefaultOpenTab(value: unknown): DefaultOpenTab {
  return value === "shop" ? "shop" : "bar";
}

/**
 * A customer's explicit tab choice wins. Otherwise open the club's preferred
 * division when it exists, falling back to the first available division.
 */
export function resolveMenuDivision(
  divisions: string[],
  selected: string | null,
  preferred: unknown,
): string {
  if (selected && divisions.includes(selected)) return selected;
  const fallback = normalizeDefaultOpenTab(preferred);
  return divisions.includes(fallback) ? fallback : divisions[0] ?? fallback;
}
