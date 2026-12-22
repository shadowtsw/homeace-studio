import { isRecord, valueAt } from "@/core/blueprints/import/tree";
import type { Recipe } from "@/core/blueprints/recipe/recipe";
import { askedOf, asksInDefaults, ownIdOf } from "@/utils/flow/toDisplayFlow/triggerIds";

import { markedFlow } from "./recipeFlow";

/** The keys an automation keeps its triggers under, the old one too. */
const TRIGGER_KEYS = ["triggers", "trigger"] as const;

/** The own IDs of every trigger in a list, at any depth (a list of triggers), but the one at `skip`. */
function idsBeside(value: unknown, path: string, skip: string): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((item, index) => idsBeside(item, `${path}.${index}`, skip));
  }
  if (!isRecord(value) || path === skip) return [];
  const own = ownIdOf(value);
  return [...(own === null ? [] : [own]), ...idsBeside(value.triggers, `${path}.triggers`, skip)];
}

/**
 * The own ID no trigger has any more once the trigger at `blockId` is deleted; null when another
 * trigger keeps it, or for a block that is no trigger with an own ID.
 */
export function lostIdOf(recipe: Recipe, blockId: string): string | null {
  const flow = markedFlow(recipe);
  const key = TRIGGER_KEYS.find((item) => blockId.startsWith(`${item}.`));
  if (!key) return null;
  const id = ownIdOf(valueAt(flow, blockId));
  return id === null || idsBeside(flow[key], key, blockId).includes(id) ? null : id;
}

/**
 * The places whose default asks for the ID of the trigger at `blockId` (Session 109, gap 2):
 * deleted, no trigger has that ID any more, and those default steps never pass. The flow shows the
 * condition orange; a default is shown nowhere, so "Löschen" says so. Empty when another trigger
 * keeps the ID, or for a block that is no trigger with an own ID (a number moves with every trigger
 * anyway, and the flow's own conditions say it).
 */
export function defaultsAskingFor(recipe: Recipe, blockId: string): string[] {
  const id = lostIdOf(recipe, blockId);
  if (id === null) return [];

  const defaults = recipe.ingredients.map(({ name, default: value }) => ({ name, value }));
  const asking = asksInDefaults({ formulas: [], defaults }).filter(({ value }) =>
    askedOf(value).includes(id),
  );
  return [...new Set(asking.map(({ name }) => name))];
}
