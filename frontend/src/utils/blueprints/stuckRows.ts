import type { Recipe } from "@/core/blueprints/recipe/recipe";
import { unfinishedSteps } from "@/core/blueprints/recipe/unfinished";
import type { PlanWhy, UpdatePlanRow } from "@/types/ownPlan";

/**
 * What Home Assistant said of an automation before a new version is saved (0.17.2, Fund 74). Only
 * the dialog asks; a plan read while typing says nothing here.
 */
export const HA_HINT = {
  /** It stands still on the version so far, so it goes along: HA refuses it on a copy as well. */
  still: "still",
  /** It stands still afterwards too: a required value of the new version is missing. */
  stillMissing: "stillMissing",
  /** It stands still afterwards too: HA refuses the new version with its values. */
  stillRefused: "stillRefused",
  /** HA would not load it on the new version: it stays. */
  refused: "refused",
} as const;
export type HaHint =
  | { kind: typeof HA_HINT.still; isUnfinished: boolean }
  | { kind: typeof HA_HINT.stillMissing; names: string[] }
  | { kind: typeof HA_HINT.stillRefused; reason: string; why?: PlanWhy }
  | { kind: typeof HA_HINT.refused; reason: string; why?: PlanWhy };

/** The hints HA's answers give a row; `missing`: names of the required values it lacks. */
export function haHints({
  row,
  was,
  missing,
}: {
  row: UpdatePlanRow;
  /** The version it runs on now. */
  was: Recipe | null;
  missing: string[];
}): HaHint[] {
  const reason = row.refusal ?? null;
  // HomeAce found it itself: the row says it in the app's words (0.17.3, Fund 79)
  const why = row.why && { why: row.why };
  if (!isStuck(row)) return reason === null ? [] : [{ kind: HA_HINT.refused, reason, ...why }];

  const isUnfinished = was !== null && unfinishedSteps(was).length > 0;
  const hints: HaHint[] = [{ kind: HA_HINT.still, isUnfinished }];
  if (missing.length > 0) hints.push({ kind: HA_HINT.stillMissing, names: missing });
  if (reason !== null) hints.push({ kind: HA_HINT.stillRefused, reason, ...why });
  return hints;
}

/** Standing still now: it goes along whatever the new version makes of it. */
export function isStuck(row: UpdatePlanRow): boolean {
  return (row.stuck ?? null) !== null;
}
