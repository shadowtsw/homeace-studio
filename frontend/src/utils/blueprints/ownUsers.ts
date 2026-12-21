import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import type { Recipe } from "@/core/blueprints/recipe/recipe";
import type { BlueprintListRow, BlueprintRef } from "@/services/blueprintsService";

/** How many automations run on the saved blueprint itself (not on a frozen copy); 0 for a new one. */
export function ownUserCount(
  rows: readonly BlueprintListRow[],
  target: BlueprintRef | null,
): number {
  if (!target) return 0;
  const row = rows.find((item) => item.domain === target.domain && item.path === target.path);
  return row?.users.length ?? 0;
}

/** Places whose steps can hold an "Ausgelöst durch": conditions, and actions (if, choose …). */
const ASKING_KINDS: ReadonlySet<string> = new Set(["condition", "action"]);

/**
 * The places for own steps whose steps the automations of a blueprint in use keep as they wrote
 * them (Session 109, gap 1): a trigger ID renamed in the blueprint never reaches them, so the ID
 * window says so. Their names; none while no automation uses the blueprint.
 */
export function placesFilledElsewhere(recipe: Recipe, users: number): string[] {
  if (users === 0) return [];
  return recipe.ingredients
    .filter((item) => item.field === FIELD_KIND.slot && ASKING_KINDS.has(item.selector.kind))
    .map((item) => item.name);
}
