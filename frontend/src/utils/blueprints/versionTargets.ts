import type { Recipe } from "@/core/blueprints/recipe";
import type { OwnVersionRow, UpdatePlanRow } from "@/services/blueprintsService";

/**
 * What a new version means for one automation (dialog "Für welche Automationen soll Version N
 * gelten?", dummy versions 70, 72, 73). Never "von Hand geändert": blueprint automations keep only
 * their values (owner 06.12.).
 */
export const TARGET_HINT = {
  /** Nothing to look at. */
  fits: "fits",
  /** A required ingredient of the new version has no value here: it would stand still. */
  missing: "missing",
  /** An own value for an ingredient the new version no longer has: it loses its effect. */
  unused: "unused",
  /** In a run right now: saving ends it. */
  running: "running",
} as const;
export type TargetHint =
  | { kind: typeof TARGET_HINT.fits }
  | { kind: typeof TARGET_HINT.missing; names: string[] }
  | { kind: typeof TARGET_HINT.unused; names: string[] }
  | { kind: typeof TARGET_HINT.running };

export type TargetRow = {
  entityId: string;
  /** The version it runs on now. */
  from: number;
  hints: TargetHint[];
  /** A missing required value: never picked, so nothing stands still (owner 07.12., E3 c). */
  canPick: boolean;
};

/** Ingredient names by key; an unknown key stays as it is. */
function namesOf(keys: readonly string[], recipe: Recipe | null): string[] {
  return keys.map((key) => recipe?.ingredients.find((item) => item.key === key)?.name ?? key);
}

/**
 * One row per automation, in the given order. `next` names the missing ingredients, `before` the
 * unused ones (they are gone from `next`); `from` is the version each runs on.
 */
export function targetRows({
  plan,
  next,
  before,
  running,
}: {
  plan: readonly (UpdatePlanRow & { number: number })[];
  next: Recipe | null;
  before: (number: number) => Recipe | null;
  running: ReadonlySet<string>;
}): TargetRow[] {
  return plan.map((row) => {
    const hints: TargetHint[] = [];
    if (row.missing.length > 0) {
      hints.push({ kind: TARGET_HINT.missing, names: namesOf(row.missing, next) });
    }
    if (row.unused.length > 0) {
      hints.push({ kind: TARGET_HINT.unused, names: namesOf(row.unused, before(row.number)) });
    }
    if (running.has(row.entityId)) hints.push({ kind: TARGET_HINT.running });
    if (hints.length === 0) hints.push({ kind: TARGET_HINT.fits });
    return { entityId: row.entityId, from: row.number, hints, canPick: row.missing.length === 0 };
  });
}

/** Picked at the start: every row that can be. */
export function startPicks(rows: readonly TargetRow[]): Set<string> {
  return new Set(rows.filter((row) => row.canPick).map((row) => row.entityId));
}

/**
 * "Was sich ändert seit Version N": the notes of every version after `from` up to `to`, oldest
 * first; a jump over several versions sums them up (E3 c). Empty notes are left out.
 */
export function changesSince({
  versions,
  from,
  to,
}: {
  versions: readonly OwnVersionRow[];
  from: number;
  to: number;
}): string[] {
  return versions
    .filter((version) => version.number > from && version.number <= to)
    .map((version) => version.note.trim())
    .filter((note) => note !== "");
}

/** Values for moving onto a newer version: only ingredients it still has (the backend refuses others). */
export function valuesFor(
  values: Record<string, unknown>,
  recipe: Recipe,
): Record<string, unknown> {
  const keys = new Set(recipe.ingredients.map((item) => item.key));
  return Object.fromEntries(Object.entries(values).filter(([key]) => keys.has(key)));
}
