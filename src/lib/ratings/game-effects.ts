/**
 * "What each kind of game does": one rule per kind of game for the club ladder and rating.
 * Saved on `ladder_configs.game_effects`; null means the club still uses the older switches.
 * The server (`_ladder_game_effect`, `apply_ladder_result`, `ladder_rating_after_result`) is the authority;
 * this module only describes, derives and previews.
 */
/** Pilot switch (club_beta_features): clubs with it see the single rules table. */
export const GAME_EFFECTS_FEATURE = "ladder_game_effects";

export type GameEffect = "rating" | "position" | "none";

export const GAME_EFFECT_KEYS = [
  "challenge",
  "tournament_singles",
  "tournament_doubles",
  "club_league_singles",
  "club_league_doubles",
  "system_league_singles",
  "system_league_doubles",
] as const;
export type GameEffectKey = (typeof GAME_EFFECT_KEYS)[number];
export type GameEffects = Record<GameEffectKey, GameEffect>;

type ApprovalKey = "challenge_approval" | "tournament_approval" | "club_league_approval" | "system_league_approval";

export interface GameEffectRow {
  key: GameEffectKey;
  title: string;
  hint: string;
  /** Choices this kind of game supports. */
  options: readonly GameEffect[];
  /** Approval setting used when the position moves first. */
  approval: ApprovalKey | null;
  /** Shown when the row has only "No effect". */
  lockedNote?: string;
}

const SINGLES: readonly GameEffect[] = ["rating", "position", "none"];

export const GAME_EFFECT_ROWS: readonly GameEffectRow[] = [
  { key: "challenge", title: "Ladder challenges", hint: "Confirmed challenge results.", options: SINGLES, approval: "challenge_approval" },
  { key: "tournament_singles", title: "Tournaments – singles", hint: "Singles results between club members.", options: SINGLES, approval: "tournament_approval" },
  { key: "tournament_doubles", title: "Tournaments – doubles", hint: "Doubles never move the ladder.", options: ["rating", "none"], approval: null },
  { key: "club_league_singles", title: "Club Leagues – singles", hint: "Club-mate rubbers in the club's own leagues.", options: SINGLES, approval: "club_league_approval" },
  { key: "club_league_doubles", title: "Club Leagues – doubles", hint: "Not recorded per player yet.", options: ["none"], approval: null, lockedNote: "Doubles ratings not available yet" },
  { key: "system_league_singles", title: "System Leagues – singles", hint: "Only rubbers between two members of this club.", options: SINGLES, approval: "system_league_approval" },
  { key: "system_league_doubles", title: "System Leagues – doubles", hint: "Not recorded per player yet.", options: ["none"], approval: null, lockedNote: "Doubles ratings not available yet" },
];

export const GAME_EFFECT_LABEL: Record<GameEffect, string> = {
  rating: "Rating applies, ladder follows rating",
  position: "Position first, rating follows",
  none: "No effect",
};

/** One-line explanation shown beside the chosen rule. */
export function gameEffectExplanation(effect: GameEffect, opts: { ratingOn: boolean; doubles?: boolean }): string {
  if (effect === "none") return "The result is recorded but changes neither position nor rating.";
  if (effect === "rating") {
    return opts.doubles
      ? "Each player's rating changes by the standard formula (at most 10 points). Doubles never move the ladder."
      : "Both players' ratings change by the standard formula (at most 10 points). A player moves up only when his rating passes the player above.";
  }
  return opts.ratingOn
    ? "The winner takes the loser's position and everyone between moves down one. The winner's rating is then set just above the player he replaced, so the ladder and the ratings agree."
    : "The winner takes the loser's position and everyone between moves down one.";
}

interface LegacySwitches {
  game_effects?: Partial<Record<string, unknown>> | null;
  rating_enabled: boolean;
  ladder_from_challenges: boolean;
  ladder_from_tournaments: boolean;
  ladder_from_leagues: boolean;
  ladder_from_system_leagues: boolean;
  rating_from_challenges: boolean;
  rating_from_league_singles: boolean;
  rating_from_tournament_singles: boolean;
  rating_from_tournament_doubles: boolean;
}

const isEffect = (v: unknown): v is GameEffect => v === "rating" || v === "position" || v === "none";

/** Saved value → complete, valid set (unknown or unsupported choices become "No effect"); null stays null. */
export function normaliseGameEffects(raw: unknown): GameEffects | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out = {} as GameEffects;
  for (const row of GAME_EFFECT_ROWS) {
    const v = (raw as Record<string, unknown>)[row.key];
    out[row.key] = isEffect(v) && row.options.includes(v) ? v : "none";
  }
  return out;
}

/** The saved rules, or the rules the club's existing switches amount to today. */
export function effectsFromConfig(config: LegacySwitches): GameEffects {
  const saved = normaliseGameEffects(config.game_effects);
  if (saved) return saved;
  const singles = (movesLadder: boolean, rated: boolean): GameEffect =>
    movesLadder ? "position" : config.rating_enabled && rated ? "rating" : "none";
  return {
    challenge: singles(config.ladder_from_challenges, config.rating_from_challenges),
    tournament_singles: singles(config.ladder_from_tournaments, config.rating_from_tournament_singles),
    tournament_doubles: config.rating_enabled && config.rating_from_tournament_doubles ? "rating" : "none",
    club_league_singles: singles(config.ladder_from_leagues, config.rating_from_league_singles),
    club_league_doubles: "none",
    system_league_singles: singles(config.ladder_from_system_leagues, config.rating_from_league_singles),
    system_league_doubles: "none",
  };
}

/** Older switches kept in step with the rules (the server writes the same mirror on save). */
export function legacyMirror(e: GameEffects) {
  return {
    ladder_from_challenges: e.challenge === "position",
    ladder_from_tournaments: e.tournament_singles === "position",
    ladder_from_leagues: e.club_league_singles === "position",
    ladder_from_system_leagues: e.system_league_singles === "position",
    rating_from_challenges: e.challenge === "rating",
    rating_from_tournament_singles: e.tournament_singles === "rating",
    rating_from_league_singles: e.club_league_singles === "rating" || e.system_league_singles === "rating",
    rating_from_tournament_doubles: e.tournament_doubles === "rating",
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * "Position first, rating follows": the winner's rating after taking a position.
 * `replaced` is the player now directly below him (the one whose spot he took), `above` the player now
 * directly above (null at the top). Only the winner's rating changes and it never goes down.
 */
export function positionAdjustedRating(input: { current: number; replaced: number; above: number | null }): number {
  const { current, replaced, above } = input;
  if (current > replaced && (above == null || current < above)) return current;
  const target = above == null ? replaced + 1 : above > replaced ? (above + replaced) / 2 : replaced + 0.01;
  return round2(Math.max(current, target));
}
