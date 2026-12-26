import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import { defaultSteps, placesOf } from "@/core/blueprints/recipe/ownEdit";
import type { Recipe } from "@/core/blueprints/recipe/recipe";
import { valueAt } from "@/core/blueprints/import/tree";
import type { OwnVersionRow } from "@/services/blueprintsService";
import type { UpdatePlanRow } from "@/types/ownPlan";

import { haHints, isStuck, type HaHint } from "./stuckRows";

/** The notices the dialog shows beside its rows (planNotices.ts). */
export type { PlanNotice } from "./planNotices";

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
  /**
   * Own steps in a place the new version no longer has (0.17 point 6): they no longer run, and
   * moving drops them. Said apart from `unused`, louder: steps are work, not a setting.
   */
  lostSteps: "lostSteps",
  /**
   * A place for own steps new in this version and empty, where the version it runs on has fixed
   * steps (0.17-Fund 15, B): they no longer run there. Said like `lostSteps`.
   */
  emptiedSteps: "emptiedSteps",
  /**
   * Own steps ask for a trigger ID the new version no longer has (0.17.3, Session 140): they run now
   * and never after. Said like `lostSteps`.
   */
  lostAsks: "lostAsks",
  /** In a run right now: saving ends it. */
  running: "running",
  /** A kind of selector in the script's fields HA does not know: it goes along (0.17.3, Fund 93). */
  unknownKind: "unknownKind",
} as const;
export type TargetHint =
  | { kind: typeof TARGET_HINT.fits }
  | { kind: typeof TARGET_HINT.missing; names: string[] }
  | { kind: typeof TARGET_HINT.unused; names: string[] }
  | { kind: typeof TARGET_HINT.lostSteps; names: string[] }
  | { kind: typeof TARGET_HINT.emptiedSteps; names: string[] }
  | { kind: typeof TARGET_HINT.lostAsks; names: string[]; ids: string[] }
  | { kind: typeof TARGET_HINT.running }
  | { kind: typeof TARGET_HINT.unknownKind; names: string[] }
  | HaHint;

export type TargetRow = {
  entityId: string;
  /** The version it runs on now. */
  from: number;
  hints: TargetHint[];
  /**
   * False: the choice is fixed. A missing required value, or HA would not load it: never picked, so
   * nothing stands still (owner 07.12., E3 c); `goesAlong`: always picked.
   */
  canPick: boolean;
  /** Stands still now and cannot stay on the version so far (0.17.2, Fund 74). */
  goesAlong?: boolean;
};

/** Ingredient names by key; an unknown key stays as it is. */
function namesOf(keys: readonly string[], recipe: Recipe | null): string[] {
  return keys.map((key) => recipe?.ingredients.find((item) => item.key === key)?.name ?? key);
}

/**
 * The places for own steps of `next` that `was` does not have, empty by default, where `was` has
 * fixed steps (0.17-Fund 15): a step made a place with "Leer lassen" (B). A place added next to the
 * steps ("+ Aktion", A) takes nothing away: its list in `was` is one step shorter. When the lists
 * cannot be told apart, it is said (nothing silent).
 */
export function emptiedPlaces(next: Recipe | null, was: Recipe | null): string[] {
  if (!next || !was) return [];
  const known = new Set(was.ingredients.map((item) => item.key));
  return next.ingredients
    .filter((item) => item.field === FIELD_KIND.slot && !known.has(item.key))
    .filter((item) => defaultSteps(item).length === 0)
    .filter((item) =>
      placesOf(next, item.key).some((path) => {
        // `- sequence: !input key` stands in a list; a whole list is the input itself
        const isStep = path.endsWith(".sequence");
        const listPath = isStep ? path.split(".").slice(0, -2).join(".") : path;
        const before = valueAt(was.flow, listPath);
        if (!isStep) return !Array.isArray(before) || before.length > 0;
        const now = valueAt(next.flow, listPath);
        return !Array.isArray(before) || !Array.isArray(now) || before.length >= now.length;
      }),
    )
    .map((item) => item.key);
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
    const was = before(row.number);
    const goesAlong = isStuck(row);
    const missing = namesOf(row.missing, next);
    hints.push(...haHints({ row, was, missing }));
    if (missing.length > 0 && !goesAlong) hints.push({ kind: TARGET_HINT.missing, names: missing });
    const isSlot = (key: string) =>
      was?.ingredients.some((item) => item.key === key && item.field === FIELD_KIND.slot) ?? false;
    const lost = row.unused.filter(isSlot);
    const unused = row.unused.filter((key) => !isSlot(key));
    if (lost.length > 0) hints.push({ kind: TARGET_HINT.lostSteps, names: namesOf(lost, was) });
    const emptied = emptiedPlaces(next, was);
    if (emptied.length > 0) {
      hints.push({ kind: TARGET_HINT.emptiedSteps, names: namesOf(emptied, next) });
    }
    const asks = row.lostAsks ?? [];
    if (asks.length > 0) {
      const ids = [...new Set(asks.flatMap((item) => item.ids))];
      hints.push({
        kind: TARGET_HINT.lostAsks,
        names: namesOf(
          asks.map((item) => item.key),
          next,
        ),
        ids,
      });
    }
    if (unused.length > 0) hints.push({ kind: TARGET_HINT.unused, names: namesOf(unused, was) });
    if (running.has(row.entityId)) hints.push({ kind: TARGET_HINT.running });
    const unknownKinds = row.unknownKinds ?? [];
    if (unknownKinds.length > 0) hints.push({ kind: TARGET_HINT.unknownKind, names: unknownKinds });
    if (hints.length === 0) hints.push({ kind: TARGET_HINT.fits });
    const isFine = missing.length === 0 && (row.refusal ?? null) === null;
    const { entityId, number: from } = row;
    return {
      entityId,
      from,
      hints,
      canPick: isFine && !goesAlong,
      ...(goesAlong && { goesAlong }),
    };
  });
}

/**
 * Picked at the start: every row that can be, except one whose steps would stop (0.17 point 6, an
 * emptied place since 0.17-Fund 15):
 * left alone it keeps running them on its version; a click still picks it. One that stands still
 * goes along in any case.
 */
export function startPicks(rows: readonly TargetRow[]): Set<string> {
  const stopping = new Set<string>([
    TARGET_HINT.lostSteps,
    TARGET_HINT.emptiedSteps,
    TARGET_HINT.lostAsks,
  ]);
  const losesSteps = (row: TargetRow) => row.hints.some((hint) => stopping.has(hint.kind));
  return new Set(
    rows
      .filter((row) => row.goesAlong || (row.canPick && !losesSteps(row)))
      .map((row) => row.entityId),
  );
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
