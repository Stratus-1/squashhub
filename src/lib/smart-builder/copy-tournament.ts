import type { StepAnswers } from "@/components/smart-builder/StepByStepBuilder";
import { answersFromOriginalStructure, type OriginalStructure } from "@/lib/smart-builder/original-structure";
import { fromStepTemplate, toStepTemplate } from "@/lib/smart-builder/step-templates";
import { mergeLegacySectionsIntoPools } from "@/lib/tournaments/divisions";

/**
 * "Copy" / "Template" on a tournament card: a NEW Step-by-Step draft made from an existing tournament.
 * Pure: nothing is written, and the source tournament is never changed. A tournament made in the
 * previous builder is read from its saved columns; one made step by step is copied like a template.
 */
export type CopySource = {
  /** The tournament as its card shows it (club_champs row). */
  champ: Record<string, any>;
  /** `tournaments.beta_lifecycle.answers` when it was made step by step. */
  answers?: Partial<StepAnswers> | null;
  /** Its players per category (club_champs_entries), used only with `withPlayers` for a previous-builder tournament. */
  entries?: Array<{ club_member_id: string; partner_member_id?: string | null; group_number: number }>;
};

const FORMATS = ["single_round_robin", "double_round_robin", "swiss", "knockout", "monrad"];
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x ?? null));
const hasAnswers = (a?: Partial<StepAnswers> | null) => !!a && ((a.categories ?? []).some((c) => c?.trim()) || !!a.name?.trim());

/** The previous builder's saved columns, in the shape the Structure screen already converts to answers. */
export function structureFromOldTournament(champ: Record<string, any>): OriginalStructure {
  const n = Math.max(1, Number(champ.num_groups) || 1);
  const ids = Array.from({ length: n }, (_, i) => String(i + 1));
  const per = <T,>(map: unknown, whole: T | undefined, ok: (v: unknown) => boolean = (v) => v != null && v !== ""): Record<string, T> =>
    Object.fromEntries(ids.flatMap((id) => {
      const own = (map as Record<string, unknown> | null)?.[id];
      const v = ok(own) ? own : whole;
      return ok(v) ? [[id, v as T]] : [];
    }));
  const format = (v: unknown) => FORMATS.includes(String(v));
  const gender = champ.gender === "men" || champ.gender === "ladies" || champ.gender === "mixed" ? champ.gender : "open";
  const mode = champ.scoring_mode && champ.scoring_mode !== "swiss" ? champ.scoring_mode : "standard";
  return {
    num_groups: n,
    group_labels: per<string>(champ.group_labels, undefined),
    expected_players: per<number>(champ.expected_players, undefined),
    league_formats: per<string>(champ.league_formats, format(champ.round_format) ? champ.round_format : champ.scoring_mode === "swiss" ? "swiss" : "single_round_robin", format),
    swiss_pools: mergeLegacySectionsIntoPools((champ.swiss_pools as Record<string, number>) || {}, (champ.league_sections as Record<string, number>) || {}, n),
    swiss_rounds: per<number>(champ.swiss_rounds, undefined),
    league_genders: per<string>(champ.league_genders, gender),
    league_match_types: per<string>(champ.league_match_types, champ.match_type === "doubles" ? "doubles" : "singles"),
    league_scoring_modes: per<string>(champ.league_scoring_modes, mode),
    league_points_per_game: per<number>(champ.league_points_per_game, Number(champ.points_per_game) || 11),
    league_best_of: per<number>(champ.league_best_of, Number(champ.best_of) || 5),
    league_play_all_games: per<boolean>(champ.league_play_all_games, !!champ.play_all_games, (v) => typeof v === "boolean"),
    league_win_conditions: per<string>(champ.league_win_conditions, champ.win_condition === "sudden_death" ? "sudden_death" : "win_by_2"),
    group_durations: per<number>(champ.group_durations, undefined),
    group_break_minutes: per<number>(champ.group_break_minutes, undefined),
    league_doubles_serving_methods: per<string>(champ.league_doubles_serving_methods, undefined),
    league_playoffs: per<boolean>(champ.league_playoffs, typeof champ.enable_playoffs === "boolean" ? champ.enable_playoffs : undefined, (v) => typeof v === "boolean"),
  };
}

export function copyTournamentToDraft(src: CopySource, base: StepAnswers, withPlayers: boolean): Partial<StepAnswers> {
  const name = `${String(src.champ.name || "Tournament").trim()} (copy)`;
  if (hasAnswers(src.answers)) {
    const from = src.answers as StepAnswers;
    const copy = fromStepTemplate(toStepTemplate({ ...base, ...clone(from) }));
    if (withPlayers) {
      copy.picks = clone(from.picks ?? {});
      if (from.pairs) copy.pairs = clone(from.pairs);
      if (from.seedOrder) copy.seedOrder = clone(from.seedOrder);
      if (from.unitEntries) copy.unitEntries = clone(from.unitEntries);
    }
    return { ...copy, name };
  }
  const next = answersFromOriginalStructure({ ...clone(base), categories: [] }, structureFromOldTournament(src.champ));
  const keys: string[] = next.originalStructure?._unit_keys ?? [];
  if (withPlayers) {
    const picks: Record<string, string[]> = {};
    const pairs: Record<string, [string, string][]> = {};
    const add = (id: string, key: string) => { if (!(picks[id] ??= []).includes(key)) picks[id].push(key); };
    for (const e of src.entries ?? []) {
      const key = keys[Number(e.group_number) - 1];
      if (!key || !e.club_member_id) continue;
      add(e.club_member_id, key);
      if (e.partner_member_id) { add(e.partner_member_id, key); (pairs[key] ??= []).push([e.club_member_id, e.partner_member_id]); }
    }
    next.picks = picks;
    if (Object.keys(pairs).length) next.pairs = pairs;
  }
  return { ...next, name, planId: globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) };
}
